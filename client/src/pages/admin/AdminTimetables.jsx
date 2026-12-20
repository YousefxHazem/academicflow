import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { useToast } from '../../components/Toast';
import { Alert, Card, Field, FileDrop, Modal, PageHeader, Seg } from '../../components/ui';
import Icon from '../../components/Icon';
import { courseColor } from '../../format';
import Suggestions from '../../components/Suggestions';
import { DAY_NAMES, downloadText, sheetRows } from '../../lib/files';

// Timetables, school calendar and bell times, managed by the school administrator.
export default function AdminTimetables() {
  const { t } = usePrefs();
  const [tab, setTab] = useState('tt');
  return (
    <>
      <PageHeader title={t('Timetables and calendar')} sub={t('Teachers see their timetable in their calendar. AcademicFlow uses it, the term dates and holidays to plan their materials.')} />
      <Suggestions areas={['Planning', 'Cover']} title="Suggestions for timetables" />
      <div style={{ marginBottom: 14 }}><Seg value={tab} onChange={setTab} options={[['tt', t('Timetables')], ['cal', t('School calendar')], ['bell', t('Bell times')]]} label={t('Section')} /></div>
      {tab === 'tt' && <Timetables />}
      {tab === 'cal' && <SchoolCalendar />}
      {tab === 'bell' && <BellTimes />}
    </>
  );
}

