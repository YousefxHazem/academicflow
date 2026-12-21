import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { usePrefs } from '../../prefs/prefs';
import { Alert, Card, EmptyState, Markdown, PageHeader, Skeleton } from '../../components/ui';
import Icon from '../../components/Icon';

// Ask a question about your own term plans and saved materials. The server finds the passages
// that answer it (embedding search) and Claude answers from those passages only, citing them.
const EXAMPLES = [
  'When is the next test in my course?',
  'What do my plans say about integration by parts?',
  'Which weeks are revision weeks?',
  'What homework have I made on substitution?',
];

export default function Ask() {
  const { t } = usePrefs();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [asked, setAsked] = useState('');
  const [err, setErr] = useState('');

  const ask = async (question) => {
    const text = (question ?? q).trim();
    if (text.length < 3) return;
    setQ(text); setBusy(true); setErr(''); setRes(null); setAsked(text);
    try { setRes(await api('/ask', { method: 'POST', body: { question: text } })); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title={t('Ask AcademicFlow')} sub={t('Ask about your own term plans and saved materials. The answer only uses what is in them, and shows where each fact came from.')} />
      <div className="stack">
        <Card>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); ask(); }}>
            <div className="ask-row">
              <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} placeholder={t('for example When is Quiz 3 and what does it cover?')} aria-label={t('Your question')} />
              <button className="btn primary" disabled={busy || q.trim().length < 3}><Icon name="search" size={17} />{busy ? t('Searching...') : t('Ask')}</button>
            </div>
            <div className="chips">{EXAMPLES.map((x) => <button type="button" key={x} className="chip" onClick={() => ask(t(x))}>{t(x)}</button>)}</div>
          </form>
          <Alert kind="error" onClose={() => setErr('')}>{err}</Alert>
        </Card>

        {busy && <Card title={t('Finding the right passages...')}><Skeleton lines={5} /></Card>}

        {res && (
          <Card title={asked} sub={res.mode === 'ai'
            ? t('Answered by Claude from {n} passages in your materials', { n: res.sources.length })
            : res.mode === 'passages' ? t('No AI key on this server, so here are the passages that best match your question.') : null}>
            {res.mode === 'empty' && <EmptyState art="notebook" title={t('Nothing in your materials matches this')}>{t('Try other words, or add a term plan or save material to your library first.')}</EmptyState>}
            {res.answer && <div className="ask-answer"><Markdown text={res.answer} /></div>}
            {res.sources.length > 0 && (
              <div className="ask-sources">
                <h4>{t('Sources')}</h4>
                {res.sources.map((s) => (
                  <Link key={s.n} to={s.link} className="ask-src">
                    <span className="ask-n">{s.n}</span>
                    <span>
                      <b>{s.title}{s.week ? ` · ${t('Week')} ${s.week}` : ''}</b>
                      <span className="muted small">{s.text.replace(/\\[a-zA-Z]+|[#*_>`$\\{}]/g, '').replace(/\s+/g, ' ').slice(0, 220)}...</span>
                    </span>
                    <span className="faint small" title={t('How closely this passage matches the question')}>{Math.round(s.score * 100)}%</span>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>
    </>
  );
}
