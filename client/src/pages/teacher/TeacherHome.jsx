import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { Badge, CourseChip, EmptyState, Thumb } from '../../components/ui';
import { MakeTiles, NextUp } from '../../components/NextUp';
import { Illustration } from '../../components/Illustrations';
import Icon from '../../components/Icon';
import { Notice } from './Inbox';
import { useNoticesChanged } from '../../lib/notices';
import { courseColor, fmtDate, fmtDay, fmtShort, fmtTime, hourNow, isoDay, label, today } from '../../format';
import Suggestions from '../../components/Suggestions';
import { inRange, isWeekend, schoolWeek, termWeek } from '../../lib/week';

const Spine = () => <div className="spine">{Array.from({ length: 10 }, (_, i) => <span key={i} />)}</div>;

// Morning 05:00 to 11:59, afternoon 12:00 to 16:59, evening 17:00 to 04:59 (Bahrain time).
export function greeting(t) {
  const h = hourNow();
  return t(h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening');
}

// Re-renders every minute so the greeting (and "today") stay right when the page is left open.
export function useMinuteTick() {
  const [, setTick] = useState(0);
  useEffect(() => { const id = setInterval(() => setTick((n) => n + 1), 60000); return () => clearInterval(id); }, []);
}

// The big date band used at the top of every teacher planner page.
export function PlannerHead({ children, right }) {
  const { t } = usePrefs();
  const d = today();
  const wk = termWeek(d);
  return (
    <div className="planner-head gridband">
      <div className="hr">
        <div className="dn">{Number(d.slice(8))}</div>
        <div className="dw">{fmtDay(d, { weekday: 'long' })}<small>{fmtDay(d, { month: 'long', year: 'numeric' })}{wk ? `, ${t('week {n}', { n: wk })}` : ''}</small></div>
        {right && <div className="hi">{right}</div>}
      </div>
      {children}
    </div>
  );
}

export default function TeacherHome() {
  useMinuteTick();
  const { user } = useAuth();
  const { t } = usePrefs();
  const att = useApi('/attendance/me');
  const leave = useApi('/leave/me');
  const content = useApi('/content');
  const probs = useApi('/problems/me');
  const cal = useApi(`/planning/calendar?from=${today()}&to=${today()}`);
  const inbox = useApi('/notifications/mine');
  useNoticesChanged(inbox.reload);

  const d = today();
  const recs = att.data?.records || [];
  const rec = recs.find((r) => r.date === d);
  const leaves = leave.data?.leaves || [];
  const items = content.data?.items || [];
  const reports = probs.data?.reports || [];
  const week = schoolWeek(d);
  const madeOn = new Set(items.map((i) => isoDay(i.createdAt)));
  const DOT = { present: 'var(--c-green)', late: 'var(--c-orange)', absent: 'var(--c-red)', on_leave: 'var(--c-purple)' };
  const upcoming = leaves.filter((l) => l.status !== 'rejected' && String(l.endDate).slice(0, 10) >= d).sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));
  const openReports = reports.filter((r) => r.status !== 'resolved');
  const notices = inbox.data?.items || [];
  const pinned = notices.filter((n) => n.urgent && !n.ackAt);
  const updates = notices.filter((n) => !pinned.includes(n)).slice(0, 3);

  return (
    <div className="planner">
      <Spine />
      <PlannerHead right={<><b>{greeting(t)}, {user.name.replace(/^(Dr|Mr|Ms|Mrs|Prof)\.\s*/, '').split(' ')[0]}</b><span>{rec?.clockIn ? t('Clocked in at {time}', { time: fmtTime(rec.clockIn) }) : isWeekend(d) ? t('It is the weekend. Enjoy your rest.') : t('Not clocked in yet today')}</span></>}>
        <div className="week" aria-label={t('This week')}>
          {week.map((day) => {
            const r = recs.find((x) => x.date === day);
            const onLeave = leaves.some((l) => l.status === 'approved' && inRange(day, l.startDate, l.endDate));
            const dots = [r && DOT[r.status], onLeave && !r && DOT.on_leave, madeOn.has(day) && 'var(--c-blue)'].filter(Boolean);
            const future = day > d;
            return (
              <div key={day} className={`wd ${day === d ? 'today' : ''} ${future && !onLeave ? 'off' : ''}`} title={fmtDate(day)}>
                <small>{fmtDay(day, { weekday: 'short' })}</small><b>{Number(day.slice(8))}</b>
                <div className="ds">{dots.map((c, i) => <i key={i} style={{ '--c': c }} />)}</div>
              </div>
            );
          })}
          <div className="week-key">
            <span><i style={{ '--c': 'var(--c-green)' }} />{t('Present')}</span><span><i style={{ '--c': 'var(--c-orange)' }} />{t('Late')}</span>
            <span><i style={{ '--c': 'var(--c-purple)' }} />{t('Leave')}</span><span><i style={{ '--c': 'var(--c-blue)' }} />{t('Material made')}</span>
          </div>
        </div>
      </PlannerHead>

      {pinned.length > 0 && (
        <div className="pinned" role="region" aria-label={t('Urgent messages')}>
          {pinned.map((n) => <Notice key={n._id} n={n} onChange={inbox.reload} />)}
        </div>
      )}

      <div className="planner-cols">
        <div className="day">
          <div className="sec-t">{t('Today')}</div>
          {isWeekend(d) && !rec ? (
            <div className="ev"><span className="t" /><div className="b" style={{ '--c': 'var(--ln)' }}><b>{t('No school today')}</b><p>{t('The school week starts again on Sunday.')}</p></div></div>
          ) : rec?.clockIn ? (
            <div className="ev"><span className="t">{fmtTime(rec.clockIn)}</span><div className="b" style={{ '--c': 'var(--c-green)' }}>
              <b>{t('Clocked in')}</b><p>{rec.gpsVerified ? t('Inside campus, checked by location') : t('Entered by the administrator')}</p><Badge value={rec.status} /></div></div>
          ) : (
            <div className="ev"><span className="t">--:--</span><div className="b" style={{ '--c': 'var(--ln)' }}>
              <b>{t('Not clocked in')}</b><p>{t('Clock in when you reach the gate.')}</p>{!isWeekend(d) && <Link className="btn small" to="/teacher/attendance"><Icon name="pin" size={16} />{t('Clock in')}</Link>}</div></div>
          )}
          {(cal.data?.events || []).filter((e) => e.kind === 'lesson').map((e) => (
            <div className="ev" key={`l${e.period}`}><span className="t">{e.start || t('P{n}', { n: e.period })}</span><div className="b" style={{ '--c': courseColor(e.course || e.title) }}>
              <b>{e.title}</b><p>{[e.className, e.room, t('period {n}', { n: e.period })].filter(Boolean).join(' · ')}</p></div></div>
          ))}
          {(cal.data?.events || []).filter((e) => e.kind === 'assessment' || e.kind === 'holiday').map((e, i) => (
            <div className="ev" key={`a${i}`}><span className="t" /><div className="b" style={{ '--c': e.kind === 'holiday' ? 'var(--c-teal)' : 'var(--c-red)' }}>
              <b>{e.title}</b><p>{e.course || t('School holiday')}</p></div></div>
          ))}
          {openReports.slice(0, 2).map((r) => (
            <div className="ev" key={r._id}><span className="t">{t('Open')}</span><div className="b" style={{ '--c': 'var(--c-orange)' }}>
              <b>{r.title}</b><p>{t(label(r.category))}</p><Badge value={r.status} /></div></div>
          ))}
          {upcoming.slice(0, 2).map((l) => (
            <div className="ev" key={l._id}><span className="t">{t('Next')}</span><div className="b" style={{ '--c': 'var(--c-purple)' }}>
              <b>{t('{type} leave', { type: t(label(l.leaveType)) })}, {fmtShort(l.startDate)} {t('to')} {fmtShort(l.endDate)}</b><p>{l.days} {t(l.days === 1 ? 'day' : 'days')}</p><Badge value={l.status} /></div></div>
          ))}

          <div className="sec-t" style={{ marginTop: 14 }}>{t('Messages from the office')}{notices.length > 0 && <Link to="/teacher/inbox">{t('Open inbox')}</Link>}</div>
          {updates.length ? <div className="notices">{updates.map((n) => <Notice key={n._id} n={n} onChange={inbox.reload} compact />)}</div> : (
            <div className="empty-inline"><Illustration name="pencil" /><span>{t('Nothing new from the office. Enjoy the quiet.')}</span></div>
          )}
        </div>

        <div className="work">
          <h2 style={{ fontSize: 23, marginBottom: 12 }}>{t('Make something for class')}</h2>
          <NextUp />
          <Suggestions show={3} title="Suggestions for you" />
          <MakeTiles />

          <div className="sec-t" style={{ marginTop: 22 }}>{t('Recently made')}{items.length > 0 && <Link to="/teacher/library">{t('See all {n}', { n: items.length })}</Link>}</div>
          {items.length ? (
            <div className="tiles">
              {items.slice(0, 4).map((i) => {
                const c = courseColor(i.gradeLevel || i.contentType);
                return (
                  <Link className="tile" key={i._id} to={`/teacher/library/${i._id}`}>
                    <Thumb title={`${t(label(i.contentType))}: ${i.topic}`} color={c} />
                    <div style={{ minWidth: 0 }}><b>{i.topic}</b><p>{t(label(i.contentType))}, {fmtDate(i.createdAt)}</p>
                      <div className="meta"><CourseChip name={i.gradeLevel} color={c} />{i.savedToLibrary && <Badge tone="green" icon="book">{t('Saved')}</Badge>}</div></div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <EmptyState art="books" title={t('Your library is empty')}>{t('Write your first worksheet above. Everything you make is kept here for next time.')}</EmptyState>
          )}
        </div>
      </div>
    </div>
  );
}
