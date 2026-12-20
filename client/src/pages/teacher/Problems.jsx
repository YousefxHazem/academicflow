import { useState } from 'react';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { useToast } from '../../components/Toast';
import { Alert, Badge, Card, EmptyState, Field, FileDrop, PageHeader } from '../../components/ui';
import Icon from '../../components/Icon';
import { fmtDate, label } from '../../format';

const CATS = ['maintenance', 'hr', 'student_behaviour', 'safety', 'it', 'other'];
export const CAT_COLOR = { maintenance: 'var(--c-orange)', hr: 'var(--c-purple)', student_behaviour: 'var(--c-pink)', safety: 'var(--c-red)', it: 'var(--c-blue)', other: 'var(--c-teal)' };

export default function Problems() {
  const { t } = usePrefs();
  const toast = useToast();
  const mine = useApi('/problems/me');
  const [f, setF] = useState({ category: 'maintenance', title: '', description: '' });
  const [photo, setPhoto] = useState(null);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault(); setErr('');
    const fd = new FormData();
    Object.entries(f).forEach(([k, v]) => fd.append(k, v));
    if (photo) fd.append('photo', photo);
    try {
      await api('/problems', { method: 'POST', form: fd });
      toast.show({ title: t('Report sent'), sub: t('Your administrator can see it now.') });
      setF({ category: f.category, title: '', description: '' }); setPhoto(null);
      mine.reload();
    } catch (x) { setErr(x.message); }
  };

  return (
    <>
      <PageHeader title={t('Report a problem')} sub={t('Maintenance, safety, IT, HR or student behaviour. Your administrator sees the report straight away.')} />
      <div className="grid-main">
        <Card title={t('New report')}>
          <form className="stack" onSubmit={submit}>
            <Field label={t('Category')}>
              <div className="chips">{CATS.map((c) => <button type="button" key={c} className={`chip ${f.category === c ? 'on' : ''}`} onClick={() => setF({ ...f, category: c })}><span className="dot" style={{ '--c': CAT_COLOR[c] }} />{t(label(c))}</button>)}</div>
            </Field>
            <Field label={t('What is wrong?')}><input value={f.title} onChange={set('title')} required placeholder={t('for example Projector broken in room 214')} /></Field>
            <Field label={t('Details')}><textarea rows={3} value={f.description} onChange={set('description')} required /></Field>
            <Field label={t('Photo (optional)')}><FileDrop accept="image/*" capture="environment" file={photo} onChange={setPhoto} what={t('a photo')} note={t('JPG or PNG, up to 5 MB')} tag="IMG" /></Field>
            <div className="form-actions"><button className="btn primary"><Icon name="wrench" size={17} />{t('Send report')}</button></div>
          </form>
          <Alert kind="error" onClose={() => setErr('')}>{err}</Alert>
        </Card>
        <Card title={t('My reports')}>
          {mine.data?.reports.length ? mine.data.reports.map((r) => (
            <div className="req" key={r._id} style={{ '--c': CAT_COLOR[r.category] }}>
              <div className="ic"><Icon name="wrench" size={19} /></div>
              <div><b>{r.title}</b><p>{t(label(r.category))}, {fmtDate(r.createdAt)}{r.adminNote ? `. ${t('Administrator')}: ${r.adminNote}` : ''}</p></div>
              <div className="acts"><Badge value={r.status} /></div>
            </div>
          )) : <EmptyState art="wrench" title={t('No reports yet')}>{t('Anything you report appears here, and you can follow it until it is fixed.')}</EmptyState>}
        </Card>
      </div>
    </>
  );
}
