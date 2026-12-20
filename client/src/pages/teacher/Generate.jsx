import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth';
import { api, download, streamGenerate } from '../../api';
import Preview, { Downloads } from '../../components/Preview';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { useToast } from '../../components/Toast';
import { Alert, CourseChip, EmptyState, Field, FileDrop, Markdown, PageHeader, Skeleton, ExtraInstructions } from '../../components/ui';
import Icon from '../../components/Icon';
import { courseColor, fmtDate, label } from '../../format';

const EXPECTED = { lesson_plan: 3200, worksheet: 2600, classwork: 2200, homework: 2200, quiz: 2400, mock_exam: 3800, midterm_exam: 3800, final_exam: 4500, presentation: 4800 };
const toMin = (hhmm) => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return h * 60 + m; };

// Paper "flies" from the result into the Library menu item: the one signature animation in the app.
function flyToLibrary(fromEl) {
  const to = document.querySelector('.side nav a[href="/teacher/library"]') || document.querySelector('.tabbar a[href="/teacher/library"]');
  if (!fromEl || !to || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const a = fromEl.getBoundingClientRect(), b = to.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'fly';
  Object.assign(el.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${Math.min(a.width, 520)}px`, height: `${Math.min(a.height, 640)}px`, opacity: '1' });
  document.body.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => Object.assign(el.style, {
    left: `${b.left + 12}px`, top: `${b.top}px`, width: '30px', height: '38px', opacity: '.15', transform: 'rotate(-12deg)',
  })));
  setTimeout(() => el.remove(), 900);
}

// Typical lesson length for a course, read from the timetable: the most common run of back-to-back
// periods for its classes, with the minutes from the bell times.
function lessonLength(course, tt, school) {
  if (!course || !tt || !school) return null;
  const mine = (tt.entries || []).filter((e) => (e.course && String(e.course) === String(course._id)) || (course.classes || []).includes(e.className));
  if (!mine.length) return null;
  const runs = [];
  for (let day = 0; day < 5; day++) {
    const ps = mine.filter((e) => e.day === day).map((e) => e.period).sort((a, b) => a - b);
    let start = null, prev = null;
    for (const p of [...ps, 99]) { if (start === null) start = p; else if (p !== prev + 1) { runs.push([day, start, prev]); start = p; } prev = p; }
  }
  const cnt = {};
  for (const [, a, b] of runs) cnt[b - a + 1] = (cnt[b - a + 1] || 0) + 1;
  const periods = Number(Object.entries(cnt).sort((x, y) => y[1] - x[1])[0][0]);
  const run = runs.find(([, a, b]) => b - a + 1 === periods);
  const list = (run[0] === 4 && (school.thursdayPeriods || []).length ? school.thursdayPeriods : school.periods) || [];
  const first = list.find((p) => p.n === run[1]), last = list.find((p) => p.n === run[2]);
  const minutes = first && last ? toMin(last.end) - toMin(first.start) : periods * 45;
  return { periods, minutes };
}

export default function Generate() {
  const { user } = useAuth();
  const { t } = usePrefs();
  const toast = useToast();
  const loc = useLocation();
  const types = useApi('/content/types');
  const syllabi = useApi('/content/syllabi');
  const init = loc.state?.form;
  const qTopic = new URLSearchParams(loc.search).get('topic') || '';
  const [form, setForm] = useState({ contentTypes: init?.contentTypes || [init?.contentType || 'lesson_plan'], topic: init?.topic || qTopic, gradeLevel: init?.gradeLevel ?? (user.subject || ''), extraInstructions: init?.extraInstructions || '', syllabusId: '', courseId: init?.courseId || '', week: init?.week ? String(init.week) : '', classMinutes: '', templateId: 'auto' });
  const courses = useApi('/courses');
  const course = useApi(form.courseId ? `/courses/${form.courseId}` : null);
  const tt = useApi('/timetables/mine');
  const school = useApi('/schools/mine');
  const docTpls = useApi('/doc-templates');
  const tplList = docTpls.data?.templates || [];
  // Same order as the server: the teacher's newest own template for the material, then the school's.
  const autoTpl = (type) => {
    if (type === 'presentation') return null;
    const fits = (d) => !d.types.length || d.types.includes(type);
    return tplList.find((d) => d.scope === 'mine' && fits(d)) || tplList.find((d) => d.scope === 'school' && fits(d)) || null;
  };
  const [file, setFile] = useState(loc.state?.file || null);
  const [jobs, setJobs] = useState([]); // one per material: { type, status, text, item, error }
  const [active, setActive] = useState(0);
  const [phase, setPhase] = useState('form'); // form | writing | done
  const [slow, setSlow] = useState(false);
  const [took, setTook] = useState(0);
  const sheetRef = useRef(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const savedSyllabus = syllabi.data?.syllabi.find((x) => x.id === form.syllabusId);
  const syllabusName = file?.name || savedSyllabus?.fileName || '';
  const color = courseColor(form.gradeLevel || form.contentTypes[0]);
  const suggested = useMemo(() => lessonLength(course.data?.course, tt.data?.timetable, school.data?.school), [course.data, tt.data, school.data]);
  const toggleType = (k) => setForm((f) => ({ ...f, contentTypes: f.contentTypes.includes(k) ? (f.contentTypes.length > 1 ? f.contentTypes.filter((x) => x !== k) : f.contentTypes) : [...f.contentTypes, k] }));
  const patchJob = (i, p) => setJobs((js) => js.map((j, k) => (k === i ? { ...j, ...p } : j)));

  // Writes each chosen material in turn; a lesson plan goes first so the others can follow it.
  const submit = async (e) => {
    e?.preventDefault();
    const order = [...form.contentTypes].sort((a, b) => (a === 'lesson_plan' ? -1 : b === 'lesson_plan' ? 1 : 0));
    const list = order.map((type) => ({ type, status: 'waiting', text: '', item: null, error: '' }));
    setJobs(list); setActive(0); setPhase('writing'); setSlow(false);
    const t0 = Date.now();
    for (let i = 0; i < list.length; i++) {
      setActive(i); patchJob(i, { status: 'writing' });
      const slowTimer = setTimeout(() => setSlow(true), 12000);
      const fd = new FormData();
      const { contentTypes, ...rest } = form;
      Object.entries({ ...rest, contentType: list[i].type }).forEach(([k, v]) => v && fd.append(k, v));
      if (file) { fd.delete('syllabusId'); fd.append('syllabus', file); } else if (savedSyllabus) fd.append('syllabusFileName', savedSyllabus.fileName);
      try {
        await streamGenerate(fd, {
          onChunk: (x) => { setSlow(false); setJobs((js) => js.map((j, k) => (k === i ? { ...j, text: j.text + x } : j))); },
          onDone: async (it) => {
            patchJob(i, { status: 'done', item: it, text: it.contentText });
            // A lesson plan made for a term-plan week becomes that week's lesson plan.
            if (it.contentType === 'lesson_plan' && form.courseId && form.week) {
              const lp = new FormData(); lp.append('contentId', it._id);
              await api(`/courses/${form.courseId}/weeks/${form.week}/lesson-plan`, { method: 'POST', form: lp }).then((r) => { patchJob(i, { item: { ...it, savedToLibrary: true } }); toast.show(r.inUse ? { title: t('Linked as the lesson plan for week {n}', { n: form.week }) } : { title: t('Kept as another version for week {n}', { n: form.week }), sub: t('Your current lesson plan is still the one in use. You can switch in Term plans.') }); }).catch(() => {});
            }
          },
          onError: (m) => patchJob(i, { status: 'error', error: m }),
        });
      } catch (err) { patchJob(i, { status: 'error', error: err.message }); } finally { clearTimeout(slowTimer); setSlow(false); }
    }
    setTook(Math.max(1, Math.round((Date.now() - t0) / 1000)));
    setPhase('done'); syllabi.reload();
  };
  const auto = useRef(false);
  useEffect(() => { if (loc.state?.autostart && !auto.current && types.data) { auto.current = true; submit(); } }, [types.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const job = jobs[active];
  const done = jobs.filter((j) => j.item);
  const saveItems = async (list) => {
    flyToLibrary(sheetRef.current);
    for (const j of list) await api(`/content/${j.item._id}`, { method: 'PATCH', body: { savedToLibrary: true } });
    setJobs((js) => js.map((j) => (list.includes(j) ? { ...j, item: { ...j.item, savedToLibrary: true } } : j)));
    setTimeout(() => toast.setLibraryNew(true), 650);
    toast.show({ title: list.length > 1 ? t('{n} materials saved to your library', { n: list.length }) : t('Saved to your library'), sub: [form.gradeLevel, ...list.map((j) => t(label(j.type)))].filter(Boolean).join(', '),
      action: { label: t('Undo'), fn: async () => { for (const j of list) await api(`/content/${j.item._id}`, { method: 'PATCH', body: { savedToLibrary: false } }); setJobs((js) => js.map((j) => (list.includes(j) ? { ...j, item: { ...j.item, savedToLibrary: false } } : j))); toast.setLibraryNew(false); } } });
  };
  const zip = () => download(`/content/zip?ids=${done.map((j) => j.item._id).join(',')}`, `${form.topic}.zip`);

  const writing = phase === 'writing';
  const text = job?.text || '';
  const got = text.length > 0;
  const many = jobs.length > 1;
  const pct = phase === 'done' ? 100 : Math.min(97, Math.round(((jobs.filter((j) => j.status === 'done').length + Math.min(0.95, text.length / (EXPECTED[job?.type] || 3000))) / Math.max(1, jobs.length)) * 100));

  return (
    <>
      <PageHeader title={t('Make material')} sub={t('Choose what you need and AcademicFlow writes it from your syllabus. Review it before using it in class.')} />
      {types.data && !types.data.live && <Alert kind="info">{t('Offline mode: for topics already in the demo, you get the material Claude wrote earlier. Other topics show sample content. Add a Claude key with Set AI key and connect to the internet to write new material.')}</Alert>}
      <div className="planner">
        <div className="gen">
          <div className="l">
            {phase === 'form' ? (
              <form onSubmit={submit} className="stack">
                <Field label={t('What do you need?')} hint={t('Choose one or more. They are written one after another.')}>
                  <div className="chips" role="group">
                    {(types.data?.types || []).map((x) => {
                      const on = form.contentTypes.includes(x.key);
                      return <button type="button" key={x.key} aria-pressed={on} className={`chip ${on ? 'on' : ''}`} onClick={() => toggleType(x.key)}>{on && form.contentTypes.length > 1 && <Icon name="check" size={13} stroke={3} />}{t(x.label)}</button>;
                    })}
                  </div>
                </Field>
                <Field label={t('Topic')}><input value={form.topic} onChange={set('topic')} placeholder={t('for example Integration by parts')} required minLength={2} /></Field>
                <Field label={t('Course or grade (optional)')}><input value={form.gradeLevel} onChange={set('gradeLevel')} placeholder={t('for example Math 2 or Grade 11')} /></Field>
                <Field label={t('Syllabus PDF (optional)')} hint={t('Recommended: the material then follows your course outcomes.')}>
                  <FileDrop accept="application/pdf" file={file} onChange={setFile} what={t('the syllabus PDF')} note={t('PDF, up to 20 MB')} />
                </Field>
                {!file && syllabi.data?.syllabi.length > 0 && (
                  <Field label={t('Or use a saved syllabus')}>
                    <select value={form.syllabusId} onChange={set('syllabusId')}>
                      <option value="">{t('None')}</option>
                      {syllabi.data.syllabi.map((s) => <option key={s.id} value={s.id}>{s.fileName} ({fmtDate(s.lastUsed)})</option>)}
                    </select>
                  </Field>
                )}
                {(courses.data?.courses || []).length > 0 && (
                  <Field label={t('For a week of your term plan (optional)')} hint={t('The week\'s outcomes, lesson plan and course specification are used.')}>
                    <div className="row">
                      <select value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value, week: '' })}>
                        <option value="">{t('Not linked')}</option>
                        {courses.data.courses.map((c) => <option key={c._id} value={c._id}>{c.code ? `${c.code} ${c.name}` : c.name}</option>)}
                      </select>
                      {form.courseId && (
                        <select value={form.week} onChange={(e) => { const w = course.data?.course.weeks.find((x) => String(x.n) === e.target.value); setForm({ ...form, week: e.target.value, topic: form.topic || w?.topic || '' }); }}>
                          <option value="">{t('Choose a week')}</option>
                          {(course.data?.course.weeks || []).map((w) => <option key={w.n} value={w.n}>{t('Week {n}', { n: w.n })}: {w.topic}</option>)}
                        </select>
                      )}
                    </div>
                  </Field>
                )}
                <Field label={t('Class time (optional)')} hint={t('How long the class is. Leave it empty if your lesson plan already gives the timings.')}>
                  <div className="row wrap class-time">
                    <input type="number" min={10} max={300} step={5} value={form.classMinutes} onChange={set('classMinutes')} placeholder="45" aria-label={t('Minutes')} style={{ width: 96 }} />
                    <span className="muted">{t('minutes')}</span>
                    {[40, 45, 90].map((m) => <button type="button" key={m} className={`chip small ${Number(form.classMinutes) === m ? 'on' : ''}`} onClick={() => setForm({ ...form, classMinutes: String(m) })}>{t('{n} min', { n: m })}</button>)}
                    {form.classMinutes && <button type="button" className="mini-link" onClick={() => setForm({ ...form, classMinutes: '' })}>{t('Clear')}</button>}
                  </div>
                  {suggested && String(suggested.minutes) !== form.classMinutes && (
                    <button type="button" className="suggest" onClick={() => setForm({ ...form, classMinutes: String(suggested.minutes) })}>
                      <Icon name="calendar" size={14} />{t('From your timetable: {p} periods, {m} minutes', { p: suggested.periods, m: suggested.minutes })}<b>{t('Use it')}</b>
                    </button>
                  )}
                </Field>
                {tplList.length > 0 ? (
                  <Field label={t('Word template (optional)')} hint={t('The AI follows the template\'s sections, and the Word file is built inside it. PDF and slides keep the AcademicFlow layout.')}>
                    <select value={form.templateId} onChange={set('templateId')} aria-label={t('Word template (optional)')}>
                      <option value="auto">{t('Automatic')}</option>
                      <option value="none">{t('No template, AcademicFlow layout')}</option>
                      {tplList.map((d) => <option key={d._id} value={d._id}>{d.name}{d.scope === 'school' ? ` (${t('school')})` : ''}</option>)}
                    </select>
                    {form.templateId === 'auto' && (
                      <ul className="tpl-auto">{form.contentTypes.map((ty) => { const d = autoTpl(ty); return <li key={ty}><b>{t(label(ty))}</b>: {d ? d.name : t('AcademicFlow layout')}</li>; })}</ul>
                    )}
                  </Field>
                ) : (
                  <Link className="mini-link" to="/teacher/templates"><Icon name="file" size={14} /> {t('Add your school or university Word template (optional)')}</Link>
                )}
                <Field label={t('Extra instructions (optional)')} hint={t('Tell the AI anything else you want. Your instructions come first.')}>
                  <ExtraInstructions value={form.extraInstructions} onChange={(v) => setForm({ ...form, extraInstructions: v })} type={form.contentTypes[0]} />
                </Field>
                <button className="btn primary big"><Icon name="spark" size={19} />{form.contentTypes.length > 1 ? t('Write {n} materials', { n: form.contentTypes.length }) : t('Write it for me')}</button>
                <span className="small muted">{form.contentTypes.length > 1 ? t('About 10 to 30 seconds for each one.') : t('Usually ready in 10 to 30 seconds.')}</span>
              </form>
            ) : (
              <>
                <h2 style={{ fontSize: 21 }}>{t('Your request')}</h2>
                <div style={{ marginTop: 10 }}>
                  <div className="kv"><span>{many ? t('Materials') : t('Type')}</span><b>{jobs.map((j) => t(label(j.type))).join(', ')}</b></div>
                  <div className="kv"><span>{t('Topic')}</span><b>{form.topic}</b></div>
                  {form.gradeLevel && <div className="kv"><span>{t('Course')}</span><b><CourseChip name={form.gradeLevel} color={color} /></b></div>}
                  <div className="kv"><span>{t('Syllabus')}</span><b dir="ltr">{syllabusName || t('None, written from the topic')}</b></div>
                  {form.courseId && form.week && <div className="kv"><span>{t('Term plan')}</span><b>{t('Week {n}', { n: form.week })}{course.data ? `, ${course.data.course.name}` : ''}</b></div>}
                  {form.classMinutes && <div className="kv"><span>{t('Class time')}</span><b>{t('{n} minutes', { n: form.classMinutes })}</b></div>}
                  {form.extraInstructions.trim() && <div className="kv kv-block"><span>{t('Your instructions')}</span><p>{form.extraInstructions.trim()}</p></div>}
                </div>
                <div className="steps">
                  {jobs.map((j, i) => (
                    <button key={i} type="button" className={`step jobstep ${j.status === 'done' ? 'done' : j.status === 'writing' ? 'now' : j.status === 'error' ? 'err' : ''} ${i === active ? 'sel' : ''}`} onClick={() => setActive(i)}>
                      <i>{j.status === 'done' ? <Icon name="check" size={14} stroke={3} /> : j.status === 'writing' ? <span className="spin" /> : j.status === 'error' ? '!' : i + 1}</i>
                      <span>{t(label(j.type))}<small>{j.status === 'done' ? (j.item?.savedToLibrary ? t('Saved to your library') : t('Ready, not saved yet')) : j.status === 'writing' ? t('Writing it now') : j.status === 'error' ? j.error : t('Waiting')}</small></span>
                    </button>
                  ))}
                </div>
                <div className="prog" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
                <p className="small muted" style={{ marginTop: 8 }}>{phase === 'done' ? t('Done in {n} seconds', { n: took }) : slow ? t('The AI service is busy, still trying…') : got ? t('{n} words so far', { n: text.split(/\s+/).filter(Boolean).length }) : t('Starting…')}</p>
                {phase === 'done' && done.some((j) => !j.item.savedToLibrary) && <p className="small muted">{t('Not saved items stay in Library under "Not saved yet" for 48 hours.')}</p>}
                <div className="row wrap" style={{ marginTop: 16 }}>
                  <button className="btn" onClick={() => setPhase('form')} disabled={writing}><Icon name="edit" size={16} />{t('Change request')}</button>
                  {phase === 'done' && <button className="btn ghost" onClick={() => submit()}><Icon name="spark" size={16} />{t('Write another version')}</button>}
                </div>
              </>
            )}
          </div>
          <div className="r">
            {phase === 'form' && !jobs.length ? (
              <EmptyState art="notebook" title={t('Your material appears here')}>{t('It is written line by line while you watch, and you can save it or download it when it is ready.')}</EmptyState>
            ) : (
              <>
                {many && (
                  <div className="job-tabs" role="tablist">
                    {jobs.map((j, i) => <button key={i} role="tab" aria-selected={i === active} className={i === active ? 'on' : ''} onClick={() => setActive(i)}>{j.status === 'done' ? <Icon name="check" size={13} stroke={3} /> : j.status === 'writing' ? <span className="spin" /> : null}{t(label(j.type))}</button>)}
                  </div>
                )}
                {phase === 'done' && many && done.length > 1 && (
                  <div className="row wrap batch-bar">
                    <b>{t('{n} materials ready', { n: done.length })}</b><span className="spacer" />
                    <button className="btn small" onClick={zip}><Icon name="down" size={15} />{t('Download all (ZIP)')}</button>
                    {done.some((j) => !j.item.savedToLibrary) && <button className="btn small primary" onClick={() => saveItems(done.filter((j) => !j.item.savedToLibrary))}><Icon name="book" size={15} />{t('Save all')}</button>}
                  </div>
                )}
                <div className="row wrap" style={{ marginBottom: 12 }}>
                  <h2 style={{ fontSize: 20 }}>{job && t(label(job.type))}</h2>
                  {job?.status === 'writing' && <span className="badge amber"><Icon name="clock" size={14} stroke={2.2} />{t('Writing')}</span>}
                  {job?.status === 'done' && <span className="badge green"><Icon name="check" size={14} stroke={2.2} />{t('Ready for class')}</span>}
                  <span className="spacer" />
                  {job?.item && <Downloads item={job.item} small />}
                  {job?.item && (job.item.savedToLibrary ? <Link className="btn small" to={`/teacher/library/${job.item._id}`}><Icon name="book" size={16} />{t('Open in library')}</Link>
                    : <button className="btn primary small" onClick={() => saveItems([job])}><Icon name="book" size={16} />{t('Save to library')}</button>)}
                </div>
                {job?.error && <Alert kind="error">{job.error}</Alert>}
                {job?.item ? (
                  <div ref={sheetRef} style={{ '--c': color }}><Preview key={job.item._id} item={job.item} text={job.text} /></div>
                ) : (
                  <div className="sheet" ref={sheetRef} style={{ '--c': color }}>
                    {got ? <Markdown text={text} cursor={job?.status === 'writing'} /> : job?.status === 'waiting' ? <p className="muted">{t('Waiting for the material before it.')}</p> : <><div className="skel" style={{ width: '60%', height: 20 }} /><Skeleton lines={4} /></>}
                    {job?.status === 'writing' && got && <Skeleton lines={4} />}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
