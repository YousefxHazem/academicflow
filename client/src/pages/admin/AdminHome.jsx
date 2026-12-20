import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { useAuth } from '../../auth';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { useToast } from '../../components/Toast';
import { Badge, Card, EmptyState, Figure, Figures, Modal, Field, PageHeader } from '../../components/ui';
import Icon from '../../components/Icon';
import { TrendChart, CountBars, BalanceBars } from '../../components/Charts';
import { fmtDate, fmtDay, fmtShort, fmtTime, isoDay, label, today } from '../../format';
import { withUndo } from '../../lib/undo';
import { greeting, useMinuteTick } from '../teacher/TeacherHome';
import Suggestions from '../../components/Suggestions';
import { CAT_COLOR } from '../teacher/Problems';

// "Waiting for you": pending leave and open problem reports, answered in place with Undo.
export function Waiting({ onChange, limit = 6 }) {
  const { t } = usePrefs();
  const toast = useToast();
  const leave = useApi('/leave');
  const probs = useApi('/problems');
  const [hidden, setHidden] = useState({});
  const [reject, setReject] = useState(null);
  const d = today();
  const pend = (leave.data?.leaves || []).filter((l) => l.status === 'pending' && !hidden[l._id]);
  const open = (probs.data?.reports || []).filter((r) => r.status !== 'resolved' && !hidden[r._id]);
  const handled = [
    ...(leave.data?.leaves || []).filter((l) => l.reviewedAt && isoDay(l.reviewedAt) === d).map((l) => ({ k: l._id, b: `${l.user?.name}, ${t('{type} leave', { type: t(label(l.leaveType)).toLowerCase() })}`, s: l.status })),
    ...(probs.data?.reports || []).filter((r) => r.status === 'resolved' && r.resolvedAt && isoDay(r.resolvedAt) === d).map((r) => ({ k: r._id, b: r.title, s: 'resolved' })),
  ];
  const reload = () => { leave.reload(); probs.reload(); onChange?.(); };
  const hide = (id, v) => setHidden((h) => ({ ...h, [id]: v }));

  const decide = (l, decision, note = '') => {
    hide(l._id, true);
    withUndo(toast, { title: decision === 'approved' ? t('Leave approved') : t('Leave declined'), sub: `${l.user?.name}, ${fmtShort(l.startDate)} ${t('to')} ${fmtShort(l.endDate)}`,
      run: () => api(`/leave/${l._id}`, { method: 'PUT', body: { decision, note } }), onUndo: () => hide(l._id, false), onDone: reload });
  };
  const setStatus = (r, status) => {
    if (status === 'resolved') hide(r._id, true);
    withUndo(toast, { title: status === 'resolved' ? t('Marked resolved') : t('Marked in progress'), sub: r.title,
      run: () => api(`/problems/${r._id}`, { method: 'PATCH', body: { status } }), onUndo: () => hide(r._id, false), onDone: reload });
  };
  const rows = [...pend.map((l) => ({ kind: 'leave', x: l })), ...open.map((r) => ({ kind: 'problem', x: r }))].slice(0, limit);
  if (!leave.data || !probs.data) return <p className="muted">{t('Loading…')}</p>;
  return (
    <>
      {rows.length ? rows.map(({ kind, x }) => kind === 'leave' ? (
        <div className="req" key={x._id} style={{ '--c': 'var(--c-purple)' }}>
          <div className="ic"><Icon name="calendar" size={19} /></div>
          <div><b>{x.user?.name}, {t('{type} leave', { type: t(label(x.leaveType)).toLowerCase() })}</b><p>{fmtDate(x.startDate)} {t('to')} {fmtDate(x.endDate)}, {x.days} {t(x.days === 1 ? 'day' : 'days')}{x.reason ? `. ${x.reason}` : ''}</p></div>
          <div className="acts"><button className="btn primary small" onClick={() => decide(x, 'approved')}>{t('Approve')}</button><button className="btn small" onClick={() => setReject(x)}>{t('Decline')}</button></div>
        </div>
      ) : (
        <div className="req" key={x._id} style={{ '--c': CAT_COLOR[x.category] }}>
          <div className="ic"><Icon name="wrench" size={19} /></div>
          <div><b>{x.title}</b><p>{x.user?.name}, {t(label(x.category))}, {fmtShort(x.createdAt)}</p></div>
          <div className="acts">{x.status === 'open' ? <button className="btn primary small" onClick={() => setStatus(x, 'in_progress')}>{t('Mark in progress')}</button> : <Badge value={x.status} />}<button className="btn small" onClick={() => setStatus(x, 'resolved')}>{t('Resolved')}</button></div>
        </div>
      )) : (
        <EmptyState art="envelope" title={t('You are all caught up')}>{t('New leave requests and problem reports will appear here.')}</EmptyState>
      )}
      {handled.length > 0 && (
        <div style={{ marginTop: 12, borderTop: '1px solid var(--ln2)', paddingTop: 10 }}>
          <div className="sec-t">{t('Handled today')}</div>
          <ul className="list">{handled.map((h) => <li key={h.k}><span>{h.b}</span><Badge value={h.s} /></li>)}</ul>
        </div>
      )}
      {reject && (
        <Modal title={t('Decline leave for {name}', { name: reject.user?.name })} onClose={() => setReject(null)}>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); decide(reject, 'rejected', e.target.note.value); setReject(null); }}>
            <Field label={t('Reason (shown to the teacher, optional)')}><textarea name="note" rows={3} /></Field>
            <div className="form-actions"><button className="btn primary">{t('Decline request')}</button><button type="button" className="btn" onClick={() => setReject(null)}>{t('Cancel')}</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}

