import { useApi } from '../../useApi';
import SectorSwitch, { useSector } from '../../components/Sector';
import { Card, EmptyState, Figure, Figures, PageHeader } from '../../components/ui';
import { usePrefs } from '../../prefs/prefs';
import Suggestions from '../../components/Suggestions';
import { BalanceBars, Legend, BALANCE_KEY } from '../../components/Charts';

const clean = (n) => n.replace(' (demo)', '');
const SHORT = { 'Applied Science University': 'ASU', 'University of Bahrain': 'UoB', 'Bahrain Polytechnic': 'Polytechnic', 'Ahlia University': 'Ahlia' };
const shortName = (n) => SHORT[clean(n)] || clean(n).replace(/ (Secondary|Primary|Intermediate) School/, '');

export default function MinistryResources() {
  const { t } = usePrefs();
  const [sector, setSector] = useSector();
  const { data } = useApi(`/analytics/ministry?type=${sector}`);
  if (!data || data.type !== sector) return <p className="muted">{t('Loading…')}</p>;
  const noun = sector === 'university' ? t('universities') : t('schools');
  const tr = data.suggestedTransfers;
  const bal = data.resourceBalance.flatMap((g) => g.schools.map((x) => x.balance));
  const range = [Math.min(0, ...bal), Math.max(0, ...bal)];
  const allNames = data.resourceBalance.flatMap((g) => g.schools.map((x) => shortName(x.school)));
  const gap = data.resourceBalance.reduce((a, g) => a + g.totalGap, 0);
  const moved = tr.reduce((a, x) => a + x.quantity, 0);
  return (
    <>
      <PageHeader title={t('Resource planning')}
        sub={t('Working units compared with each institution requirement, across {noun} only. Spare units at one can cover a shortage at another.', { noun })}
        actions={<SectorSwitch sector={sector} onChange={setSector} counts={data.sectors} />} />
      <Suggestions key={sector} query={`?type=${sector}`} areas={['Resources']} show={6} title="Suggested moves and purchases" />
        <Figures>
          <Figure label={t('Units short across {noun}', { noun })} value={gap} note={t('{n} resource types affected', { n: data.resourceBalance.filter((g) => g.totalGap > 0).length })} tone={gap ? 'warn' : ''} />
          <Figure label={t('Covered by suggested transfers')} value={moved} note={gap ? t('{p}% of the shortage', { p: Math.round((moved / gap) * 100) }) : ''} />
          <Figure label={t('Suggested transfers')} value={tr.length} note={t('Physical resources only')} />
        </Figures>

      <Card title={t('Suggested transfers')} sub={t('From the institution with the most spare units to the one with the largest shortage')}>
        {tr.length ? (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>{t('Resource')}</th><th>{t('From')}</th><th>{t('To')}</th><th className="num">{t('Units')}</th></tr></thead>
            <tbody>{tr.map((x, i) => (
              <tr key={i}><td>{x.resource}</td><td>{clean(x.from)}</td><td>{clean(x.to)}</td><td className="num"><b>{x.quantity}</b></td></tr>
            ))}</tbody>
          </table></div>
        ) : <EmptyState art="books" title={t('No transfers needed')} />}
      </Card>
      <div className="section-head">
        <div><h2>{t('Balance by institution')}</h2><div className="sub">{t('Working units minus the number required, one chart per resource on the same scale')}</div></div>
        <Legend items={BALANCE_KEY} />
      </div>
      <div className="grid2">
        {data.resourceBalance.map((g) => (
          <Card key={g.name} title={g.name} sub={`${t('{n} short', { n: g.totalGap })}, ${t('{n} spare', { n: g.totalSurplus })}${g.kind === 'digital' ? `, ${t('digital licence, not transferable')}` : ''}`}>
            <BalanceBars data={g.schools.map((s) => ({ name: shortName(s.school), balance: s.balance }))} legend={false} range={range} names={allNames} />
          </Card>
        ))}
      </div>
    </>
  );
}
