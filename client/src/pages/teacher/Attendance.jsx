import { useState } from 'react';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { useToast } from '../../components/Toast';
import { Alert, Badge, Card, EmptyState } from '../../components/ui';
import Icon from '../../components/Icon';
import { fmtDate, fmtTime, today } from '../../format';
import { PlannerHead } from './TeacherHome';

const DEMO = import.meta.env.VITE_DEMO_MODE !== 'false';

// NFR-08: high-accuracy browser geolocation with clear errors.
function getPosition(t) {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error(t('This device or browser does not support GPS location.')));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (err) => reject(new Error(err.code === 1 ? t('Location permission was denied. Allow location access for this site and try again.') : t('Could not get your GPS location. Move near a window or outdoors and try again.'))),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}

export default function Attendance() {
  const { t } = usePrefs();
  const toast = useToast();
  const { data, reload } = useApi('/attendance/me');
  const school = useApi('/schools/mine');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const rec = data?.records.find((r) => r.date === today());
  const action = rec?.clockIn ? (rec.clockOut ? null : 'clockout') : 'clockin';
  const sc = school.data?.school;

  const run = async (useSchool) => {
    setBusy(true); setErr('');
    try {
      // Demo only: pretend to stand 40 m from the gate
      const pos = useSchool ? { lat: sc.gpsLatitude + 0.00036, lng: sc.gpsLongitude } : await getPosition(t);
      const r = await api(`/attendance/${action}`, { method: 'POST', body: pos });
      toast.show({ title: action === 'clockin' ? t('Clocked in') : t('Clocked out'), sub: r.message });
      reload();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <>
      <div className="planner" style={{ marginBottom: 16 }}>
        <PlannerHead right={<><b>{t('Attendance')}</b><span>{sc ? t('Clock in within {m} m of the {name} gate.', { m: sc.gpsRadiusMetres, name: sc.name }) : ''}</span></>} />
        <div className="card-body" style={{ padding: '22px 32px 24px' }}>
          <div className="clock-big">
            <div className={`ring ${rec?.clockIn ? 'ok' : ''}`}>{rec?.clockIn ? <span className="tm">{fmtTime(rec.clockIn)}</span> : <span className="pin" />}</div>
            <div>
              <h2 style={{ fontSize: 22 }}>{rec?.clockIn ? (rec.clockOut ? t('All done for today') : t('You are clocked in')) : t('Ready when you reach the gate')}</h2>
              <p className="muted" style={{ marginTop: 4 }}>{rec?.clockIn ? (rec.gpsVerified ? t('Inside campus, {m} m from the gate.', { m: rec.clockInDistanceMetres }) : t('Entered by the administrator.')) : t('Your location is checked only when you press the button. It is not tracked otherwise.')}</p>
              <div className="times">
                <div><div className="k">{t('Clock-in')}</div><div className="v">{rec?.clockIn ? fmtTime(rec.clockIn) : '--:--'}</div></div>
                <div><div className="k">{t('Clock-out')}</div><div className="v">{rec?.clockOut ? fmtTime(rec.clockOut) : '--:--'}</div></div>
                {rec && <div><div className="k">{t('Status')}</div><div style={{ marginTop: 6 }}><Badge value={rec.status} /></div></div>}
              </div>
              <div className="row wrap" style={{ marginTop: 18 }}>
                {action && <button className="btn primary big" disabled={busy} onClick={() => run(false)}><Icon name="pin" size={19} />{busy ? t('Checking your location…') : action === 'clockin' ? t('Clock in') : t('Clock out')}</button>}
                {DEMO && action && <button className="btn ghost" disabled={busy || !sc} onClick={() => run(true)}>{t('Demo: use school location')}</button>}
              </div>
              <Alert kind="error" onClose={() => setErr('')}>{err}</Alert>
            </div>
          </div>
        </div>
      </div>
      <Card title={t('History')} sub={t('Last 60 school days')}>
        {data?.records.length ? (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>{t('Date')}</th><th className="num">{t('In')}</th><th className="num">{t('Out')}</th><th>{t('Status')}</th><th className="num">{t('Distance from gate')}</th></tr></thead>
            <tbody>{data.records.map((r) => (
              <tr key={r._id}>
                <td>{fmtDate(r.date)}</td><td className="num">{fmtTime(r.clockIn) || '–'}</td><td className="num">{fmtTime(r.clockOut) || '–'}</td>
                <td><Badge value={r.status} />{r.overrides?.length > 0 && <span className="sub">{t('Corrected by the administrator')}</span>}</td>
                <td className="num">{r.gpsVerified ? `${r.clockInDistanceMetres} m` : t('Manual entry')}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <EmptyState art="calendar" title={t('No attendance yet')}>{t('Your clock-ins appear here, one line per school day.')}</EmptyState>}
      </Card>
    </>
  );
}
