import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { useToast } from '../../components/Toast';
import { Alert, Badge, Card, EmptyState, Field, Modal, PageHeader } from '../../components/ui';
import Icon from '../../components/Icon';
import { fmtDate, fmtDay, fmtTime, label, today } from '../../format';
import Suggestions from '../../components/Suggestions';
import { addDays, schoolWeek } from '../../lib/week';

export default function AdminAttendance() {
  const { t } = usePrefs();
  const toast = useToast();
  const [ref, setRef] = useState(today());
  const days = schoolWeek(ref);
  const teachers = useApi('/users');
  const audit = useApi('/attendance/audit');
  const [byDay, setByDay] = useState({});
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const key = days.join(',');
  const load = () => Promise.all(days.map((d) => api(`/attendance/school?date=${d}`).then((r) => [d, r.records]))).then((rs) => setByDay(Object.fromEntries(rs))).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const recOf = (uid, d) => (byDay[d] || []).find((r) => (r.user?._id || r.user) === uid);
  const users = teachers.data?.users || [];
  const d0 = today();

  const save = async (e) => {
    e.preventDefault(); setErr('');
    const value = edit.field === 'status' ? edit.value : new Date(`${edit.date}T${edit.value}:00+03:00`).toISOString();
    try {
      await api('/attendance/override', { method: 'POST', body: { userId: edit.u._id, date: edit.date, field: edit.field, value, reason: edit.reason } });
      toast.show({ title: t('Correction saved'), sub: t('The reason is kept in the audit trail.') });
      setEdit(null); load(); audit.reload();
    } catch (x) { setErr(x.details?.[0]?.msg || x.message); }
  };
  const cell = (u, d) => {
    const r = recOf(u._id, d);
    if (d > d0) return <span className="cell-off">·</span>;
    const fixed = r?.overrides?.length > 0;
    const txt = r?.clockIn ? fmtTime(r.clockIn) : r ? t(label(r.status)) : t('Absent');
    const cls = fixed ? 'cell-fix' : !r || r.status === 'absent' ? 'cell-late' : r.status === 'late' ? 'cell-late' : r.status === 'on_leave' ? 'cell-off' : 'cell-ok';
    return <button className="icon-btn" style={{ padding: '2px 4px' }} title={t('Correct this day')} onClick={() => setEdit({ u, date: d, r, field: 'status', value: r?.status === 'absent' || !r ? 'present' : r.status, reason: '' })}><span className={cls}>{txt}</span></button>;
  };

  return (
    <>
      <PageHeader title={t('Attendance register')} sub={t('Clock-in times for the school week. Select any day to correct it; every correction needs a reason and is kept in the audit trail.')}
        actions={<div className="row"><button className="btn small" onClick={() => setRef(addDays(days[0], -7))} aria-label={t('Previous week')}><Icon name="back" size={16} /></button>
          <span className="small muted" style={{ minWidth: 150, textAlign: 'center' }}>{fmtDate(days[0])} – {fmtDate(days[4])}</span>
          <button className="btn small" onClick={() => setRef(addDays(days[0], 7))} disabled={days[4] >= d0} aria-label={t('Next week')}><Icon name="arrow" size={16} /></button></div>} />
      <Suggestions areas={['Attendance']} title="Suggestions for attendance" />
      <Alert kind="error" onClose={() => setErr('')}>{err}</Alert>
      <Card title={t('This week')} sub={t('{n} teachers', { n: users.length })}>
        <div className="table-wrap"><table className="table reg">
          <thead><tr><th>{t('Name')}</th>{days.map((d) => <th key={d} className="c">{fmtDay(d, { weekday: 'short', day: 'numeric' })}</th>)}</tr></thead>
          <tbody>{users.map((u) => (
            <tr key={u._id}><td>{u.name}<span className="sub">{u.subject}</span></td>{days.map((d) => <td key={d} className="c">{cell(u, d)}</td>)}</tr>
          ))}</tbody>
        </table></div>
        <div className="legend"><span><span className="reg"><span className="cell-ok">06:52</span></span>{t('On time')}</span><span><span className="reg"><span className="cell-late">07:41</span></span>{t('Late or absent')}</span><span><span className="reg"><span className="cell-fix">06:50</span></span>{t('Corrected, reason saved')}</span></div>
      </Card>
      <Card title={t('Audit trail')} sub={t('Every correction, newest first. Entries cannot be edited or deleted by anyone.')}>
        {audit.data?.entries.length ? (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>{t('When')}</th><th>{t('Teacher and day')}</th><th>{t('Change')}</th><th>{t('Reason')}</th><th>{t('By')}</th></tr></thead>
            <tbody>{audit.data.entries.map((e) => (
              <tr key={e._id}>
                <td>{fmtDate(e.at)} {fmtTime(e.at)}</td>
                <td>{e.teacher}<span className="sub">{fmtDate(e.date)}</span></td>
                <td>{t(label(e.field))}: {e.field === 'status' ? `${t(label(e.oldValue ?? '–'))} → ${t(label(e.newValue))}` : `${fmtTime(e.oldValue) || '–'} → ${fmtTime(e.newValue)}`}</td>
                <td>{e.reason}</td><td>{e.by}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <EmptyState art="notebook" title={t('No corrections yet')}>{t('When you correct a record, the change and its reason are listed here.')}</EmptyState>}
      </Card>
      {edit && (
        <Modal title={t('Correct attendance: {name}, {date}', { name: edit.u.name, date: fmtDate(edit.date) })} onClose={() => setEdit(null)}>
          <form className="stack" onSubmit={save}>
            {edit.r && <p className="muted small">{t('Now')}: <Badge value={edit.r.status} /> {edit.r.clockIn ? `${t('in')} ${fmtTime(edit.r.clockIn)}` : ''}</p>}
            <Field label={t('What to change')}>
              <select value={edit.field} onChange={(e) => setEdit({ ...edit, field: e.target.value, value: e.target.value === 'status' ? 'present' : '07:00' })}>
                <option value="status">{t('Status')}</option><option value="clockIn">{t('Clock-in time')}</option><option value="clockOut">{t('Clock-out time')}</option>
              </select>
            </Field>
            <Field label={t('New value')}>
              {edit.field === 'status' ? (
                <select value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })}>
                  {['present', 'late', 'absent', 'on_leave'].map((s) => <option key={s} value={s}>{t(label(s))}</option>)}
                </select>
              ) : <input type="time" value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} required />}
            </Field>
            <Field label={t('Reason (saved to the audit trail)')}><textarea rows={2} value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} required minLength={5} placeholder={t('for example Scanner failed, confirmed present at the gate by the duty supervisor')} /></Field>
            <Alert kind="error">{err}</Alert>
            <div className="form-actions"><button className="btn primary">{t('Save correction')}</button><button type="button" className="btn" onClick={() => setEdit(null)}>{t('Cancel')}</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}
