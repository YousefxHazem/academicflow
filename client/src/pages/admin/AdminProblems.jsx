import { useState } from 'react';
import { api, getToken } from '../../api';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { useToast } from '../../components/Toast';
import { Card, EmptyState, PageHeader, StatusSelect } from '../../components/ui';
import Icon from '../../components/Icon';
import { fmtDate, label } from '../../format';
import Suggestions from '../../components/Suggestions';
import { CAT_COLOR } from '../teacher/Problems';

async function openPhoto(id) {
  const res = await fetch(`/api/problems/${id}/photo`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (res.ok) window.open(URL.createObjectURL(await res.blob()), '_blank');
}

export default function AdminProblems() {
  const { t } = usePrefs();
  const toast = useToast();
  const [status, setStatus] = useState('');
  const { data, reload } = useApi(`/problems${status ? `?status=${status}` : ''}`);
  const update = async (r, s) => {
    const before = r.status;
    await api(`/problems/${r._id}`, { method: 'PATCH', body: { status: s } }); reload();
    toast.show({ title: t('Status changed to {s}', { s: t(label(s)).toLowerCase() }), sub: r.title, action: { label: t('Undo'), fn: async () => { await api(`/problems/${r._id}`, { method: 'PATCH', body: { status: before } }); reload(); } } });
  };
  return (
    <>
      <PageHeader title={t('Problem reports')} sub={t('Reports from your staff. Update the status as work progresses so the teacher can follow it.')} />
      <Suggestions areas={['Problems']} title="Suggestions for problem reports" />
      <div className="tabs">{[['', t('All')], ['open', t('Open')], ['in_progress', t('In progress')], ['resolved', t('Resolved')]].map(([k, x]) => (
        <button key={k || 'all'} className={status === k ? 'on' : ''} onClick={() => setStatus(k)}>{x}</button>
      ))}</div>
      <Card>
        {data?.reports.length ? data.reports.map((r) => (
          <div className="req" key={r._id} style={{ '--c': CAT_COLOR[r.category] }}>
            <div className="ic"><Icon name="wrench" size={19} /></div>
            <div><b>{r.title}</b><p>{r.description}</p>
              <p>{r.user?.name}, {t(label(r.category))}, {fmtDate(r.createdAt)}{r.photoPath && <> · <button className="link small" onClick={() => openPhoto(r._id)}><Icon name="photo" size={14} /> {t('View photo')}</button></>}</p></div>
            <div className="acts"><StatusSelect value={r.status} options={['open', 'in_progress', 'resolved']} onChange={(s) => update(r, s)} /></div>
          </div>
        )) : <EmptyState art="wrench" title={t('No reports here')}>{t('Reports from your staff appear here as soon as they are sent.')}</EmptyState>}
      </Card>
    </>
  );
}
