import { Link } from 'react-router-dom';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { Card, Figure, Figures, PageHeader } from '../../components/ui';
import Icon from '../../components/Icon';
import Suggestions from '../../components/Suggestions';
import { courseColor } from '../../format';

// How ready each teacher's materials are for this week and next, against their own term plans.
const Ready = ({ s, t }) => {
  if (!s) return <span className="muted small">{t('No upcoming week')}</span>;
  const pct = s.total ? Math.round((s.ready / s.total) * 100) : 0;
  return (
    <div className="ready">
      <div className="ready-top"><b>{t('Week {n}', { n: s.n })}</b><span className={pct === 100 ? 'ok' : pct === 0 ? 'none' : ''}>{s.ready}/{s.total}</span></div>
      <div className="ready-bar"><i style={{ width: `${pct}%` }} className={pct === 100 ? 'ok' : ''} /></div>
      <small>{s.topic}</small>
    </div>
  );
};

// Whole term for one teacher: all courses added together.
const sumTerm = (r) => r.courses.reduce((a, c) => ({ ready: a.ready + c.term.ready, total: a.total + c.term.total, dueReady: a.dueReady + c.term.dueReady, dueTotal: a.dueTotal + c.term.dueTotal, behind: Math.max(a.behind, c.term.weeksBehind) }), { ready: 0, total: 0, dueReady: 0, dueTotal: 0, behind: 0 });
const pc = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const Status = ({ s, t }) => (s.behind ? <span className="badge red">{t(s.behind === 1 ? '1 week behind' : '{n} weeks behind', { n: s.behind })}</span>
  : s.ready > s.dueTotal ? <span className="badge green">{t('Ahead of plan')}</span> : <span className="badge green">{t('Up to date')}</span>);

// A reminder message, already written, for the teachers who are behind.
const remind = (items) => ({
  compose: {
    to: items.map(({ r }) => String(r.id)),
    title: 'Term plan: please catch up',
    body: items.length === 1
      ? `You are ${items[0].s.behind === 1 ? '1 week' : `${items[0].s.behind} weeks`} behind your term plan (${items[0].s.ready} of ${items[0].s.total} materials made for the term). Please add the missing lesson plans and materials this week. Open Term plans or My day in AcademicFlow and use Make all to write what is missing.`
      : 'You are behind your term plan. Please add the missing lesson plans and materials this week. Open Term plans or My day in AcademicFlow and use Make all to write what is missing.',
  },
});

