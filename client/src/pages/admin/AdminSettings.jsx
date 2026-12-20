import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { Alert, Card, Field, PageHeader } from '../../components/ui';
import { usePrefs } from '../../prefs/prefs';

export default function AdminSettings() {
  const { t } = usePrefs();
  const { data } = useApi('/schools/mine');
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { if (data) setF({ ...data.school, customLeaveTypes: (data.school.customLeaveTypes || []).join(', ') }); }, [data]);
  if (!f) return null;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const useHere = () => navigator.geolocation?.getCurrentPosition(
    (p) => setF({ ...f, gpsLatitude: p.coords.latitude.toFixed(6), gpsLongitude: p.coords.longitude.toFixed(6) }),
    () => setMsg({ kind: 'error', text: t('Could not read your location.') }), { enableHighAccuracy: true });

  const save = async (e) => {
    e.preventDefault();
    try {
      await api('/schools/mine', { method: 'PATCH', body: {
        gpsRadiusMetres: Number(f.gpsRadiusMetres), gpsLatitude: Number(f.gpsLatitude), gpsLongitude: Number(f.gpsLongitude),
        dayStartTime: f.dayStartTime, location: f.location,
        customLeaveTypes: f.customLeaveTypes.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
      } });
      setMsg({ kind: 'success', text: t('Settings saved.') });
    } catch (x) { setMsg({ kind: 'error', text: x.message }); }
  };

  return (
    <>
      <PageHeader title={t('School settings')} sub={t('These values control GPS clock-in and the leave types your teachers can choose.')} />
      
      <Card title={f.name} sub={t('School gate and school day')}>
        <form className="form-grid" onSubmit={save}>
          <Field label={t('Gate latitude')}><input type="number" step="any" value={f.gpsLatitude} onChange={set('gpsLatitude')} required /></Field>
          <Field label={t('Gate longitude')}><input type="number" step="any" value={f.gpsLongitude} onChange={set('gpsLongitude')} required /></Field>
          <div className="span2"><button type="button" className="btn small" onClick={useHere}>{t('Use my current location as the gate')}</button></div>
          <Field label={t('GPS tolerance radius (metres)')} hint={t('Clock-in is accepted only inside this distance from the gate (10 to 5000 m)')}>
            <input type="number" min="10" max="5000" value={f.gpsRadiusMetres} onChange={set('gpsRadiusMetres')} required />
          </Field>
          <Field label={t('School day starts')} hint={t('Clock-ins after this time are marked late')}><input type="time" value={f.dayStartTime} onChange={set('dayStartTime')} /></Field>
          <Field label={t('Custom leave types')} hint={t('Comma separated, added to the standard types')}><input value={f.customLeaveTypes} onChange={set('customLeaveTypes')} placeholder={t('for example conference, training')} /></Field>
          <div className="span2 form-actions"><button className="btn primary">{t('Save settings')}</button></div>
        </form>
        {msg && <Alert kind={msg.kind} onClose={() => setMsg(null)}>{msg.text}</Alert>}
      </Card>
      
    </>
  );
}
