import { useState } from 'react';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { Alert, Card, Field, PageHeader } from '../../components/ui';
import { usePrefs } from '../../prefs/prefs';

export default function AdminTeachers() {
  const { t } = usePrefs();
  const { data, reload } = useApi('/users');
  const [f, setF] = useState({ name: '', email: '', subject: '', password: '' });
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    try {
      await api('/users', { method: 'POST', body: f });
      setMsg({ kind: 'success', text: t('Account created for {name}.', { name: f.name }) });
      setF({ name: '', email: '', subject: '', password: '' }); reload();
    } catch (x) { setMsg({ kind: 'error', text: x.details?.[0] ? `${x.details[0].path}: ${x.details[0].msg}` : x.message }); }
  };
  return (
    <>
      <PageHeader title={t('Teachers')} sub={t('Create accounts for your teaching staff. Teachers sign in with the email and temporary password you set.')} />
      
      <Card title={t('Add a teacher')}>
        <form className="form-grid" onSubmit={submit}>
          <Field label={t('Full name')}><input value={f.name} onChange={set('name')} required /></Field>
          <Field label={t('Email')}><input type="email" dir="ltr" value={f.email} onChange={set('email')} required /></Field>
          <Field label={t('Subject')}><input value={f.subject} onChange={set('subject')} /></Field>
          <Field label={t('Temporary password')} hint={t('At least 8 characters')}><input type="password" value={f.password} onChange={set('password')} required minLength={8} autoComplete="new-password" /></Field>
          <div className="span2 form-actions"><button className="btn primary">{t('Create account')}</button></div>
        </form>
        {msg && <Alert kind={msg.kind} onClose={() => setMsg(null)}>{msg.text}</Alert>}
      </Card>
      <Card title={t('Teaching staff')} sub={t('{n} accounts', { n: data?.users.length ?? 0 })}>
        <div className="table-wrap"><table className="table"><thead><tr><th>{t('Name')}</th><th>{t('Subject')}</th><th className="hide-sm">{t('Email')}</th></tr></thead>
          <tbody>{data?.users.map((u) => <tr key={u._id}><td>{u.name}</td><td>{u.subject}</td><td className="hide-sm">{u.email}</td></tr>)}</tbody>
        </table></div>
      </Card>
      
    </>
  );
}
