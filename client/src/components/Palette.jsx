// Quick search (Ctrl K or Cmd K): jump to pages, saved material, requests and people, or start an action.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { useT } from '../prefs/prefs';
import { courseColor, fmtDate, label } from '../format';
import Icon from './Icon';
import { Thumb } from './ui';

export default function Palette({ open, onClose, pages }) {
  const t = useT();
  const nav = useNavigate();
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [data, setData] = useState({ items: [], people: [], leave: [], problems: [] });
  const inp = useRef(null);

  useEffect(() => {
    if (!open) return;
    setQ(''); setSel(0);
    setTimeout(() => inp.current?.focus(), 10);
    const calls = user.role === 'teacher'
      ? [api('/content').then((d) => ({ items: d.items })), api('/leave/me').then((d) => ({ leave: d.leaves })), api('/problems/me').then((d) => ({ problems: d.reports }))]
      : user.role === 'admin'
        ? [api('/users').then((d) => ({ people: d.users })), api('/leave').then((d) => ({ leave: d.leaves })), api('/problems').then((d) => ({ problems: d.reports }))]
        : [];
    Promise.allSettled(calls).then((rs) => setData(Object.assign({ items: [], people: [], leave: [], problems: [] }, ...rs.filter((r) => r.status === 'fulfilled').map((r) => r.value))));
  }, [open, user.role]);

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const has = (...xs) => !s || xs.some((x) => String(x || '').toLowerCase().includes(s));
    const g = [];
    const items = data.items.filter((i) => has(i.topic, i.gradeLevel, label(i.contentType))).slice(0, 5)
      .map((i) => ({ key: `i${i._id}`, thumb: { title: `${t(label(i.contentType))}: ${i.topic}`, color: courseColor(i.gradeLevel || i.contentType) }, title: `${t(label(i.contentType))}: ${i.topic}`, sub: [i.gradeLevel, fmtDate(i.createdAt)].filter(Boolean).join(', '), go: () => nav(`/teacher/library/${i._id}`) }));
    if (items.length) g.push([t('Material'), items]);
    const people = data.people.filter((p) => s && has(p.name, p.subject, p.email)).slice(0, 5)
      .map((p) => ({ key: `p${p._id}`, icon: 'users', title: p.name, sub: p.subject || p.email, go: () => nav('/admin/teachers') }));
    if (people.length) g.push([t('People'), people]);
    const reqs = [...data.leave.filter((l) => s && has(l.user?.name, l.leaveType, l.reason)).map((l) => ({ key: `l${l._id}`, icon: 'calendar', title: `${l.user?.name ? `${l.user.name}, ` : ''}${t(label(l.leaveType))} ${t('leave')}`, sub: `${fmtDate(l.startDate)} ${t('to')} ${fmtDate(l.endDate)}, ${t(label(l.status))}`, go: () => nav(`/${user.role}/leave`) })),
      ...data.problems.filter((p) => s && has(p.title, p.category, p.user?.name)).map((p) => ({ key: `r${p._id}`, icon: 'wrench', title: p.title, sub: `${t(label(p.category))}, ${t(label(p.status))}`, go: () => nav(`/${user.role}/problems`) }))].slice(0, 5);
    if (reqs.length) g.push([t('Requests'), reqs]);
    const pg = pages.filter(([, text]) => has(text)).map(([to, text, icon]) => ({ key: `g${to}`, icon, title: text, sub: t('Go to page'), go: () => nav(to) }));
    if (pg.length) g.push([t('Pages'), pg]);
    if (user.role === 'teacher') {
      const topic = q.trim();
      g.push([t('Actions'), [{ key: 'new', icon: 'spark', title: topic ? t('Make new material on "{q}"', { q: topic }) : t('Make new material'), sub: t('Uses your saved syllabus'), go: () => nav(`/teacher/generate${topic ? `?topic=${encodeURIComponent(topic)}` : ''}`) }]]);
    }
    return g;
  }, [q, data, pages, nav, t, user.role]);
  const flat = groups.flatMap(([, xs]) => xs);

  useEffect(() => { setSel(0); }, [q]);
  if (!open) return null;
  const go = (x) => { onClose(); x.go(); };
  const key = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(flat.length - 1, s + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    if (e.key === 'Enter' && flat[sel]) go(flat[sel]);
    if (e.key === 'Escape') onClose();
  };
  let n = -1;
  return (
    <div className="pal-bg" onMouseDown={onClose}>
      <div className="pal" role="dialog" aria-modal="true" aria-label={t('Search')} onMouseDown={(e) => e.stopPropagation()}>
        <div className="pal-q"><Icon name="search" size={22} /><input ref={inp} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={key} placeholder={t('Search material, requests, people and pages')} aria-label={t('Search')} /><kbd className="kbd">Esc</kbd></div>
        <div className="pal-list">
          {groups.map(([name, xs]) => (
            <div key={name}><small>{name}</small>
              {xs.map((x) => { n += 1; const i = n; return (
                <button key={x.key} className={`pal-item ${i === sel ? 'on' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => go(x)}>
                  {x.thumb ? <Thumb title={x.thumb.title} color={x.thumb.color} /> : <span className="pic"><Icon name={x.icon} size={19} /></span>}
                  <span style={{ minWidth: 0 }}><b>{x.title}</b><p>{x.sub}</p></span>
                  {i === sel && <span className="k">{t('Enter to open')}</span>}
                </button>
              ); })}
            </div>
          ))}
          {!flat.length && <p className="muted" style={{ padding: 14 }}>{t('Nothing found.')}</p>}
        </div>
      </div>
    </div>
  );
}
