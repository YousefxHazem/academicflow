import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApi } from '../useApi';
import { usePrefs } from '../prefs/prefs';
import { useToast } from './Toast';
import Icon from './Icon';
import { Illustration } from './Illustrations';
import { fmtDay } from '../format';
import { generateState, makeForWeek } from '../lib/plan';

const TILES = [
  ['worksheet', 'Worksheet', 'Practice questions with answers', 'var(--c-blue)'],
  ['presentation', 'Presentation', 'Slides with clicks and timers', 'var(--c-orange)'],
  ['lesson_plan', 'Lesson plan', 'Timings and activities', 'var(--c-green)'],
  ['quiz', 'Quiz or exam', 'With answer key', 'var(--c-red)'],
];

// "When" line for a suggestion: Sunday 8 Nov, period 1, Section 1.
function when(s, t) {
  const bits = [fmtDay(s.due, { weekday: 'long', day: 'numeric', month: 'short' })];
  if (s.duePeriod) bits.push(t('period {n}', { n: s.duePeriod }));
  if (s.dueClass) bits.push(s.dueClass);
  return bits.join(', ');
}

// Labels from the server such as "Revision for Quiz 2" are translated piece by piece.
const itemLabel = (l, t) => { const m = /^(Revision|Practice paper) for (.+)$/.exec(l); return m ? t(`${m[1]} for {x}`, { x: m[2] }) : t(l); };

export function NextUp() {
  const { t } = usePrefs();
  const nav = useNavigate();
  const toast = useToast();
  const { data: raw, error, reload } = useApi('/planning/next');
  const data = raw || (error ? { suggestions: [], next: [] } : null);
  const [busy, setBusy] = useState({}); // key -> 'writing' | 'done' | 'error'
  const [running, setRunning] = useState(false);
  if (!data) return <div className="next-card skel" style={{ height: 150 }} />;
  const s = data.next[0];
  const later = data.suggestions.filter((x) => x !== s && !(s && x.courseId === s.courseId && x.week === s.week)).slice(0, 3);

  if (!data.suggestions.length) {
    return (
      <div className="next-card empty">
        <Illustration name="calendar" />
        <div><b>{t('Add your term plan to get suggestions')}</b><p>{t('Upload your scheme of work or course plan. AcademicFlow then tells you what to prepare for each week, before you need it.')}</p></div>
        <Link className="btn primary small" to="/teacher/courses"><Icon name="up" size={16} />{t('Set up a term plan')}</Link>
      </div>
    );
  }

  const missing = s ? s.items.filter((i) => !i.ready) : [];
  // Lesson plan first, so everything after it follows the plan.
  const makeAll = async () => {
    setRunning(true);
    const order = [...missing].sort((a, b) => (a.type === 'lesson_plan' ? -1 : b.type === 'lesson_plan' ? 1 : 0));
    let ok = 0;
    for (const it of order) {
      setBusy((b) => ({ ...b, [it.key]: 'writing' }));
      try { await makeForWeek(s, it); ok += 1; setBusy((b) => ({ ...b, [it.key]: 'done' })); } catch { setBusy((b) => ({ ...b, [it.key]: 'error' })); }
    }
    setRunning(false);
    toast.show({ title: t('{n} of {m} ready for week {w}', { n: ok, m: order.length, w: s.week }), sub: `${s.course}: ${s.topic}`, action: { label: t('Open library'), fn: () => nav('/teacher/library') } });
    reload(); setBusy({});
  };

  return (
    <>
      {s ? (
        <div className="next-card">
          <div className="next-head">
            <div>
              <span className="next-kicker">{t('Next up')}{s.current ? ` · ${t('this week')}` : ''}</span>
              <b>{t('Week {n}', { n: s.week })}: {s.topic || s.course}</b>
              <p>{s.code ? `${s.code} ${s.course}` : s.course} · {t('First lesson')} {when(s, t)}</p>
            </div>
            <button className="btn primary small" disabled={running} onClick={makeAll}><Icon name="spark" size={16} />{running ? t('Writing…') : missing.length > 1 ? t('Make all {n}', { n: missing.length }) : t('Make it')}</button>
          </div>
          <div className="next-items">
            {s.items.map((i) => {
              const st = busy[i.key] || (i.ready ? 'done' : 'todo');
              return (
                <div key={i.key} className={`next-item ${st}`}>
                  <i>{st === 'done' ? <Icon name="check" size={13} stroke={3} /> : st === 'writing' ? <span className="spin" /> : st === 'error' ? '!' : ''}</i>
                  <span>{itemLabel(i.label, t)}</span>
                  {st === 'todo' && !running && (
                    i.type === 'lesson_plan'
                      ? <Link className="mini" to={`/teacher/courses/${s.courseId}?week=${s.week}&lp=1`}>{t('Upload or write')}</Link>
                      : <button className="mini" onClick={() => nav('/teacher/generate', { state: generateState(s, i) })}>{t('Check first')}</button>
                  )}
                  {st === 'done' && i.contentId && <Link className="mini" to={`/teacher/library/${i.contentId}`}>{t('Open')}</Link>}
                </div>
              );
            })}
          </div>
          {s.outcomes?.length > 0 && <p className="next-out"><b>{t('Outcomes')}:</b> {s.outcomes.join(' · ')}</p>}
        </div>
      ) : (
        <div className="next-card done"><Icon name="check" size={20} stroke={3} /><div><b>{t('Everything is ready for the next weeks')}</b><p>{t('Well done. New suggestions appear as your term plan moves on.')}</p></div></div>
      )}
      {later.length > 0 && (
        <div className="next-later">
          {later.map((x) => (
            <Link key={`${x.courseId}-${x.week}`} to={`/teacher/courses/${x.courseId}?week=${x.week}`} className="later-row">
              <span className="later-w">{t('Week {n}', { n: x.week })}</span>
              <span className="later-t"><b>{x.topic}</b><small>{x.course} · {fmtDay(x.due, { weekday: 'short', day: 'numeric', month: 'short' })}</small></span>
              <span className={`later-n ${x.ready === x.total ? 'ok' : ''}`}>{x.ready}/{x.total}</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

export function MakeTiles() {
  const { t } = usePrefs();
  return (
    <>
      <div className="make-tiles">
        {TILES.map(([type, name, desc, c]) => (
          <Link key={type} className="make-tile" style={{ '--c': c }} to="/teacher/generate" state={{ form: { contentType: type } }}>
            <i><Icon name="spark" size={18} /></i><b>{t(name)}</b><small>{t(desc)}</small>
          </Link>
        ))}
      </div>
      <Link className="make-else" to="/teacher/generate">{t('Something else')}<Icon name="arrow" size={15} /></Link>
    </>
  );
}

