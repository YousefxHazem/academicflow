import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import SectorSwitch, { useSector } from '../../components/Sector';
import { Card, Figure, Figures, PageHeader } from '../../components/ui';
import Icon from '../../components/Icon';
import Suggestions from '../../components/Suggestions';
import { TrendChart, CountBars, SERIES } from '../../components/Charts';

const clean = (n) => n.replace(' (demo)', '');
const TARGET = 90;

export default function MinistryHome() {
  const { t } = usePrefs();
  const [sector, setSector] = useSector();
  const { data, error } = useApi(`/analytics/ministry?type=${sector}`);
  if (error) return <p className="alert error">{error}</p>;
  if (!data || data.type !== sector) return <p className="muted">{t('Loading…')}</p>;
  const noun = sector === 'university' ? t('universities') : t('schools');
  const s = data.schools;
  const teachers = s.reduce((a, x) => a + x.teachers, 0);
  const avg = teachers ? Math.round((s.reduce((a, x) => a + x.avgAttendanceRate * x.teachers, 0) / teachers) * 10) / 10 : 0;
  const ranked = [...s].sort((a, b) => b.avgAttendanceRate - a.avgAttendanceRate);
  const series = s.map((x) => ({ name: clean(x.name), points: x.trend.filter((p) => p.present > 0 || p.rate > 0), avg: x.avgAttendanceRate }));
  const leaderIdx = s.indexOf(ranked[0]);
  const days = (x) => x.trend.filter((p) => p.present > 0 || p.rate > 0);
  const always = s.filter((x) => days(x).length && days(x).every((p) => p.rate >= TARGET)).map((x) => clean(x.name));
  const mostly = s.filter((x) => { const d = days(x); return d.length && d.filter((p) => p.rate < TARGET).length > d.length / 2; }).map((x) => clean(x.name));
  const list = (xs) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${t('and')} ${xs[xs.length - 1]}`;
  // One plain sentence that says what the chart shows.
  const headline = ranked[0] ? t('{name} has the most staff on time over the last two weeks, {p}% on average.', { name: clean(ranked[0].name), p: ranked[0].avgAttendanceRate }) : '';
  const detail = [always.length ? t('{names} stayed above the {target}% target every day.', { names: list(always), target: TARGET }) : '', mostly.length ? t('{names} were below it on most days.', { names: list(mostly) }) : ''].filter(Boolean).join(' ');
  return (
    <>
      <PageHeader title={t('Compare institutions')} sub={t('Read-only comparison of {noun} only, so each institution is measured against others of the same kind. Last two school weeks.', { noun })}
        actions={<SectorSwitch sector={sector} onChange={setSector} counts={data.sectors} />} />
      {headline && <div className="summary"><Icon name="spark" size={22} /><div><b>{headline}</b>{detail && <p>{detail}</p>}</div></div>}
      <Figures>
        <Figure label={t('Most staff on time')} value={ranked[0]?.avgAttendanceRate ?? 0} unit="%" note={ranked[0] ? clean(ranked[0].name) : ''} />
        <Figure label={t('Average attendance')} value={avg} unit="%" note={avg >= TARGET ? t('Above the {target}% target', { target: TARGET }) : t('Below the {target}% target', { target: TARGET })} tone={avg >= TARGET ? 'good' : 'warn'} />
        <Figure label={t('Teaching staff')} value={teachers} note={t('Across {n} {noun}', { n: s.length, noun })} />
        <Figure label={t('Open problem reports')} value={s.reduce((a, x) => a + x.openProblems, 0)} note={t('Not yet resolved')} />
        <Figure label={t('Leave awaiting decision')} value={s.reduce((a, x) => a + x.pendingLeave, 0)} note={t('With institution administrators')} />
      </Figures>
      <Suggestions key={sector} query={`?type=${sector}`} show={5} />
      <div className="grid-main" style={{ marginBottom: 16 }}>
        <Card title={t('Staff on time, day by day')} sub={t('Dashed line is the {target}% target, red line is the latest day.', { target: TARGET })}>
          <TrendChart series={series} target={TARGET} highlight={leaderIdx} />
        </Card>
        <Card title={t('Ranking')} sub={t('Average over the last two weeks')}>
          {ranked.map((x, i) => (
            <div className="rank" key={x.schoolId} style={{ '--c': SERIES[s.indexOf(x) % SERIES.length] }}>
              <b className="muted">{i + 1}</b>
              <div><b>{clean(x.name)}</b><div className="bar"><i style={{ width: `${Math.max(2, (x.avgAttendanceRate - 50) * 2)}%` }} /></div></div>
              <span className="pct num">{x.avgAttendanceRate}%</span>
            </div>
          ))}
        </Card>
      </div>
      <Card title={t('Institutions')} sub={t('Sorted from highest attendance')}>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>{t('Institution')}</th><th className="num">{t('Teachers')}</th><th>{t('Attendance')}</th><th className="num">{t('Open problems')}</th><th className="num">{t('Leave waiting')}</th></tr></thead>
          <tbody>{ranked.map((x) => (
            <tr key={x.schoolId}>
              <td><span className="dot" style={{ '--c': SERIES[s.indexOf(x) % SERIES.length], marginInlineEnd: 8 }} />{clean(x.name)}</td>
              <td className="num">{x.teachers}</td>
              <td><span className="meter" style={{ '--c': SERIES[s.indexOf(x) % SERIES.length] }}><span style={{ width: `${x.avgAttendanceRate}%` }} /></span><span className="num">{x.avgAttendanceRate}%</span></td>
              <td className="num">{x.openProblems}</td><td className="num">{x.pendingLeave}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </Card>
      <div className="grid2">
        <Card title={t('Leave by type')} sub={t('All {noun}', { noun })}><CountBars data={data.leaveByType} rows={Math.max(data.leaveByType.length, data.problemsByCategory.length)} color="#8B6CC9" /></Card>
        <Card title={t('Problem reports by category')} sub={t('All {noun}', { noun })}><CountBars data={data.problemsByCategory} rows={Math.max(data.leaveByType.length, data.problemsByCategory.length)} color="#E8960C" /></Card>
      </div>
    </>
  );
}
