import { useState } from 'react';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { useToast } from '../../components/Toast';
import { Badge, Card, EmptyState, Field, Modal, PageHeader } from '../../components/ui';
import Icon from '../../components/Icon';
import { fmtDate, label } from '../../format';
import Suggestions from '../../components/Suggestions';
import { withUndo } from '../../lib/undo';

export default function AdminLeave() {
  const { t } = usePrefs();
  const toast = useToast();
  const [status, setStatus] = useState('pending');
  const { data, reload } = useApi(`/leave${status ? `?status=${status}` : ''}`);
  const [hidden, setHidden] = useState({});
  const [reject, setReject] = useState(null);
  const decide = (l, decision, note = '') => {
    setHidden((h) => ({ ...h, [l._id]: true }));
    withUndo(toast, { title: decision === 'approved' ? t('Leave approved') : t('Leave declined'), sub: `${l.user?.name}, ${fmtDate(l.startDate)}`,
      run: () => api(`/leave/${l._id}`, { method: 'PUT', body: { decision, note } }), onUndo: () => setHidden((h) => ({ ...h, [l._id]: false })), onDone: reload });
  };
  const list = (data?.leaves || []).filter((l) => !hidden[l._id]);
  return (
    <>
      <PageHeader title={t('Leave requests')} sub={t('Approve or decline requests from your staff. Each decision is recorded with your name and the time.')} />
      <Suggestions areas={['Leave', 'Cover']} title="Suggestions for leave and cover" />
      <div className="tabs">{[['pending', t('Waiting')], ['approved', t('Approved')], ['rejected', t('Declined')], ['', t('All')]].map(([k, x]) => (
        <button key={k || 'all'} className={status === k ? 'on' : ''} onClick={() => setStatus(k)}>{x}</button>
      ))}</div>
      <Card>
        {list.length ? list.map((l) => (
          <div className="req" key={l._id} style={{ '--c': 'var(--c-purple)' }}>
            <div className="ic"><Icon name="calendar" size={19} /></div>
            <div><b>{l.user?.name}, {t('{type} leave', { type: t(label(l.leaveType)).toLowerCase() })}</b>
              <p>{fmtDate(l.startDate)} {t('to')} {fmtDate(l.endDate)}, {l.days} {t(l.days === 1 ? 'day' : 'days')}{l.reason ? `. ${l.reason}` : ''}{l.reviewedBy ? `. ${t('Decided by {name}', { name: l.reviewedBy.name })}` : ''}</p></div>
            <div className="acts">{l.status === 'pending' ? <><button className="btn primary small" onClick={() => decide(l, 'approved')}>{t('Approve')}</button><button className="btn small" onClick={() => setReject(l)}>{t('Decline')}</button></> : <Badge value={l.status} />}</div>
          </div>
        )) : <EmptyState art="envelope" title={status === 'pending' ? t('You are all caught up') : t('No requests here')}>{status === 'pending' ? t('New leave requests will appear here.') : null}</EmptyState>}
      </Card>
      {reject && (
        <Modal title={t('Decline leave for {name}', { name: reject.user?.name })} onClose={() => setReject(null)}>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); decide(reject, 'rejected', e.target.note.value); setReject(null); }}>
            <Field label={t('Reason (shown to the teacher, optional)')}><textarea name="note" rows={3} /></Field>
            <div className="form-actions"><button className="btn primary">{t('Decline request')}</button><button type="button" className="btn" onClick={() => setReject(null)}>{t('Cancel')}</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}