function Timetables() {
  const { t } = usePrefs();
  const toast = useToast();
  const { data, reload } = useApi('/timetables');
  const school = useApi('/schools/mine');
  const [sel, setSel] = useState(null);
  const [entries, setEntries] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [cell, setCell] = useState(null);
  const [upload, setUpload] = useState(false);
  const teachers = data?.teachers || [];
  const ttOf = (id) => (data?.timetables || []).find((x) => String(x.teacher) === String(id));
  useEffect(() => { if (!sel && teachers.length) setSel(teachers[0]._id); }, [teachers, sel]);
  useEffect(() => { if (sel) { setEntries((ttOf(sel)?.entries || []).map((e) => ({ ...e }))); setDirty(false); } }, [sel, data]); // eslint-disable-line react-hooks/exhaustive-deps
  const periods = (school.data?.school.periods || []).length ? school.data.school.periods : Array.from({ length: 8 }, (_, i) => ({ n: i + 1 }));
  const courses = (data?.courses || []).filter((c) => String(c.teacher) === String(sel));
  const teacher = teachers.find((x) => x._id === sel);
  const save = async () => {
    await api(`/timetables/${sel}`, { method: 'PUT', body: { entries } });
    setDirty(false); reload(); toast.show({ title: t('Timetable saved'), sub: teacher?.name });
  };
  const template = () => {
    const rows = [['Teacher', 'Day', 'Period', 'Class', 'Subject', 'Room']];
    for (const tc of teachers) for (const e of ttOf(tc._id)?.entries || []) rows.push([tc.email, DAY_NAMES[e.day], e.period, e.className || '', e.subject || '', e.room || '']);
    if (rows.length === 1) rows.push([teachers[0]?.email || 'teacher@school.bh', 'Sunday', 1, '11.GE', 'Mathematics', 'Room 12']);
    downloadText('Timetables.csv', rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'));
  };
  return (
    <div className="tt-admin">
      <section className="card tt-people">
        <div className="card-head"><h2>{t('Teachers')}</h2></div>
        <div className="card-body" style={{ padding: 8 }}>
          {teachers.map((tc) => (
            <button key={tc._id} className={`person ${sel === tc._id ? 'on' : ''}`} onClick={() => { if (!dirty || window.confirm(t('Leave without saving?'))) setSel(tc._id); }}>
              <b>{tc.name}</b><small>{tc.subject} · {t('{n} lessons', { n: ttOf(tc._id)?.entries.length || 0 })}</small>
            </button>
          ))}
        </div>
      </section>
      <div className="stack" style={{ minWidth: 0 }}>
        <Card title={teacher ? teacher.name : t('Timetable')} sub={ttOf(sel)?.updatedBy ? t('Last changed by {name}', { name: ttOf(sel).updatedBy.name }) : t('Select a period to add or change a lesson')}
          action={<div className="row wrap"><button className="btn small" onClick={() => setUpload(true)}><Icon name="up" size={15} />{t('Upload Excel or CSV')}</button><button className="btn small" onClick={template}><Icon name="down" size={15} />{t('Download as CSV')}</button><button className="btn small primary" disabled={!dirty} onClick={save}>{t('Save')}</button></div>}>
          <div className="tt-wrap">
            <div className="tt-grid edit" style={{ '--cols': 5 }}>
              <div className="tt-corner" />
              {DAY_NAMES.map((d) => <div key={d} className="tt-day"><b>{t(d)}</b></div>)}
              {periods.map((p) => (
                <div key={p.n} style={{ display: 'contents' }}>
                  <div className="tt-p"><b>{t('P{n}', { n: p.n })}</b>{p.start && <small>{p.start}</small>}</div>
                  {[0, 1, 2, 3, 4].map((day) => {
                    const e = entries.find((x) => x.day === day && x.period === p.n);
                    const c = e?.course && courses.find((x) => String(x._id) === String(e.course));
                    return (
                      <button key={day} className="tt-cell" onClick={() => setCell({ day, period: p.n, ...(e || {}) })}>
                        {e ? <div className="tt-lesson" style={{ '--c': courseColor(c?.name || e.subject || e.className) }}><b>{e.className}</b><small>{c ? c.name : e.subject}</small><small>{e.room}</small></div> : <span className="tt-add"><Icon name="plus" size={14} /></span>}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>
      {cell && <CellForm cell={cell} courses={courses} onClose={() => setCell(null)} onSave={(e) => {
        const rest = entries.filter((x) => !(x.day === cell.day && x.period === cell.period));
        setEntries(e ? [...rest, e] : rest); setDirty(true); setCell(null);
      }} />}
      {upload && <UploadTimetables onClose={() => setUpload(false)} onDone={() => { setUpload(false); reload(); }} template={template} />}
    </div>
  );
}

function CellForm({ cell, courses, onClose, onSave }) {
  const { t } = usePrefs();
  const [f, setF] = useState({ className: cell.className || '', subject: cell.subject || '', room: cell.room || '', course: cell.course || '' });
  return (
    <Modal title={`${t(DAY_NAMES[cell.day])}, ${t('period {n}', { n: cell.period })}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); onSave({ day: cell.day, period: cell.period, ...f, course: f.course || undefined }); }}>
        <div className="grid2">
          <Field label={t('Class')}><input value={f.className} onChange={(e) => setF({ ...f, className: e.target.value })} placeholder="11.GE" required /></Field>
          <Field label={t('Room (optional)')}><input value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} /></Field>
        </div>
        <Field label={t('Subject')}><input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>
        {courses.length > 0 && (
          <Field label={t('Teacher\'s course (optional)')} hint={t('Links the lesson to the teacher\'s term plan.')}>
            <select value={f.course} onChange={(e) => { const c = courses.find((x) => x._id === e.target.value); setF({ ...f, course: e.target.value, subject: f.subject || (c ? `${c.code || ''} ${c.name}`.trim() : '') }); }}>
              <option value="">{t('Match by class name')}</option>
              {courses.map((c) => <option key={c._id} value={c._id}>{c.code ? `${c.code} ${c.name}` : c.name}</option>)}
            </select>
          </Field>
        )}
        <div className="row"><button className="btn primary">{t('Done')}</button><button type="button" className="btn ghost" onClick={onClose}>{t('Cancel')}</button><span className="spacer" />{cell.className && <button type="button" className="btn danger" onClick={() => onSave(null)}><Icon name="trash" size={15} />{t('Clear')}</button>}</div>
      </form>
    </Modal>
  );
}

function UploadTimetables({ onClose, onDone, template }) {
  const { t } = usePrefs();
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState(null);
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setRows(null); setRes(null); setErr(''); if (file) sheetRows(file).then(setRows).catch(() => setErr(t('This file could not be read. Use the CSV layout from "Download as CSV".'))); }, [file, t]);
  const teachersIn = useMemo(() => new Set((rows || []).map((r) => String(r.teacher).toLowerCase())).size, [rows]);
  const send = async () => {
    setBusy(true);
    try { const r = await api('/timetables/import', { method: 'POST', body: { rows } }); setRes(r); if (!r.problems.length) { toast.show({ title: t('{n} timetables updated', { n: r.updated }) }); onDone(); } } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <Modal title={t('Upload timetables')} onClose={onClose}>
      <div className="stack">
        <p className="muted">{t('One row per lesson with the columns Teacher (email or full name), Day, Period, Class, Subject and Room. Only the teachers in the file are changed.')}</p>
        <button className="btn small ghost" style={{ alignSelf: 'flex-start' }} onClick={template}><Icon name="down" size={15} />{t('Download the layout (CSV)')}</button>
        <FileDrop accept=".xlsx,.xls,.csv" file={file} onChange={setFile} what={t('an Excel or CSV file')} note={t('Excel or CSV')} tag="XLS" />
        {rows && <p><b>{t('{n} lessons for {m} teachers found.', { n: rows.length, m: teachersIn })}</b></p>}
        {rows && !rows.length && <Alert kind="warn">{t('No lessons found. Check that the first row has the column names.')}</Alert>}
        {res?.problems.length > 0 && <Alert kind="warn"><b>{t('{n} timetables updated. Some rows were skipped:', { n: res.updated })}</b><br />{res.problems.slice(0, 8).map((p) => `${t('Row {n}', { n: p.row })}: ${p.error}`).join(' · ')}</Alert>}
        <Alert kind="error">{err}</Alert>
        <div className="row">{res ? <button className="btn primary" onClick={onDone}>{t('Done')}</button> : <button className="btn primary" disabled={!rows?.length || busy} onClick={send}>{busy ? t('Saving…') : t('Update timetables')}</button>}<button className="btn ghost" onClick={onClose}>{t('Cancel')}</button></div>
      </div>
    </Modal>
  );
}

// Terms and holidays.
function SchoolCalendar() {
  const { t } = usePrefs();
  const toast = useToast();
  const { data } = useApi('/schools/mine');
  const [f, setF] = useState(null);
  useEffect(() => { if (data) setF({ terms: data.school.terms || [], holidays: data.school.holidays || [] }); }, [data]);
  if (!f) return null;
  const list = (k, title, sub, ph) => (
    <Card title={title} sub={sub}>
      <div className="stack" style={{ gap: 8 }}>
        {f[k].map((x, i) => (
          <div key={i} className="row cal-row">
            <input value={x.name || ''} placeholder={ph} onChange={(e) => setF({ ...f, [k]: f[k].map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) })} />
            <input type="date" value={x.start || ''} onChange={(e) => setF({ ...f, [k]: f[k].map((y, j) => (j === i ? { ...y, start: e.target.value } : y)) })} aria-label={t('From')} />
            <span className="muted">{t('to')}</span>
            <input type="date" value={x.end || ''} onChange={(e) => setF({ ...f, [k]: f[k].map((y, j) => (j === i ? { ...y, end: e.target.value } : y)) })} aria-label={t('To')} />
            <button className="icon-btn" onClick={() => setF({ ...f, [k]: f[k].filter((_, j) => j !== i) })} aria-label={t('Remove')}><Icon name="x" size={16} /></button>
          </div>
        ))}
        <button className="btn small ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setF({ ...f, [k]: [...f[k], { name: '', start: '', end: '' }] })}><Icon name="plus" size={14} />{t('Add')}</button>
      </div>
    </Card>
  );
  const save = async () => {
    const ok = (x) => x.name && x.start && (x.end || x.start);
    await api('/schools/mine', { method: 'PATCH', body: { terms: f.terms.filter(ok).map((x) => ({ ...x, end: x.end || x.start })), holidays: f.holidays.filter(ok).map((x) => ({ ...x, end: x.end || x.start })) } });
    toast.show({ title: t('School calendar saved'), sub: t('Teachers can recalculate their week dates from it.') });
  };
  return (
    <div className="stack">
      {list('terms', t('Terms'), t('Week 1 of every term plan starts in the week of the term start.'), t('for example Term 1'))}
      {list('holidays', t('Holidays'), t('School weeks that are completely holiday are skipped when week dates are worked out.'), t('for example National Day'))}
      <div><button className="btn primary" onClick={save}>{t('Save school calendar')}</button></div>
    </div>
  );
}

function BellTimes() {
  const { t } = usePrefs();
  const toast = useToast();
  const { data } = useApi('/schools/mine');
  const [f, setF] = useState(null);
  useEffect(() => { if (data) setF({ periods: data.school.periods || [], thursdayPeriods: data.school.thursdayPeriods || [], thu: (data.school.thursdayPeriods || []).length > 0 }); }, [data]);
  if (!f) return null;
  const table = (k, title) => (
    <Card title={title}>
      <div className="stack" style={{ gap: 6 }}>
        {f[k].map((p, i) => (
          <div key={i} className="row bell-row">
            <b>{t('Period {n}', { n: i + 1 })}</b>
            <input type="time" value={p.start || ''} onChange={(e) => setF({ ...f, [k]: f[k].map((y, j) => (j === i ? { ...y, start: e.target.value } : y)) })} aria-label={t('Starts')} />
            <span className="muted">{t('to')}</span>
            <input type="time" value={p.end || ''} onChange={(e) => setF({ ...f, [k]: f[k].map((y, j) => (j === i ? { ...y, end: e.target.value } : y)) })} aria-label={t('Ends')} />
            {i === f[k].length - 1 && <button className="icon-btn" onClick={() => setF({ ...f, [k]: f[k].slice(0, -1) })} aria-label={t('Remove')}><Icon name="x" size={16} /></button>}
          </div>
        ))}
        {f[k].length < 12 && <button className="btn small ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setF({ ...f, [k]: [...f[k], { start: f[k].at(-1)?.end || '07:15', end: '' }] })}><Icon name="plus" size={14} />{t('Add a period')}</button>}
      </div>
    </Card>
  );
  const save = async () => {
    const clean = (l) => l.filter((p) => p.start && p.end).map((p, i) => ({ n: i + 1, start: p.start, end: p.end }));
    await api('/schools/mine', { method: 'PATCH', body: { periods: clean(f.periods), thursdayPeriods: f.thu ? clean(f.thursdayPeriods) : [] } });
    toast.show({ title: t('Bell times saved') });
  };
  return (
    <div className="stack">
      {table('periods', t('Sunday to Wednesday'))}
      <label className="check"><input type="checkbox" checked={f.thu} onChange={(e) => setF({ ...f, thu: e.target.checked, thursdayPeriods: e.target.checked && !f.thursdayPeriods.length ? f.periods.map((p) => ({ ...p })) : f.thursdayPeriods })} />{t('Thursday has different times')}</label>
      {f.thu && table('thursdayPeriods', t('Thursday'))}
      <div><button className="btn primary" onClick={save}>{t('Save bell times')}</button></div>
    </div>
  );
}
