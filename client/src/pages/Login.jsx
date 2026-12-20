import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { useT } from '../prefs/prefs';
import { Alert } from '../components/ui';
import Logo from '../components/Logo';
import Icon from '../components/Icon';
import { Notebook } from '../components/Illustrations';
import { PrefButtons } from '../components/Layout';

const PASSWORD = 'Password123!';
const ROLES = [
  { key: 'teacher', icon: 'book', title: 'Teacher', who: 'Dr. Sara Al-Mahmood', email: 'teacher.asu@academicflow.bh', c: 'var(--c-yellow)' },
  { key: 'teacher2', icon: 'book', title: 'Teacher 2', who: 'Dr. Ahmed Janahi', email: 'ahmed.janahi@asu.academicflow.bh', c: 'var(--c-orange)' },
  { key: 'admin', icon: 'building', title: 'Admin', who: 'Applied Science University', email: 'admin.asu@academicflow.bh', c: 'var(--c-blue)' },
  { key: 'ministry', icon: 'chart', title: 'Ministry', who: 'Kingdom of Bahrain', email: 'ministry@academicflow.bh', c: 'var(--c-green)' },
];

export default function Login() {
  const t = useT();
  const { login } = useAuth();
  const nav = useNavigate();
  const [role, setRole] = useState('teacher');
  const [email, setEmail] = useState(ROLES[0].email);
  const [password, setPassword] = useState(PASSWORD);
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const pick = (r) => { setRole(r.key); setEmail(r.email); setPassword(PASSWORD); setError(''); };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { const u = await login(email, password); nav(`/${u.role}`); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="signin">
      <div className="signin-l">
        <Logo inverse />
        <p>{t('Teaching material in minutes, attendance in one tap, and every request in one place.')}</p>
        <div className="ill"><Notebook /></div>
        <div className="foot">{t('CSC426 Graduation Project, Applied Science University, Bahrain')}</div>
      </div>
      <div className="signin-r">
        <div className="signin-prefs side-prefs" style={{ '--side-ln': 'var(--ln)' }}><PrefButtons /></div>
        <div className="signin-box">
          <h1>{t('Welcome back')}</h1>
          <p className="s">{t('Choose who you are. The demo account details are filled in for you.')}</p>
          <div className="roles" role="radiogroup" aria-label={t('Account type')}>
            {ROLES.map((r) => (
              <button type="button" key={r.key} role="radio" aria-checked={role === r.key} className={`role ${role === r.key ? 'on' : ''}`} style={{ '--c': r.c }} onClick={() => pick(r)}>
                <span className="ic"><Icon name={r.icon} size={22} /></span>{t(r.title)}<small>{t(r.who)}</small>
              </button>
            ))}
          </div>
          <form onSubmit={submit}>
            <label className="field"><span>{t('Email')}</span>
              <input type="email" dir="ltr" value={email} onChange={(e) => { setEmail(e.target.value); setRole(''); }} required autoComplete="username" placeholder="name@school.bh" />
            </label>
            <label className="field"><span>{t('Password')}</span>
              <span className="pass">
                <input type={show ? 'text' : 'password'} dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
                <button type="button" className="icon-btn" onClick={() => setShow(!show)} aria-label={t(show ? 'Hide password' : 'Show password')}><Icon name="eye" /></button>
              </span>
            </label>
            <button className="btn primary big block" disabled={busy}>{busy ? t('Opening…') : t('Open my planner')}</button>
          </form>
          <Alert kind="error">{error}</Alert>
        </div>
      </div>
    </div>
  );
}
