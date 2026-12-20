import { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { useToast } from '../../components/Toast';
import { Alert, Badge, Card, EmptyState, Field, Modal, PageHeader, Seg } from '../../components/ui';
import Icon from '../../components/Icon';
import { fmtDate, fmtTime } from '../../format';
import Suggestions from '../../components/Suggestions';
import { noticesChanged } from '../../lib/notices';

const blank = { title: '', body: '', everyone: true, to: [], urgent: false, allowReplies: false };

function Detail({ id, onClose }) {
  const { t } = usePrefs();
  const { data } = useApi(`/notifications/${id}`);
  const n = data?.notification;
  return (
    <Modal title={n?.title || t('Message')} onClose={onClose}>
      {!n ? <p className="muted">{t('Loading')}</p> : (
        <>
          {n.body && <p className="pre" style={{ marginBottom: 12 }}>{n.body}</p>}
          <div className="sec-t">{t('Teachers')}</div>
          <table className="table compact"><thead><tr><th>{t('Teacher')}</th><th>{t('Read')}</th><th>{t('Got it')}</th></tr></thead>
            <tbody>{n.recipients.map((r) => (
              <tr key={r.user?._id}><td>{r.user?.name}</td>
                <td>{r.readAt ? `${fmtDate(r.readAt)} ${fmtTime(r.readAt)}` : <span className="muted">{t('Not yet')}</span>}</td>
                <td>{r.ackAt ? <Badge tone="green">{fmtTime(r.ackAt)}</Badge> : <span className="muted">{t('Not yet')}</span>}</td></tr>
            ))}</tbody></table>
          {n.allowReplies && <>
            <div className="sec-t" style={{ marginTop: 14 }}>{t('Replies')}</div>
            {n.replies.length ? n.replies.map((r) => <div className="my-reply" key={r._id}><small>{r.user?.name} · {fmtDate(r.at)} {fmtTime(r.at)}</small>{r.text}</div>)
              : <p className="muted">{t('No replies yet')}</p>}
          </>}
        </>
      )}
    </Modal>
  );
}

export default function AdminMessages() {
  const { t } = usePrefs();
  const toast = useToast();
  const teachers = useApi('/users');
  const sent = useApi('/notifications/sent');
  // A suggestion can open this page with the message already written (for example asking teachers to cover).
  const pre = useLocation().state?.compose;
  const [f, setF] = useState(pre ? { ...blank, ...pre, everyone: false } : blank);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState(null);
  const list = useMemo(() => (teachers.data?.users || []).filter((u) => u.role === 'teacher'), [teachers.data]);
  const match = list.filter((u) => !q || `${u.name} ${u.subject || ''}`.toLowerCase().includes(q.toLowerCase()));
  const pick = (id) => setF({ ...f, to: f.to.includes(id) ? f.to.filter((x) => x !== id) : [...f.to, id] });

  const send = async (e) => {
    e.preventDefault(); setErr('');
    if (!f.everyone && !f.to.length) return setErr(t('Choose at least one teacher'));
    setBusy(true);
    try {
      const r = await api('/notifications', { method: 'POST', body: f });
      toast.show({ title: r.recipients === 1 ? t('Message sent to 1 teacher') : t('Message sent to {n} teachers', { n: r.recipients }), sub: f.title });
      setF(blank); sent.reload();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const remove = async (m) => { await api(`/notifications/${m._id}`, { method: 'DELETE' }); sent.reload(); toast.show({ title: t('Message removed'), sub: m.title }); };
  const open = (m) => { setView(m._id); setTimeout(() => { sent.reload(); noticesChanged(); }, 600); };

  return (
    <>
      <PageHeader title={t('Messages')} sub={t('Write to all teachers or chosen ones. See who has read it and who pressed Got it.')} />
      <Suggestions areas={['Messages']} title="Suggestions for messages" />
      <div className="grid-main msg-grid">
        <Card title={t('New message')}>
          <form onSubmit={send} className="msg-form">
            {err && <Alert kind="error">{err}</Alert>}
            <Field label={t('Send to')}>
              <Seg value={f.everyone ? 'all' : 'some'} onChange={(v) => setF({ ...f, everyone: v === 'all' })} label={t('Send to')}
                options={[['all', t('All teachers ({n})', { n: list.length })], ['some', t('Choose teachers')]]} />
            </Field>
            {!f.everyone && (
              <div className="pick-list">
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search teachers')} aria-label={t('Search teachers')} />
                <div className="pick-acts"><span className="muted small">{t('{n} chosen', { n: f.to.length })}</span>
                  <button type="button" className="link small" onClick={() => setF({ ...f, to: [...new Set([...f.to, ...match.map((u) => u._id)])] })}>{t('Choose all shown')}</button>
                  {f.to.length > 0 && <button type="button" className="link small" onClick={() => setF({ ...f, to: [] })}>{t('Clear')}</button>}</div>
                <div className="pick-rows">{match.map((u) => (
                  <label key={u._id} className="pick-row"><input type="checkbox" checked={f.to.includes(u._id)} onChange={() => pick(u._id)} /><span>{u.name}</span><small>{u.subject}</small></label>
                ))}</div>
              </div>
            )}
            <Field label={t('Title')}><input required minLength={2} maxLength={160} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field label={t('Message')} hint={t('Optional')}><textarea rows={5} maxLength={4000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
            <label className="check"><input type="checkbox" checked={f.urgent} onChange={(e) => setF({ ...f, urgent: e.target.checked })} />
              <span><b>{t('Urgent')}</b><small>{t('Pinned at the top of My day until the teacher presses Got it.')}</small></span></label>
            <label className="check"><input type="checkbox" checked={f.allowReplies} onChange={(e) => setF({ ...f, allowReplies: e.target.checked })} />
              <span><b>{t('Allow short replies')}</b><small>{t('Teachers can answer in a sentence or two.')}</small></span></label>
            <button className="btn" disabled={busy}><Icon name="send" size={16} />{busy ? t('Sending') : t('Send message')}</button>
          </form>
        </Card>
        <Card title={t('Sent')}>
          {sent.data?.items.length ? sent.data.items.map((m) => (
            <div className="req" key={m._id} style={{ '--c': m.urgent ? 'var(--c-red)' : 'var(--c-blue)' }}>
              <div className="ic"><Icon name={m.urgent ? 'alert' : 'bell'} size={19} /></div>
              <div><b>{m.title}</b>
                <p>{m.everyone ? t('All teachers') : m.total === 1 ? t('1 teacher') : t('{n} teachers', { n: m.total })} · {fmtDate(m.createdAt)}{m.from ? ` · ${m.from}` : ''}</p>
                <div className="receipts">
                  <span title={t('Read')}><Icon name="eye" size={14} /> {m.read}/{m.total}</span>
                  <span title={t('Got it')}><Icon name="check" size={14} /> {m.acked}/{m.total}</span>
                  {m.allowReplies && <span title={t('Replies')}><Icon name="send" size={14} /> {m.replies}{m.newReplies > 0 && <Badge tone="red" icon={false}>{t('{n} new', { n: m.newReplies })}</Badge>}</span>}
                  {m.urgent && <Badge tone="red">{t('Urgent')}</Badge>}
                </div>
                <div className="bar"><i style={{ width: `${m.total ? (m.read / m.total) * 100 : 0}%` }} /></div></div>
              <div className="acts">
                <button className="btn small ghost" onClick={() => open(m)}>{t('Details')}</button>
                <button className="icon-btn" onClick={() => remove(m)} aria-label={t('Remove')} title={t('Remove')}><Icon name="trash" size={17} /></button>
              </div>
            </div>
          )) : <EmptyState art="pencil" title={t('No messages yet')}>{t('Messages you send appear here with their read receipts.')}</EmptyState>}
        </Card>
      </div>
      {view && <Detail id={view} onClose={() => setView(null)} />}
    </>
  );
}
