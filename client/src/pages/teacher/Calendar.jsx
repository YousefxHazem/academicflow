import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { PageHeader, Seg } from '../../components/ui';
import Icon from '../../components/Icon';
import { courseColor, fmtDay, today } from '../../format';
import { addDays, weekday } from '../../lib/week';

const KIND_COLOR = { holiday: 'var(--c-teal)', assessment: 'var(--c-red)', leave: 'var(--c-purple)', term: 'var(--c-green)', week: 'var(--c-yellow)' };
const sunday = (d) => addDays(d, -weekday(d));
const covers = (e, d) => d >= e.date && d <= (e.end || e.date);

// Teacher calendar: the weekly timetable with lessons, holidays, assessments and leave,
// and a month view for the bigger picture.
export default function Calendar() {
  const { t } = usePrefs();
  const [view, setView] = useState('week');
  // On Friday and Saturday the coming school week is more useful than the one just finished.
  const start = () => (weekday(today()) > 4 ? addDays(today(), 7 - weekday(today())) : today());
  const [anchor, setAnchor] = useState(start);
  const range = useMemo(() => {
    if (view === 'week') { const f = sunday(anchor); return [f, addDays(f, 6)]; }
    const first = `${anchor.slice(0, 7)}-01`;
    const f = sunday(first);
    return [f, addDays(f, 41)];
  }, [view, anchor]);
  const { data } = useApi(`/planning/calendar?from=${range[0]}&to=${range[1]}`);
  const ev = data?.events || [];
  const move = (n) => setAnchor(view === 'week' ? addDays(anchor, n * 7) : (() => { const [y, m] = anchor.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 10); })());
  const title = view === 'week'
    ? `${fmtDay(range[0], { day: 'numeric', month: 'short' })} – ${fmtDay(addDays(range[0], 4), { day: 'numeric', month: 'short', year: 'numeric' })}`
    : fmtDay(`${anchor.slice(0, 7)}-15`, { month: 'long', year: 'numeric' });

  return (
    <>
      <PageHeader title={t('Calendar')} sub={t('Your timetable, school holidays, assessments and leave. The administrator keeps your timetable up to date.')}
        actions={<>
          <Seg value={view} onChange={setView} options={[['week', t('Week')], ['month', t('Month')]]} label={t('View')} />
          <div className="row" style={{ gap: 6 }}>
            <button className="icon-btn bordered" onClick={() => move(-1)} aria-label={t('Previous')}><Icon name="back" size={17} /></button>
            <button className="btn small" onClick={() => setAnchor(start())}>{t('Today')}</button>
            <button className="icon-btn bordered" onClick={() => move(1)} aria-label={t('Next')}><Icon name="arrow" size={17} /></button>
          </div>
        </>} />
      <h2 className="cal-title">{title}</h2>
      {view === 'week' ? <WeekGrid from={range[0]} ev={ev} data={data} /> : <MonthGrid from={range[0]} month={anchor.slice(0, 7)} ev={ev} onPick={(d) => { setAnchor(d); setView('week'); }} />}
      <div className="cal-key">
        {[['lesson', t('Lesson'), 'var(--c-blue)'], ['assessment', t('Assessment'), KIND_COLOR.assessment], ['holiday', t('Holiday'), KIND_COLOR.holiday], ['leave', t('Leave'), KIND_COLOR.leave], ['week', t('Week topic'), KIND_COLOR.week]].map(([k, l, c]) => <span key={k}><i style={{ '--c': c }} />{l}</span>)}
      </div>
    </>
  );
}

