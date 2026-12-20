import { useState } from 'react';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { useToast } from '../../components/Toast';
import { Alert, Badge, Card, EmptyState, Field } from '../../components/ui';
import Icon from '../../components/Icon';
import { fmtDate, label } from '../../format';
import { PageHeader } from '../../components/ui';

export default function Leave() {
  const { t } = usePrefs();
  const toast = useToast();
  const types = useApi('/leave/types');
  const mine = useApi('/leave/me');
  const [f, setF] = useState({ leaveType: 'annual', startDate: '', endDate: '', reason: '' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault(); setErr('');
    try {
      await api('/leave', { method: 'POST', body: f });
      toast.show({ title: t('Request sent'), sub: t('Your administrator has been told.') });
      setF({ ...f, startDate: '', endDate: '', reason: '' });
      mine.reload();
    } catch (x) { setErr(x.message); }
  };

  return (
    <>
      <PageHeader title={t('Leave')} sub={t('Requests go to your administrator. You can send them from anywhere, including your phone.')} />
      <div className="grid-main">
        <Card title={t('New request')}>
          <form className="form-grid" onSubmit={submit}>
            <Field label={t('Leave type')}>
              <select value={f.leaveType} onChange={set('leaveType')}>{types.data?.types.map((x) => <option key={x} value={x}>{t(label(x))}</option>)}</select>
            </Field>
            <div className="hide-sm" />
            <Field label={t('From')}><input type="date" value={f.startDate} onChange={set('startDate')} required /></Field>
            <Field label={t('To')}><input type="date" value={f.endDate} min={f.startDate} onChange={set('endDate')} required /></Field>
            <div className="span2"><Field label={t('Reason (optional)')}><textarea rows={2} value={f.reason} onChange={set('reason')} /></Field></div>
            <div className="span2 form-actions"><button className="btn primary"><Icon name="calendar" size={17} />{t('Send request')}</button></div>
          </form>
          <Alert kind="error" onClose={() => setErr('')}>{err}</Alert>
        </Card>
        <Card title={t('My requests')}>
          {mine.data?.leaves.length ? mine.data.leaves.map((l) => (
            <div className="req" key={l._id} style={{ '--c': 'var(--c-purple)' }}>
              <div className="ic"><Icon name="calendar" size={19} /></div>
              <div><b>{t('{type} leave', { type: t(label(l.leaveType)) })}</b><p>{fmtDate(l.startDate)} {t('to')} {fmtDate(l.endDate)}, {l.days} {t(l.days === 1 ? 'day' : 'days')}{l.reviewNote ? `. ${l.reviewNote}` : ''}</p></div>
              <div className="acts"><Badge value={l.status} /></div>
            </div>
          )) : <EmptyState art="calendar" title={t('No requests yet')}>{t('When you ask for leave it appears here with its status.')}</EmptyState>}
        </Card>
      </div>
    </>
  );
}
