import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, download } from '../../api';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { useToast } from '../../components/Toast';
import { Alert, Badge, EmptyState, Field, FileDrop, Modal, PageHeader } from '../../components/ui';
import Icon from '../../components/Icon';
import { courseColor, fmtDay, label, today } from '../../format';
import { docxText, isDocx } from '../../lib/files';
import { generateState, makeForWeek } from '../../lib/plan';

const NEEDS = ['lesson_plan', 'presentation', 'worksheet', 'classwork', 'homework'];
const KINDS = ['quiz', 'test', 'exam', 'assignment', 'project'];
const short = (d) => (d ? fmtDay(d, { day: 'numeric', month: 'short' }) : '');

// ---------- Course list ----------
export function Courses() {
  const { t } = usePrefs();
  const nav = useNavigate();
  const { data, reload } = useApi('/courses');
  const [adding, setAdding] = useState(false);
  const courses = data?.courses || [];
  return (
    <>
      <PageHeader title={t('Term plans')} sub={t('Your courses, week by week. AcademicFlow uses them to suggest what to prepare next.')}
        actions={<button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={17} />{t('New course')}</button>} />
      {data && !courses.length && (
        <section className="card"><div className="card-body">
          <EmptyState art="calendar" title={t('No courses yet')} action={<button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={17} />{t('Add your first course')}</button>}>
            {t('Add a course, then upload your scheme of work. AcademicFlow reads the weeks, topics and assessments for you.')}
          </EmptyState>
        </div></section>
      )}
      <div className="course-grid">
        {courses.map((c) => (
          <Link key={c._id} to={`/teacher/courses/${c._id}`} className="course-card" style={{ '--c': courseColor(c.name) }}>
            <span className="cc-code">{c.code || t('Course')}</span>
            <b>{c.name}</b>
            <small>{(c.classes || []).join(', ') || t('No classes yet')}{c.gradeLevel ? ` · ${c.gradeLevel}` : ''}</small>
            <div className="cc-stats">
              <span><b>{c.planned}</b>{t('weeks planned')}</span>
              <span><b>{c.lessonPlans}</b>{t('lesson plans')}</span>
              <span className={c.hasSpec ? 'ok' : ''}><Icon name={c.hasSpec ? 'check' : 'file'} size={14} />{c.hasSpec ? t('Specification added') : t('No specification')}</span>
            </div>
          </Link>
        ))}
      </div>
      {adding && <CourseForm onClose={() => setAdding(false)} onSaved={(c) => { setAdding(false); reload(); nav(`/teacher/courses/${c._id}`); }} />}
    </>
  );
}

function CourseForm({ course, onClose, onSaved }) {
  const { t } = usePrefs();
  const [f, setF] = useState({ name: course?.name || '', code: course?.code || '', classes: (course?.classes || []).join(', '), gradeLevel: course?.gradeLevel || '', needs: course?.needs || ['lesson_plan', 'presentation', 'worksheet'] });
  const [err, setErr] = useState('');
  const save = async (e) => {
    e.preventDefault();
    const body = { ...f, classes: f.classes.split(',').map((s) => s.trim()).filter(Boolean) };
    try {
      const r = course ? await api(`/courses/${course._id}`, { method: 'PATCH', body }) : await api('/courses', { method: 'POST', body });
      onSaved(r.course);
    } catch (x) { setErr(x.message); }
  };
  return (
    <Modal title={course ? t('Course details') : t('New course')} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <div className="grid2">
          <Field label={t('Course name')}><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} placeholder={t('for example General Mathematics 3')} /></Field>
          <Field label={t('Code (optional)')}><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="APM201" /></Field>
        </div>
        <div className="grid2">
          <Field label={t('Classes')} hint={t('Separate with commas. They are matched with your timetable.')}><input value={f.classes} onChange={(e) => setF({ ...f, classes: e.target.value })} placeholder="11.GE, 11.GM1" /></Field>
          <Field label={t('Grade or level (optional)')}><input value={f.gradeLevel} onChange={(e) => setF({ ...f, gradeLevel: e.target.value })} placeholder={t('for example Grade 11')} /></Field>
        </div>
        {course && (
          <Field label={t('Every teaching week needs')} hint={t('Suggestions check these. Revision and quizzes are added for assessment weeks.')}>
            <div className="chips">{NEEDS.map((n) => <button type="button" key={n} className={`chip ${f.needs.includes(n) ? 'on' : ''}`} onClick={() => setF({ ...f, needs: f.needs.includes(n) ? f.needs.filter((x) => x !== n) : [...f.needs, n] })}>{t(label(n))}</button>)}</div>
          </Field>
        )}
        <Alert kind="error">{err}</Alert>
        <div className="row"><button className="btn primary">{t('Save')}</button><button type="button" className="btn ghost" onClick={onClose}>{t('Cancel')}</button></div>
      </form>
    </Modal>
  );
}