function WeekGrid({ from, ev, data }) {
  const { t } = usePrefs();
  const days = [0, 1, 2, 3, 4].map((i) => addDays(from, i));
  const lessons = ev.filter((e) => e.kind === 'lesson');
  const allDay = ev.filter((e) => e.kind !== 'lesson');
  const periods = (data?.periods || []).length ? data.periods : Array.from({ length: Math.max(7, ...lessons.map((l) => l.period)) }, (_, i) => ({ n: i + 1 }));
  const thu = data?.thursdayPeriods || [];
  const d0 = today();
  return (
    <section className="card"><div className="card-body tt-wrap">
      <div className="tt-grid" style={{ '--cols': days.length }}>
        <div className="tt-corner" />
        {days.map((d) => <div key={d} className={`tt-day ${d === d0 ? 'today' : ''}`}><b>{fmtDay(d, { weekday: 'short' })}</b><span>{fmtDay(d, { day: 'numeric', month: 'short' })}</span></div>)}
        <div className="tt-p tt-allday">{t('Events')}</div>
        {days.map((d) => (
          <div key={`a${d}`} className="tt-cell tt-allday">
            {allDay.filter((e) => covers(e, d)).map((e, i) => (
              <span key={i} className={`tt-ev k-${e.kind}`} style={{ '--c': KIND_COLOR[e.kind] }} title={e.course || ''}>
                {e.kind === 'week' && e.courseId ? <Link to={`/teacher/courses/${e.courseId}?week=${e.week}`}>{e.title}</Link> : e.title}{e.course && e.kind === 'assessment' ? ` · ${e.course}` : ''}
              </span>
            ))}
          </div>
        ))}
        {periods.map((p) => (
          <div key={p.n} style={{ display: 'contents' }}>
            <div className="tt-p"><b>{t('P{n}', { n: p.n })}</b>{p.start && <small>{p.start}</small>}</div>
            {days.map((d) => {
              const ls = lessons.filter((l) => l.date === d && l.period === p.n);
              const thuTime = weekday(d) === 4 && thu.find((x) => x.n === p.n);
              return (
                <div key={d + p.n} className={`tt-cell ${allDay.some((e) => e.kind === 'holiday' && covers(e, d)) ? 'off' : ''}`}>
                  {ls.map((l, i) => (
                    <div key={i} className="tt-lesson" style={{ '--c': courseColor(l.course || l.title) }}>
                      <b>{l.className || l.title}</b><small>{l.course || l.title}</small>
                      <small>{[l.room, thuTime ? thuTime.start : null].filter(Boolean).join(' · ')}</small>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {!lessons.length && <p className="muted" style={{ marginTop: 12 }}>{t('No lessons this week. If that looks wrong, ask your administrator to add your timetable.')}</p>}
    </div></section>
  );
}

function MonthGrid({ from, month, ev, onPick }) {
  const { t } = usePrefs();
  const days = Array.from({ length: 42 }, (_, i) => addDays(from, i));
  const d0 = today();
  return (
    <section className="card"><div className="card-body">
      <div className="month">
        {days.slice(0, 7).map((d) => <div key={`h${d}`} className="m-head">{fmtDay(d, { weekday: 'short' })}</div>)}
        {days.map((d) => {
          const mine = ev.filter((e) => covers(e, d));
          const lessons = mine.filter((e) => e.kind === 'lesson').length;
          const other = mine.filter((e) => e.kind !== 'lesson' && e.kind !== 'week');
          const weekend = weekday(d) > 4;
          return (
            <button key={d} className={`m-day ${d.slice(0, 7) !== month ? 'out' : ''} ${d === d0 ? 'today' : ''} ${weekend ? 'weekend' : ''}`} onClick={() => onPick(d)}>
              <span className="m-n">{Number(d.slice(8))}</span>
              {other.slice(0, 3).map((e, i) => <span key={i} className="m-ev" style={{ '--c': KIND_COLOR[e.kind] }}>{e.title}</span>)}
              {other.length > 3 && <span className="m-more">+{other.length - 3}</span>}
              {lessons > 0 && <span className="m-lessons">{t(lessons === 1 ? '{n} lesson' : '{n} lessons', { n: lessons })}</span>}
            </button>
          );
        })}
      </div>
    </div></section>
  );
}
