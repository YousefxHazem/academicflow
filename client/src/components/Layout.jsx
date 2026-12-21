import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth';
import { api } from '../api';
import { usePrefs } from '../prefs/prefs';
import { useToast } from './Toast';
import Logo from './Logo';
import Icon from './Icon';
import Palette from './Palette';
import { useNoticesChanged } from '../lib/notices';

// [path, text, icon, count key]
const NAV = {
  teacher: [[null, [['/teacher', 'My day', 'home'], ['/teacher/generate', 'Make material', 'spark'], ['/teacher/library', 'Library', 'book', 'lib'], ['/teacher/ask', 'Ask AcademicFlow', 'search'], ['/teacher/inbox', 'Inbox', 'bell', 'inbox']]],
    ['Planning', [['/teacher/courses', 'Term plans', 'layers'], ['/teacher/calendar', 'Calendar', 'calendar'], ['/teacher/templates', 'Word templates', 'file']]],
    ['My work', [['/teacher/attendance', 'Attendance', 'pin'], ['/teacher/leave', 'Leave', 'out'], ['/teacher/problems', 'Report a problem', 'wrench']]]],
  admin: [[null, [['/admin', 'Overview', 'home']]],
    ['Staff', [['/admin/attendance', 'Attendance', 'pin'], ['/admin/leave', 'Leave requests', 'out', 'leave'], ['/admin/teachers', 'Teachers', 'users'], ['/admin/messages', 'Messages', 'bell', 'inbox']]],
    ['Planning', [['/admin/timetables', 'Timetables and calendar', 'calendar'], ['/admin/plans', 'Plan progress', 'chart'], ['/admin/templates', 'Word templates', 'file']]],
    ['Operations', [['/admin/problems', 'Problem reports', 'wrench', 'problems'], ['/admin/resources', 'Resources', 'layers'], ['/admin/settings', 'Settings', 'settings']]]],
  ministry: [[null, [['/ministry', 'Compare institutions', 'chart'], ['/ministry/resources', 'Resource planning', 'layers']]]],
};
const TABS = {
  teacher: [['/teacher', 'My day', 'home'], ['/teacher/generate', 'Make', 'spark'], ['/teacher/library', 'Library', 'book'], ['/teacher/calendar', 'Calendar', 'calendar'], ['/teacher/attendance', 'Clock in', 'pin']],
  admin: [['/admin', 'Overview', 'home'], ['/admin/attendance', 'Attendance', 'pin'], ['/admin/leave', 'Leave', 'calendar'], ['/admin/problems', 'Problems', 'wrench']],
  ministry: [['/ministry', 'Compare', 'chart'], ['/ministry/resources', 'Resources', 'layers']],
};
const ROLE_LABEL = { teacher: 'Teacher', admin: 'School administrator', ministry: 'Ministry of Education' };
export const initials = (n) => n.replace(/^(Dr|Mr|Ms|Mrs|Prof)\.\s*/, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export function PrefButtons() {
  const { lang, setLang, theme, setTheme, t } = usePrefs();
  return (
    <>
      <button type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={t(theme === 'dark' ? 'Light mode' : 'Dark mode')}>
        <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />{t(theme === 'dark' ? 'Light' : 'Dark')}
      </button>
      <button type="button" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} aria-label={lang === 'ar' ? 'English' : 'العربية'}>
        <Icon name="globe" size={16} />{lang === 'ar' ? 'English' : 'العربية'}
      </button>
    </>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const { t } = usePrefs();
  const { libraryNew, setLibraryNew } = useToast();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const [pal, setPal] = useState(false);
  const [counts, setCounts] = useState({});
  const [offline, setOffline] = useState(typeof navigator !== 'undefined' && navigator.onLine === false);

  useEffect(() => {
    if (user.role !== 'admin') return;
    Promise.all([api('/leave?status=pending'), api('/problems?status=open')])
      .then(([l, p]) => setCounts((c) => ({ ...c, leave: l.leaves.length, problems: p.reports.length }))).catch(() => {});
  }, [user.role, loc.pathname]);
  // Unread messages for teachers, new replies for administrators. Checked every minute and after inbox changes.
  const loadInbox = useCallback(() => {
    if (user.role === 'ministry') return;
    api('/notifications/count').then((r) => setCounts((c) => ({ ...c, inbox: r.unread }))).catch(() => {});
  }, [user.role]);
  useEffect(() => { loadInbox(); }, [loadInbox, loc.pathname]);
  useEffect(() => { const id = setInterval(loadInbox, 60000); return () => clearInterval(id); }, [loadInbox]);
  useNoticesChanged(loadInbox);
  const inboxPath = user.role === 'admin' ? '/admin/messages' : '/teacher/inbox';
  useEffect(() => { if (loc.pathname.startsWith('/teacher/library')) setLibraryNew(false); }, [loc.pathname, setLibraryNew]);
  useEffect(() => {
    const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPal((p) => !p); } };
    const on = () => setOffline(false), off = () => setOffline(true);
    window.addEventListener('keydown', k); window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  const org = user.school?.name || t('Ministry of Education, Bahrain');
  const pages = NAV[user.role].flatMap(([, items]) => items).map(([to, text, icon]) => [to, t(text), icon]);
  const mac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);

  return (
    <div className="shell">
      <aside className={`side ${open ? 'open' : ''}`}>
        <Logo inverse />
        <div className="side-org">{org}</div>
        <button className="side-search" onClick={() => setPal(true)}><Icon name="search" size={17} />{t('Search')}<kbd>{mac ? '⌘ K' : 'Ctrl K'}</kbd></button>
        <nav onClick={() => setOpen(false)} aria-label={t('Main')}>
          {NAV[user.role].map(([group, items]) => (
            <div key={group || 'main'} style={{ display: 'contents' }}>
              {group && <div className="nav-title">{t(group)}</div>}
              {items.map(([to, text, icon, count]) => (
                <NavLink key={to} to={to} end={to.split('/').length === 2} className={count === 'lib' && libraryNew ? 'glow' : ''}>
                  <Icon name={icon} size={19} />{t(text)}
                  {count === 'lib' && libraryNew && <span className="new">{t('New')}</span>}
                  {count && count !== 'lib' && counts[count] > 0 && <span className="count">{counts[count]}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="side-foot">
          <div className="side-prefs"><PrefButtons /></div>
          <div className="side-user">
            <span className="avatar">{initials(user.name)}</span>
            <div className="who"><strong>{user.name}</strong><span>{t(ROLE_LABEL[user.role])}{user.subject ? `, ${user.subject}` : ''}</span></div>
            <button className="icon-btn" onClick={logout} title={t('Sign out')} aria-label={t('Sign out')} style={{ marginInlineStart: 'auto' }}><Icon name="out" /></button>
          </div>
        </div>
      </aside>
      <div className="main">
        <header className="mobile-bar">
          <button className="icon-btn" onClick={() => setOpen(!open)} aria-label={t('Open menu')}><Icon name="menu" size={22} /></button>
          <Logo />
          <span className="spacer" />
          {user.role !== 'ministry' && (
            <NavLink className="icon-btn bell" to={inboxPath} aria-label={counts.inbox ? t('{n} unread', { n: counts.inbox }) : t('Inbox')}>
              <Icon name="bell" size={21} />{counts.inbox > 0 && <span className="bell-n">{counts.inbox > 9 ? '9+' : counts.inbox}</span>}
            </NavLink>
          )}
          <button className="icon-btn" onClick={() => setPal(true)} aria-label={t('Search')}><Icon name="search" size={21} /></button>
        </header>
        {import.meta.env.VITE_STATIC_DEMO === 'true' && <div className="demo-banner">{t('Clickable demo with sample data. Changes reset when the page reloads.')}</div>}
        {offline && <div className="alert warn" role="status"><span><Icon name="wifi" size={16} /> {t('You are offline. What you type is kept, and AcademicFlow will try again when the connection is back.')}</span></div>}
        <Outlet />
      </div>
      <nav className="tabbar" aria-label={t('Main')}>
        {TABS[user.role].map(([to, text, icon]) => (
          <NavLink key={to} to={to} end={to.split('/').length === 2}><span className="ti"><Icon name={icon} size={21} /></span>{t(text)}</NavLink>
        ))}
      </nav>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <Palette open={pal} onClose={() => setPal(false)} pages={pages} />
    </div>
  );
}
