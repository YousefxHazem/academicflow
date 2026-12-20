import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { useToast } from '../../components/Toast';
import { Badge, Card, EmptyState, PageHeader } from '../../components/ui';
import Icon from '../../components/Icon';
import { fmtDate, fmtTime } from '../../format';
import { KIND_COLOR, KIND_ICON, noticesChanged } from '../../lib/notices';

// One message in the inbox. Opening it marks it read; "Got it" confirms it; replies when allowed.
export function Notice({ n, onChange, compact }) {
  const { t } = usePrefs();
  const toast = useToast();
  const [open, setOpen] = useState(!compact && n.urgent && !n.ackAt);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (fn) => { setBusy(true); try { await fn(); onChange?.(); noticesChanged(); } catch (e) { toast.show({ title: e.message, tone: 'error' }); } finally { setBusy(false); } };
  const toggle = () => { setOpen(!open); if (!n.readAt) act(() => api(`/notifications/${n._id}/read`, { method: 'POST' })); };
  const ack = () => act(() => api(`/notifications/${n._id}/ack`, { method: 'POST' }));
  const reply = () => act(async () => { await api(`/notifications/${n._id}/replies`, { method: 'POST', body: { text } }); setText(''); toast.show({ title: t('Reply sent') }); });
  const from = n.from?.name || t('AcademicFlow');
  return (
    <div className={`notice ${n.readAt ? '' : 'unread'} ${n.urgent && !n.ackAt ? 'urgent' : ''}`} style={{ '--c': n.urgent ? 'var(--c-red)' : KIND_COLOR[n.kind] }}>
      <button type="button" className="notice-head" onClick={toggle} aria-expanded={open}>
        <span className="ic"><Icon name={n.urgent ? 'alert' : KIND_ICON[n.kind]} size={18} /></span>
        <span className="nt"><b>{n.title}</b><small>{from} · {fmtDate(n.createdAt)} {fmtTime(n.createdAt)}</small></span>
        {n.urgent && <Badge tone="red">{t('Urgent')}</Badge>}
        {!n.readAt && <span className="nd" aria-label={t('Unread')} />}
      </button>
      {open && (
        <div className="notice-body">
          {n.body && <p className="pre">{n.body}</p>}
          {n.link && <Link className="link small" to={n.link}>{t('Open')} <Icon name="arrow" size={14} /></Link>}
          {n.kind === 'message' && (
            <div className="notice-acts">
              {n.ackAt ? <span className="muted small"><Icon name="check" size={14} /> {t('You confirmed this on {d}', { d: fmtDate(n.ackAt) })}</span>
                : <button className="btn small" disabled={busy} onClick={ack}><Icon name="check" size={15} />{t('Got it')}</button>}
            </div>
          )}
          {n.replies?.map((r, i) => <div className="my-reply" key={i}><small>{t('Your reply')} · {fmtDate(r.at)}</small>{r.text}</div>)}
          {n.allowReplies && (
            <div className="reply-box">
              <input value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder={t('Write a short reply')} aria-label={t('Write a short reply')}
                onKeyDown={(e) => { if (e.key === 'Enter' && text.trim()) reply(); }} />
              <button className="btn small ghost" disabled={busy || !text.trim()} onClick={reply}><Icon name="send" size={15} />{t('Send')}</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function Inbox() {
  const { t } = usePrefs();
  const [tab, setTab] = useState('all');
  const { data, reload } = useApi('/notifications/mine');
  const items = data?.items || [];
  const shown = items.filter((n) => tab === 'all' || (tab === 'unread' ? !n.readAt : tab === 'urgent' ? n.urgent : n.kind === 'message'));
  const readAll = async () => { await api('/notifications/read-all', { method: 'POST' }); reload(); noticesChanged(); };
  return (
    <>
      <PageHeader title={t('Inbox')} sub={t('Messages from the office and updates about your leave, reports and timetable.')}
        actions={data?.unread > 0 && <button className="btn ghost" onClick={readAll}><Icon name="check" size={16} />{t('Mark all as read')}</button>} />
      <div className="tabs">{[['all', t('All')], ['unread', t('Unread'), data?.unread], ['urgent', t('Urgent'), data?.urgent], ['message', t('From the office')]].map(([k, x, n]) => (
        <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{x}{n > 0 && <span className="seg-n">{n}</span>}</button>
      ))}</div>
      <Card>
        {shown.length ? <div className="notices">{shown.map((n) => <Notice key={n._id} n={n} onChange={reload} />)}</div>
          : <EmptyState art="pencil" title={t('Nothing here')}>{t('New messages appear here as soon as they are sent.')}</EmptyState>}
      </Card>
    </>
  );
}