// ---------- One course with its weeks ----------
export function CourseDetail() {
  const { t } = usePrefs();
  const toast = useToast();
  const nav = useNavigate();
  const { id } = useParams();
  const [qs, setQs] = useSearchParams();
  const { data, setData, reload } = useApi(`/courses/${id}`);
  const made = useApi('/content');
  const [editing, setEditing] = useState(null); // week object being edited
  const [details, setDetails] = useState(false);
  const [importing, setImporting] = useState(false);
  const [lpWeek, setLpWeek] = useState(null);
  const [spec, setSpec] = useState(false);
  const [busy, setBusy] = useState({});
  const c = data?.course;

  useEffect(() => {
    if (!c) return;
    const w = Number(qs.get('week'));
    if (w && qs.get('lp')) { setLpWeek(w); setQs({}, { replace: true }); }
    else if (w) setTimeout(() => document.getElementById(`week-${w}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200);
  }, [c, qs, setQs]);

  const items = useMemo(() => (made.data?.items || []).filter((i) => i.course === id), [made.data, id]);
  if (!c) return null;
  const d0 = today();
  const color = courseColor(c.name);
  const saveWeeks = async (weeks, extra = {}) => { const r = await api(`/courses/${id}`, { method: 'PATCH', body: { weeks, ...extra } }); setData(r); return r; };
  const madeFor = (w) => (c.needs || []).map((type) => {
    if (type === 'lesson_plan') return { type, ready: Boolean(w.lessonPlan) || items.some((i) => i.week === w.n && i.contentType === type) };
    const it = items.find((i) => i.week === w.n && i.contentType === type && !/^revision/i.test(i.topic));
    return { type, ready: Boolean(it), id: it?._id };
  });
  const sugg = (w) => ({ courseId: id, course: c.name, code: c.code, classes: c.classes, gradeLevel: c.gradeLevel || c.classes?.[0], week: w.n, topic: w.topic });
  const makeOne = async (w, type) => {
    const k = `${w.n}-${type}`; setBusy((b) => ({ ...b, [k]: true }));
    try { await makeForWeek(sugg(w), { type, topic: w.topic }); toast.show({ title: t('{type} ready for week {n}', { type: t(label(type)), n: w.n }), action: { label: t('Open library'), fn: () => nav('/teacher/library') } }); made.reload(); reload(); } catch (e) { toast.show({ title: e.message }); }
    setBusy((b) => ({ ...b, [k]: false }));
  };
  const current = c.weeks.find((w) => w.start && d0 >= w.start && d0 <= w.end);

  return (
    <>
      <PageHeader back={<Link to="/teacher/courses" className="back"><Icon name="back" size={16} />{t('Term plans')}</Link>}
        title={c.code ? `${c.code} ${c.name}` : c.name}
        sub={[(c.classes || []).join(', '), c.gradeLevel, t('{n} weeks', { n: c.weeks.length })].filter(Boolean).join(' · ')}
        actions={<>
          <button className="btn" onClick={() => setDetails(true)}><Icon name="edit" size={16} />{t('Details')}</button>
          <button className="btn" onClick={() => setSpec(true)}><Icon name="file" size={16} />{c.hasSpec ? t('Specification') : t('Add specification')}</button>
          <button className="btn primary" onClick={() => setImporting(true)}><Icon name="up" size={16} />{t('Import term plan')}</button>
        </>} />

      {!c.weeks.length ? (
        <section className="card"><div className="card-body">
          <EmptyState art="calendar" title={t('No weeks yet')} action={<div className="row"><button className="btn primary" onClick={() => setImporting(true)}><Icon name="up" size={16} />{t('Import from a file')}</button><button className="btn" onClick={() => setEditing({ n: 1, topic: '', outcomes: [], assessments: [], isNew: true })}>{t('Add weeks by hand')}</button></div>}>
            {t('Upload your scheme of work, unit descriptor or term plan (PDF or Word). You check the weeks before anything is saved.')}
          </EmptyState>
        </div></section>
      ) : (
        <section className="card"><div className="card-body" style={{ paddingTop: 10 }}>
          <div className="plan-head"><span>{t('Week')}</span><span>{t('Topic and outcomes')}</span><span>{t('Lesson plan')}</span><span>{t('Materials')}</span></div>
          {c.weeks.map((w) => {
            const m = madeFor(w).filter((x) => x.type !== 'lesson_plan');
            const isNow = current?.n === w.n, past = w.end && w.end < d0;
            return (
              <div key={w.n} id={`week-${w.n}`} className={`plan-row ${isNow ? 'now' : ''} ${past ? 'past' : ''}`} style={{ '--c': color }}>
                <div className="pw"><b>{t('Week {n}', { n: w.n })}</b><small>{short(w.start)}{w.end ? ` – ${short(w.end)}` : ''}</small>{isNow && <span className="now-tag">{t('This week')}</span>}</div>
                <div className="pt">
                  <button className="pt-btn" onClick={() => setEditing(w)}><b>{w.topic || <span className="muted">{t('Add a topic')}</span>}</b>{w.revision && <Badge tone="purple" icon={false}>{t('Revision')}</Badge>}</button>
                  {w.outcomes?.length > 0 && <ul>{w.outcomes.map((o, i) => <li key={i}>{o}</li>)}</ul>}
                  {w.assessments?.length > 0 && <div className="chips">{w.assessments.map((a, i) => <span key={i} className="assess"><Icon name="alert" size={13} />{a.title || t(label(a.kind))}{a.date ? `, ${short(a.date)}` : ''}</span>)}</div>}
                </div>
                <div className="pl">
                  {w.lessonPlan ? (
                    <button className="lp-chip ok" onClick={() => setLpWeek(w.n)}><Icon name="check" size={13} stroke={3} />{w.lessonPlan.source === 'upload' ? t('Uploaded') : w.lessonPlan.source === 'made' ? t('Made in AcademicFlow') : t('Written')}{w.otherPlans > 0 && <span className="lp-more">+{w.otherPlans}</span>}</button>
                  ) : !w.revision && <button className="lp-chip" onClick={() => setLpWeek(w.n)}><Icon name="plus" size={13} />{t('Add')}</button>}
                </div>
                <div className="pm">
                  {m.map((x) => x.ready
                    ? <Link key={x.type} to={`/teacher/library/${x.id}`} className="mat ok"><Icon name="check" size={13} stroke={3} />{t(label(x.type))}</Link>
                    : <button key={x.type} className="mat" disabled={busy[`${w.n}-${x.type}`] || past} onClick={() => makeOne(w, x.type)} title={t('Write it now')}>{busy[`${w.n}-${x.type}`] ? <span className="spin" /> : <Icon name="spark" size={13} />}{t(label(x.type))}</button>)}
                  <button className="mat ghost" onClick={() => nav('/teacher/generate', { state: generateState(sugg(w), { type: 'presentation', topic: w.topic }) })} title={t('Open Make material for this week')}><Icon name="arrow" size={13} /></button>
                </div>
              </div>
            );
          })}
          <div className="row wrap" style={{ marginTop: 12 }}>
            <button className="btn small" onClick={() => setEditing({ n: (c.weeks.at(-1)?.n || 0) + 1, topic: '', outcomes: [], assessments: [], isNew: true })}><Icon name="plus" size={15} />{t('Add a week')}</button>
            <button className="btn small ghost" onClick={async () => { await saveWeeks(c.weeks, { redate: true }); toast.show({ title: t('Dates updated from the school calendar') }); }}><Icon name="calendar" size={15} />{t('Recalculate dates from the school calendar')}</button>
          </div>
        </div></section>
      )}

      {editing && <WeekForm week={editing} onClose={() => setEditing(null)}
        onDelete={editing.isNew ? null : async () => { await saveWeeks(c.weeks.filter((w) => w.n !== editing.n)); setEditing(null); }}
        onSave={async (w) => { const rest = c.weeks.filter((x) => x.n !== (editing.isNew ? -1 : editing.n) && x.n !== w.n); await saveWeeks([...rest, w].sort((a, b) => a.n - b.n)); setEditing(null); }} />}
      {details && <CourseForm course={c} onClose={() => setDetails(false)} onSaved={() => { setDetails(false); reload(); }} />}
      {importing && <ImportPlan course={c} onClose={() => setImporting(false)} onSaved={async (weeks, info) => {
        await saveWeeks(weeks);
        if (info && (!c.code || !c.gradeLevel)) await api(`/courses/${id}`, { method: 'PATCH', body: { code: c.code || info.code || undefined, gradeLevel: c.gradeLevel || info.gradeLevel || undefined } }).then(setData).catch(() => {});
        setImporting(false); toast.show({ title: t('Term plan saved'), sub: t('{n} weeks', { n: weeks.length }) });
      }} />}
      {lpWeek && <LessonPlan course={c} n={lpWeek} onClose={() => setLpWeek(null)} onChanged={(r) => setData(r)} />}
      {spec && <SpecModal course={c} onClose={() => setSpec(false)} onChanged={(r) => setData(r)} />}
    </>
  );
}

function WeekForm({ week, onClose, onSave, onDelete }) {
  const { t } = usePrefs();
  const [w, setW] = useState({ ...week, outcomesText: (week.outcomes || []).join('\n'), assessments: (week.assessments || []).map((a) => ({ ...a })) });
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    try {
      await onSave({ n: Number(w.n), start: w.start, topic: w.topic, outcomes: w.outcomesText.split('\n').map((s) => s.trim()).filter(Boolean), assessments: w.assessments.filter((a) => a.title || a.kind), notes: w.notes, revision: w.revision });
    } catch (x) { setErr(x.message); }
  };
  const setA = (i, k, v) => setW({ ...w, assessments: w.assessments.map((a, j) => (j === i ? { ...a, [k]: v } : a)) });
  return (
    <Modal title={week.isNew ? t('Add a week') : t('Week {n}', { n: week.n })} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="grid2">
          <Field label={t('Week number')}><input type="number" min={1} max={60} value={w.n} onChange={(e) => setW({ ...w, n: e.target.value })} required /></Field>
          <Field label={t('Starts on (optional)')} hint={t('Leave empty to follow the school calendar.')}><input type="date" value={w.start || ''} onChange={(e) => setW({ ...w, start: e.target.value || undefined })} /></Field>
        </div>
        <Field label={t('Topic')}><input value={w.topic} onChange={(e) => setW({ ...w, topic: e.target.value })} placeholder={t('for example Venn diagrams')} /></Field>
        <Field label={t('Learning outcomes')} hint={t('One per line, with codes if you use them, for example 2.2')}><textarea rows={3} value={w.outcomesText} onChange={(e) => setW({ ...w, outcomesText: e.target.value })} /></Field>
        <Field label={t('Assessments this week')}>
          <div className="stack" style={{ gap: 8 }}>
            {w.assessments.map((a, i) => (
              <div key={i} className="row">
                <select value={a.kind} onChange={(e) => setA(i, 'kind', e.target.value)} style={{ width: 130 }}>{KINDS.map((k) => <option key={k} value={k}>{t(label(k))}</option>)}</select>
                <input value={a.title || ''} onChange={(e) => setA(i, 'title', e.target.value)} placeholder={t('for example Quiz 2')} />
                <input type="date" value={a.date || ''} onChange={(e) => setA(i, 'date', e.target.value || undefined)} style={{ width: 160 }} />
                <button type="button" className="icon-btn" onClick={() => setW({ ...w, assessments: w.assessments.filter((_, j) => j !== i) })} aria-label={t('Remove')}><Icon name="x" size={16} /></button>
              </div>
            ))}
            <button type="button" className="btn small ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setW({ ...w, assessments: [...w.assessments, { kind: 'quiz', title: '' }] })}><Icon name="plus" size={14} />{t('Add an assessment')}</button>
          </div>
        </Field>
        <label className="check"><input type="checkbox" checked={Boolean(w.revision)} onChange={(e) => setW({ ...w, revision: e.target.checked })} />{t('Revision week (no new topic)')}</label>
        <Field label={t('Notes (optional)')}><textarea rows={2} value={w.notes || ''} onChange={(e) => setW({ ...w, notes: e.target.value })} placeholder={t('Anything the AI should know about this week')} /></Field>
        <Alert kind="error">{err}</Alert>
        <div className="row"><button className="btn primary">{t('Save week')}</button><button type="button" className="btn ghost" onClick={onClose}>{t('Cancel')}</button><span className="spacer" />{onDelete && <button type="button" className="btn danger" onClick={onDelete}><Icon name="trash" size={15} />{t('Delete week')}</button>}</div>
      </form>
    </Modal>
  );
}

// Upload a scheme of work / term plan; the AI reads it and the teacher checks the weeks.
function ImportPlan({ course, onClose, onSaved }) {
  const { t } = usePrefs();
  const [file, setFile] = useState(null);
  const [keepSpec, setKeepSpec] = useState(!course.hasSpec);
  const [hint, setHint] = useState('');
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const read = async () => {
    setBusy(true); setErr('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (isDocx(file)) fd.append('text', await docxText(file));
      if (hint) fd.append('hint', hint);
      fd.append('keepAsSpec', String(keepSpec));
      const r = await api(`/courses/${course._id}/import`, { method: 'POST', form: fd });
      if (!r.plan.weeks.length) throw new Error(t('No weeks were found in this file. Try another file or add the weeks by hand.'));
      setPlan(r.plan);
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const lpKeep = Object.fromEntries(course.weeks.map((w) => [w.n, w]));
  return (
    <Modal title={t('Import term plan')} onClose={onClose}>
      {!plan ? (
        <div className="stack">
          <p className="muted">{t('Upload your scheme of work, unit descriptor or term plan. AcademicFlow reads the weeks, topics, learning outcomes and assessment dates. Nothing is saved until you check it.')}</p>
          <FileDrop accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" file={file} onChange={setFile} what={t('a PDF or Word file')} note={t('PDF or Word, up to 20 MB')} tag={file && isDocx(file) ? 'DOC' : 'PDF'} />
          <Field label={t('Anything to know? (optional)')}><input value={hint} onChange={(e) => setHint(e.target.value)} placeholder={t('for example Follow the student tracking sheet order, not the official one')} /></Field>
          <label className="check"><input type="checkbox" checked={keepSpec} onChange={(e) => setKeepSpec(e.target.checked)} />{t('Also keep this file as the course specification')}</label>
          <Alert kind="error">{err}</Alert>
          <div className="row"><button className="btn primary" disabled={!file || busy} onClick={read}>{busy ? <><span className="spin" />{t('Reading your file…')}</> : <><Icon name="spark" size={16} />{t('Read the plan')}</>}</button><button className="btn ghost" onClick={onClose}>{t('Cancel')}</button></div>
        </div>
      ) : (
        <div className="stack">
          {plan.source === 'offline-sample' && <Alert kind="warn">{t('Offline mode: this is a sample plan, not your file. Add a Claude key with Set AI key to read your own files.')}</Alert>}
          {plan.summary && plan.source === 'ai' && <p className="muted">{plan.summary}</p>}
          <p><b>{t('{n} weeks found.', { n: plan.weeks.length })}</b> {t('Check them, then save. You can change any week later.')}</p>
          <div className="import-list">
            {plan.weeks.map((w) => (
              <div key={w.n} className="import-row">
                <b>{t('Week {n}', { n: w.n })}</b>
                <div><span>{w.topic}{w.revision ? ` (${t('revision')})` : ''}</span>
                  {w.outcomes.length > 0 && <small>{w.outcomes.join(' · ')}</small>}
                  {w.assessments.length > 0 && <small className="red">{w.assessments.map((a) => a.title || a.kind).join(', ')}</small>}</div>
              </div>
            ))}
          </div>
          {course.weeks.length > 0 && <Alert kind="warn">{t('This replaces the weeks you have now. Lesson plans you added stay with their week numbers.')}</Alert>}
          <div className="row"><button className="btn primary" onClick={() => onSaved(plan.weeks.map((w) => ({ ...w, notes: lpKeep[w.n]?.notes })), plan.course)}>{t('Save term plan')}</button><button className="btn ghost" onClick={() => setPlan(null)}>{t('Back')}</button></div>
        </div>
      )}
    </Modal>
  );
}

// A week's lesson plans: upload (PDF or Word), write one, or make one with AI. A week can keep
// several versions but only one is in use; the server decides with the rules in routes/courses.js.
const SRC = { upload: 'Uploaded', written: 'Written in AcademicFlow', made: 'Made in AcademicFlow' };
const WHY = { picked: 'You chose this one', newest: 'In use because it is the newest one you added', only: 'In use because it is the only one', 'moved-up': 'In use because the one before it was removed' };
function LessonPlan({ course, n, onClose, onChanged }) {
  const { t } = usePrefs();
  const nav = useNavigate();
  const w = course.weeks.find((x) => x.n === n);
  const lp = useApi(`/courses/${course._id}/weeks/${n}/lesson-plan`);
  const [tab, setTab] = useState('upload');
  const [file, setFile] = useState(null);
  const [text, setText] = useState('');
  const [use, setUse] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const cur = lp.data?.lessonPlan;
  const others = lp.data?.others || [];
  const made = lp.data?.made || [];
  if (!w) return null;
  const base = `/courses/${course._id}/weeks/${n}/lesson-plan`;
  const run = async (fn, close) => {
    setBusy(true); setErr('');
    try { const r = await fn(); if (r) onChanged(r); await lp.reload(); if (close) onClose(); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const send = () => run(async () => {
    const fd = new FormData();
    if (tab === 'upload') { fd.append('file', file); if (isDocx(file)) fd.append('text', await docxText(file)); } else fd.append('text', text);
    if (cur) fd.append('use', String(use));
    const r = await api(base, { method: 'POST', form: fd });
    setFile(null); setText('');
    return r;
  }, true);
  const pick = (body) => run(() => api(`${base}/use`, { method: 'POST', body }));
  const remove = (id) => run(() => api(`${base}${id ? `?planId=${id}` : ''}`, { method: 'DELETE' }));
  const nameOf = (p) => (p.source === 'upload' ? p.fileName : t(SRC[p.source]));
  const when = (d) => fmtDay(String(d).slice(0, 10), { day: 'numeric', month: 'short' });
  const s = { courseId: course._id, course: course.name, classes: course.classes, gradeLevel: course.gradeLevel || course.classes?.[0], week: n, topic: w.topic };
  const actions = (p) => (<>
    {p.source === 'upload' && p === cur && <a className="btn small" href="#" onClick={(e) => { e.preventDefault(); download(`${base}/file`, p.fileName); }}><Icon name="down" size={14} />{t('Download')}</a>}
    {p.contentId && <Link className="btn small" to={`/teacher/library/${p.contentId}`}>{t('Open')}</Link>}
  </>);
  return (
    <Modal title={t('Lesson plan, week {n}', { n })} onClose={onClose}>
      <div className="stack">
        <p className="muted">{w.topic}. {t('Only the lesson plan in use guides the materials made for this week.')}</p>
        {cur && (
          <div className="lp-now">
            <Icon name="check" size={16} stroke={3} />
            <div><b>{nameOf(cur)}</b><small>{t('In use')} · {t(WHY[cur.why] || 'In use for this week')} · {t('Added')} {when(cur.updatedAt)}</small></div>
            <span className="spacer" />
            {actions(cur)}
            <button className="btn small danger" disabled={busy} onClick={() => remove()}>{t('Remove')}</button>
          </div>
        )}
        {(others.length > 0 || made.length > 0) && (
          <div className="lp-others">
            <div className="sec-t" style={{ margin: 0 }}>{t('Other versions for this week')}</div>
            {others.map((p) => (
              <div className="lp-row" key={p._id}>
                <Icon name={p.source === 'upload' ? 'file' : p.source === 'made' ? 'spark' : 'edit'} size={16} />
                <div><b>{nameOf(p)}</b><small>{t('Added')} {when(p.updatedAt)}</small></div>
                <span className="spacer" />
                {actions(p)}
                <button className="btn small primary" disabled={busy} onClick={() => pick({ planId: p._id })}>{t('Use this one')}</button>
                <button className="icon-btn" disabled={busy} onClick={() => remove(p._id)} aria-label={t('Remove')} title={t('Remove')}><Icon name="trash" size={16} /></button>
              </div>
            ))}
            {made.map((m) => (
              <div className="lp-row" key={m.contentId}>
                <Icon name="spark" size={16} />
                <div><b>{m.topic}</b><small>{t('Made in Make material')} · {when(m.createdAt)}</small></div>
                <span className="spacer" />
                <Link className="btn small" to={`/teacher/library/${m.contentId}`}>{t('Open')}</Link>
                <button className="btn small primary" disabled={busy} onClick={() => pick({ contentId: m.contentId })}>{t('Use this one')}</button>
              </div>
            ))}
          </div>
        )}
        <div className="sec-t" style={{ margin: '4px 0 0' }}>{cur ? t('Add another version') : t('Add a lesson plan')}</div>
        <div className="tabs" style={{ margin: 0 }}>
          {[['upload', t('Upload')], ['write', t('Write')], ['ai', t('Make with AI')]].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
        </div>
        {tab === 'upload' && <FileDrop accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" file={file} onChange={setFile} what={t('your lesson plan (PDF or Word)')} note={t('PDF or Word, up to 20 MB')} tag={file && isDocx(file) ? 'DOC' : 'PDF'} />}
        {tab === 'write' && <textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Starter, explanation, examples, pair work, worksheet, timings...')} />}
        {tab === 'ai' && (
          <div className="stack">
            <p>{cur ? t('AcademicFlow writes a new lesson plan for this week from the topic, outcomes and course specification. Writing it here puts it in use; your current plan is kept as another version.') : t('AcademicFlow writes a lesson plan for this week from the topic, outcomes and course specification. It becomes this week\'s lesson plan, and the slides and worksheet you make next follow it.')}</p>
            <div className="row">
              <button className="btn primary" disabled={busy} onClick={() => run(async () => { await makeForWeek(s, { type: 'lesson_plan', topic: w.topic }, { use: true }); return api(`/courses/${course._id}`); })}>{busy ? <><span className="spin" />{t('Writing…')}</> : <><Icon name="spark" size={16} />{t('Write it now')}</>}</button>
              <button className="btn" onClick={() => nav('/teacher/generate', { state: generateState(s, { type: 'lesson_plan', topic: w.topic }) })}>{t('Open in Make material')}</button>
            </div>
          </div>
        )}
        {tab !== 'ai' && cur && <label className="check"><input type="checkbox" checked={use} onChange={(e) => setUse(e.target.checked)} />{t('Use this one for week {n}', { n })}</label>}
        <Alert kind="error">{err}</Alert>
        {tab !== 'ai' && <div className="row"><button className="btn primary" disabled={busy || (tab === 'upload' ? !file : text.trim().length < 5)} onClick={send}>{busy ? t('Saving…') : t('Save lesson plan')}</button><button className="btn ghost" onClick={onClose}>{t('Cancel')}</button></div>}
      </div>
    </Modal>
  );
}

function SpecModal({ course, onClose, onChanged }) {
  const { t } = usePrefs();
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async () => {
    setBusy(true); setErr('');
    try {
      const fd = new FormData(); fd.append('file', file);
      if (isDocx(file)) fd.append('text', await docxText(file));
      onChanged(await api(`/courses/${course._id}/spec`, { method: 'POST', form: fd })); onClose();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <Modal title={t('Course specification')} onClose={onClose}>
      <div className="stack">
        <p className="muted">{t('The unit descriptor or course specification. Everything made for this course follows its outcomes and level.')}</p>
        {course.hasSpec && <div className="lp-now"><Icon name="check" size={16} stroke={3} /><div><b>{course.specFileName || t('Specification added')}</b></div><span className="spacer" /><button className="btn small danger" onClick={async () => { onChanged(await api(`/courses/${course._id}/spec`, { method: 'DELETE' })); onClose(); }}>{t('Remove')}</button></div>}
        <FileDrop accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" file={file} onChange={setFile} what={t('a PDF or Word file')} note={t('PDF or Word, up to 20 MB')} tag={file && isDocx(file) ? 'DOC' : 'PDF'} />
        <Alert kind="error">{err}</Alert>
        <div className="row"><button className="btn primary" disabled={!file || busy} onClick={send}>{busy ? t('Saving…') : course.hasSpec ? t('Replace') : t('Save')}</button><button className="btn ghost" onClick={onClose}>{t('Cancel')}</button></div>
      </div>
    </Modal>
  );
}
