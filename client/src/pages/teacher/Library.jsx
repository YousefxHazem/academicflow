import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api';
import Preview, { Downloads } from '../../components/Preview';
import { useApi } from '../../useApi';
import { usePrefs } from '../../prefs/prefs';
import { useToast } from '../../components/Toast';
import { Badge, CourseChip, EmptyState, PageHeader, Thumb } from '../../components/ui';
import Icon from '../../components/Icon';
import { courseColor, fmtDate, label } from '../../format';

export function Library() {
  const { t } = usePrefs();
  const toast = useToast();
  const [tab, setTab] = useState(() => (new URLSearchParams(window.location.search).get('tab') === 'drafts' ? 'drafts' : 'saved')); // saved | all | drafts
  const [q, setQ] = useState('');
  const [course, setCourse] = useState('');
  const { data, reload } = useApi('/content');
  const all = data?.items || [];
  const drafts = all.filter((i) => !i.savedToLibrary);
  const items = tab === 'saved' ? all.filter((i) => i.savedToLibrary) : tab === 'drafts' ? drafts : all;
  const courses = useMemo(() => [...new Set(items.map((i) => i.gradeLevel).filter(Boolean))], [items]);
  const shown = items.filter((i) => (!course || i.gradeLevel === course) && (!q || `${i.topic} ${i.gradeLevel} ${label(i.contentType)}`.toLowerCase().includes(q.toLowerCase())));
  const left = (i) => Math.max(0, Math.round((new Date(i.expiresAt || Date.now()) - Date.now()) / 3600000));
  const keep = async (e, i) => { e.preventDefault(); await api(`/content/${i._id}`, { method: 'PATCH', body: { savedToLibrary: true } }); toast.show({ title: t('Saved to your library'), sub: i.topic }); reload(); };
  return (
    <>
      <PageHeader title={t('Library')} sub={t('Everything you have made. Saved items stay here for reuse in later terms.')} actions={<Link className="btn primary" to="/teacher/generate"><Icon name="spark" size={17} />{t('Make material')}</Link>} />
      <div className="row wrap" style={{ marginBottom: 14 }}>
        <div className="tabs" style={{ margin: 0 }}>
          <button className={tab === 'saved' ? 'on' : ''} onClick={() => setTab('saved')}>{t('Saved')}</button>
          <button className={tab === 'drafts' ? 'on' : ''} onClick={() => setTab('drafts')}>{t('Not saved yet')}{drafts.length > 0 && <span className="seg-n">{drafts.length}</span>}</button>
          <button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>{t('All made')}</button>
        </div>
        {courses.length > 1 && (
          <div className="chips">
            <button className={`chip ${!course ? 'on' : ''}`} onClick={() => setCourse('')}>{t('All courses')}</button>
            {courses.map((c) => <button key={c} className={`chip ${course === c ? 'on' : ''}`} onClick={() => setCourse(c)}><span className="dot" style={{ '--c': courseColor(c) }} />{c}</button>)}
          </div>
        )}
        <span className="spacer" />
        <input style={{ maxWidth: 280 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Filter by topic')} aria-label={t('Filter by topic')} />
      </div>
      {tab === 'drafts' && <p className="muted small" style={{ marginBottom: 10 }}>{t('Material you made but did not save is kept for 48 hours, then removed. Save anything you want to keep.')}</p>}
      <section className="card"><div className="card-body" style={{ paddingTop: 16 }}>
        {shown.length ? (
          <div className="tiles">
            {shown.map((i) => {
              const c = courseColor(i.gradeLevel || i.contentType);
              return (
                <Link className="tile" key={i._id} to={`/teacher/library/${i._id}`}>
                  <Thumb title={`${t(label(i.contentType))}: ${i.topic}`} color={c} />
                  <div style={{ minWidth: 0 }}>
                    <b>{i.topic}</b><p>{t(label(i.contentType))}, {fmtDate(i.createdAt)}</p>
                    <p dir="ltr" style={{ textAlign: 'start' }}>{i.syllabusFileName || ''}</p>
                    <div className="meta"><CourseChip name={i.gradeLevel} color={c} />
                      {i.savedToLibrary ? (tab === 'all' && <Badge tone="green" icon="book">{t('Saved')}</Badge>) : <>
                        <Badge tone={left(i) < 12 ? 'red' : 'amber'} icon="clock">{left(i) < 1 ? t('Removed soon') : t('Removed in {n} h', { n: left(i) })}</Badge>
                        <button className="btn small" onClick={(e) => keep(e, i)}><Icon name="book" size={14} />{t('Save')}</button>
                      </>}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : items.length ? <p className="muted">{t('Nothing matches this filter.')}</p> : tab === 'drafts' ? (
          <EmptyState art="books" title={t('Nothing waiting')}>{t('Everything you made is saved.')}</EmptyState>
        ) : (
          <EmptyState art="books" title={tab === 'saved' ? t('Nothing saved yet') : t('Nothing made yet')} action={<Link className="btn primary" to="/teacher/generate"><Icon name="spark" size={17} />{t('Make your first worksheet')}</Link>}>
            {t('When you save material it is kept here, ready to download or edit next term.')}
          </EmptyState>
        )}
      </div></section>
    </>
  );
}

export function LibraryItem() {
  const { t } = usePrefs();
  const toast = useToast();
  const { id } = useParams();
  const nav = useNavigate();
  const { data, setData } = useApi(`/content/${id}`);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  if (!data) return null;
  const item = data.item;
  const c = courseColor(item.gradeLevel || item.contentType);

  const saveEdit = async () => {
    const before = item.contentText;
    const d = await api(`/content/${id}`, { method: 'PATCH', body: { contentText: draft, savedToLibrary: true } });
    setData(d); setEditing(false);
    toast.show({ title: t('Changes saved'), action: { label: t('Undo'), fn: async () => setData(await api(`/content/${id}`, { method: 'PATCH', body: { contentText: before } })) } });
  };
  // Deleting waits five seconds so it can be undone.
  const remove = () => {
    let undone = false;
    const timer = setTimeout(() => { if (!undone) api(`/content/${id}`, { method: 'DELETE' }).catch(() => {}); }, 5200);
    toast.show({ title: t('Material deleted'), sub: item.topic, ms: 5000, action: { label: t('Undo'), fn: () => { undone = true; clearTimeout(timer); nav(`/teacher/library/${id}`); } } });
    nav('/teacher/library');
  };

  return (
    <>
      <PageHeader back={<Link to="/teacher/library" className="back"><Icon name="back" size={16} />{t('Library')}</Link>} title={item.topic}
        sub={[t(label(item.contentType)), item.gradeLevel, `${t('made')} ${fmtDate(item.createdAt)}`, item.syllabusFileName ? `${t('from')} ${item.syllabusFileName}` : t('no syllabus')].filter(Boolean).join(', ')}
        actions={<>
          <Downloads item={item} />
          {!editing && <button className="btn" onClick={() => { setDraft(item.contentText); setEditing(true); }}><Icon name="edit" size={16} />{t('Edit')}</button>}
          <button className="btn danger" onClick={remove}><Icon name="trash" size={16} />{t('Delete')}</button>
        </>} />
      {editing ? (
        <section className="card"><div className="card-body stack" style={{ paddingTop: 16 }}>
          <textarea rows={24} value={draft} onChange={(e) => setDraft(e.target.value)} className="mono" />
          <div className="row"><button className="btn primary" onClick={saveEdit}>{t('Save changes')}</button><button className="btn ghost" onClick={() => setEditing(false)}>{t('Cancel')}</button></div>
        </div></section>
      ) : (
        <div style={{ '--c': c, maxWidth: 1000 }}><Preview item={item} /></div>
      )}
    </>
  );
}
