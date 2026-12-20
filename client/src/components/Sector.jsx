import { useSearchParams } from 'react-router-dom';
import { useT } from '../prefs/prefs';
import { Seg } from './ui';

// Universities are compared only with universities, and schools only with schools.
export function useSector() {
  const [params, setParams] = useSearchParams();
  const sector = params.get('sector') === 'school' ? 'school' : 'university';
  return [sector, (v) => setParams({ sector: v }, { replace: true })];
}

export default function SectorSwitch({ sector, onChange, counts }) {
  const t = useT();
  return <Seg value={sector} onChange={onChange} label={t('Sector')} options={[['university', t('Universities'), counts?.universities], ['school', t('Schools'), counts?.schools]]} />;
}