export default function AdminHome() {
  useMinuteTick();
  const { user } = useAuth();
  const { t } = usePrefs();
  const { data, error, reload } = useApi('/analytics/school');
  const todayRecs = useApi(`/attendance/school?date=${today()}`);
  if (error) return <p className="alert error">{error}</p>;
  if (!data) return <p className="muted">{t('Loading…')}</p>;
  const pending = data.leaveByStatus.find((x) => x.key === 'pending')?.count || 0;
  const open = data.problemsByStatus.filter((x) => x.key !== 'resolved').reduce((a, x) => a + x.count, 0);
  const recs = todayRecs.data?.records || [];
  const inToday = recs.filter((r) => ['present', 'late'].includes(r.status)).length;
  const late = recs.filter((r) => r.status === 'late');
  const gaps = data.resourceSummary.filter((r) => r.balance < 0);
  return (
    <>
      <PageHeader title={`${greeting(t)}, ${user.name}`} sub={`${fmtDay(today(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}. ${t('Staff attendance, leave, problems and resources at {school}.', { school: user.school?.name || '' })}`} />
      <Figures>
        <Figure label={t('Staff in today')} value={`${inToday}`} unit={` / ${data.teachers}`} note={t('Checked by location')} />
        <Figure label={t('Late today')} value={late.length} note={late.length ? late.slice(0, 2).map((r) => `${r.user?.name}, ${fmtTime(r.clockIn)}`).join('; ') : t('Nobody late')} tone={late.length ? 'warn' : 'good'} />
        <Figure label={t('Waiting for you')} value={pending + open} note={t('{a} leave, {b} problems', { a: pending, b: open })} />
        <Figure label={t('On time, last two weeks')} value={data.avgAttendanceRate} unit="%" note={data.avgAttendanceRate >= 90 ? t('Above the 90% target') : t('Below the 90% target')} tone={data.avgAttendanceRate >= 90 ? 'good' : 'warn'} />
        <Figure label={t('Resources short')} value={gaps.length} note={gaps.length ? gaps.map((g) => g.name).join(', ') : t('Everything covered')} tone={gaps.length ? 'warn' : 'good'} />
      </Figures>
      <Suggestions show={5} />
      <div className="grid-main" style={{ marginBottom: 16 }}>
        <Card title={t('Daily attendance')} sub={t('Teachers present or late as a share of all teachers. Dashed line is the 90% target, red line is the latest day.')} action={<Link className="btn small" to="/admin/attendance">{t('Open register')}</Link>}>
          <TrendChart series={[{ name: t('Attendance'), points: data.attendanceTrend.filter((p) => p.present > 0 || p.rate > 0) }]} />
        </Card>
        <Card title={t('Waiting for you')} sub={t('Answer here. Every action can be undone for a few seconds.')}><Waiting onChange={reload} /></Card>
      </div>
      <div className="grid2" style={{ marginBottom: 16 }}>
        <Card title={t('Leave requests by type')} sub={t('All requests this term')}>{data.leaveByType.length ? <CountBars data={data.leaveByType} rows={Math.max(data.leaveByType.length, data.problemsByCategory.length)} color="#8B6CC9" /> : <EmptyState art="calendar" title={t('No leave requests')} />}</Card>
        <Card title={t('Problem reports by category')} sub={t('All reports this term')}>{data.problemsByCategory.length ? <CountBars data={data.problemsByCategory} rows={Math.max(data.leaveByType.length, data.problemsByCategory.length)} color="#E8960C" /> : <EmptyState art="wrench" title={t('No reports')} />}</Card>
      </div>
      <Card title={t('Resource balance')} sub={t('Working units minus the number required')} action={<Link to="/admin/resources" className="btn small">{t('Manage resources')}</Link>}>
        <BalanceBars data={data.resourceSummary} />
      </Card>
    </>
  );
}