function TermCard({ rows, t }) {
  const list = rows.filter((r) => r.courses.length).map((r) => ({ r, s: sumTerm(r) })).sort((a, b) => pc(b.s.ready, b.s.total) - pc(a.s.ready, a.s.total));
  const behind = list.filter((x) => x.s.behind);
  return (
    <Card title={t('Whole term')} sub={t('Materials made out of everything the term plans need. The line marks what should be ready by the end of this week.')}
      action={behind.length > 1 && <Link className="btn small" to="/admin/messages" state={remind(behind)}><Icon name="bell" size={15} />{t('Remind all who are behind ({n})', { n: behind.length })}</Link>}>
      <div className="term-list">
        {list.map(({ r, s }) => (
          <div className="term-row" key={r.id}>
            <div className="term-who"><b>{r.name}</b><small>{r.courses.map((c) => c.code || c.name).join(', ')}</small></div>
            <div className="term-bar" title={`${s.ready}/${s.total}`}>
              <i style={{ width: `${pc(s.ready, s.total)}%` }} className={s.behind ? 'late' : ''} />
              <em style={{ insetInlineStart: `${pc(s.dueTotal, s.total)}%` }} />
            </div>
            <div className="term-num"><b>{pc(s.ready, s.total)}%</b><small>{t('{a} of {b} materials', { a: s.ready, b: s.total })}</small></div>
            <div className="term-act"><Status s={s} t={t} />
              {s.behind > 0 && <Link className="btn small ghost" to="/admin/messages" state={remind([{ r, s }])}>{t('Send a reminder')}<Icon name="arrow" size={14} /></Link>}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}

export default function AdminPlans() {
  const { t } = usePrefs();
  const { data } = useApi('/planning/progress');
  const rows = data?.teachers || [];
  const all = rows.flatMap((r) => r.courses);
  const withPlan = rows.filter((r) => r.courses.some((c) => c.planned)).length;
  const thisWeek = all.filter((c) => c.current);
  const ready = thisWeek.filter((c) => c.current.ready === c.current.total).length;
  const noTt = rows.filter((r) => !r.lessonsPerWeek).length;
  const planned = rows.filter((r) => r.courses.length).map(sumTerm);
  const termReady = planned.reduce((n, s) => n + s.ready, 0), termTotal = planned.reduce((n, s) => n + s.total, 0);
  const onTrack = planned.filter((s) => !s.behind).length;
  return (
    <>
      <PageHeader title={t('Plan progress')} sub={t('Each teacher\'s materials against their own term plan: the whole term, this week and next. Teachers see the same in "Next up".')} />
      <Suggestions areas={['Planning']} title="Suggestions for planning" />
      <Figures>
        <Figure label={t('Teachers with a term plan')} value={withPlan} unit={`/ ${rows.length}`} note={t('{n} courses in total', { n: all.length })} />
        <Figure label={t('Term materials made')} value={`${pc(termReady, termTotal)}%`} note={t('{a} of {b} for the whole term', { a: termReady, b: termTotal })} />
        <Figure label={t('Teachers up to date')} value={onTrack} unit={`/ ${planned.length}`} tone={onTrack === planned.length ? 'green' : 'red'} note={t('Everything due by this week is made')} />
        <Figure label={t('Courses ready this week')} value={ready} unit={`/ ${thisWeek.length}`} tone={thisWeek.length && ready === thisWeek.length ? 'green' : undefined} note={t('All materials made')} />
        <Figure label={t('Teachers without a timetable')} value={noTt} tone={noTt ? 'red' : 'green'} note={noTt ? t('Add them in Timetables') : t('Everyone has one')} />
      </Figures>
      <TermCard rows={rows} t={t} />
      <Card title={t('Teachers')} sub={t('Sorted by name')}>
        <div className="table-wrap"><table className="table plans">
          <thead><tr><th>{t('Teacher')}</th><th>{t('Course')}</th><th>{t('Plan')}</th><th>{t('Whole term')}</th><th>{t('This week')}</th><th>{t('Next week')}</th></tr></thead>
          <tbody>
            {rows.map((r) => (r.courses.length ? r.courses : [null]).map((c, i) => (
              <tr key={`${r.id}-${i}`}>
                {i === 0 && <td rowSpan={Math.max(1, r.courses.length)}><b>{r.name}</b><div className="muted small">{r.subject} · {t('{n} lessons a week', { n: r.lessonsPerWeek })}</div></td>}
                {c ? <>
                  <td><span className="dot" style={{ '--c': courseColor(c.name) }} /> {c.code ? `${c.code} ${c.name}` : c.name}<div className="muted small">{(c.classes || []).join(', ')}</div></td>
                  <td className="small">{t('{n} weeks', { n: c.planned })}<div className="muted">{t('{n} lesson plans', { n: c.lessonPlans })}</div></td>
                  <td><div className="ready"><div className="ready-top"><b>{pc(c.term.ready, c.term.total)}%</b><span className={c.term.weeksBehind ? 'none' : 'ok'}>{c.term.ready}/{c.term.total}</span></div>
                    <div className="ready-bar"><i style={{ width: `${pc(c.term.ready, c.term.total)}%` }} className={c.term.weeksBehind ? '' : 'ok'} /></div>
                    <small>{c.term.weeksBehind ? t(c.term.weeksBehind === 1 ? '1 week behind' : '{n} weeks behind', { n: c.term.weeksBehind }) : t('Up to date')}</small></div></td>
                  <td><Ready s={c.current} t={t} /></td>
                  <td><Ready s={c.next} t={t} /></td>
                </> : <td colSpan={5} className="muted"><Icon name="alert" size={14} /> {t('No term plan yet')}</td>}
              </tr>
            )))}
          </tbody>
        </table></div>
      </Card>
    </>
  );
}
