import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useApi } from '../useApi';
import { usePrefs } from '../prefs/prefs';
import Icon from './Icon';

const TONE = { act: { c: 'var(--c-red)', label: 'Needs action' }, tip: { c: 'var(--c-blue)', label: 'Idea' }, good: { c: 'var(--c-green)', label: 'Going well' } };

// Suggestions worked out from the live data, with optional AI advice that ranks and explains them.
export default function Suggestions({ query = '', show = 4, title = 'Suggestions', areas }) {
  const { t, lang } = usePrefs();
  const { data, error } = useApi(`/suggestions${query}`);
  const [all, setAll] = useState(false);
  const [ai, setAi] = useState(null);
  const [busy, setBusy] = useState(false);
  const items = (data?.suggestions || []).filter((s) => !areas || areas.includes(s.area));
  if (error || !data || (areas && !items.length)) return null;
  const shown = all ? items : items.slice(0, show);
  const ask = async () => {
    setBusy(true);
    try { setAi(await api(`/suggestions/advice${query}`, { method: 'POST', body: { lang } })); } catch (e) { setAi({ advice: e.message, model: 'error' }); }
    setBusy(false);
  };
  return (
    <section className="card sugg" aria-label={t(title)}>
      <div className="sugg-head">
        <div><h2><Icon name="spark" size={19} /> {t(title)}</h2><p className="muted small">{items.length ? t('Worked out from your data today.') : t('Nothing needs attention right now.')}</p></div>
        {items.length > 0 && <button className="btn small" onClick={ask} disabled={busy}>{busy ? <><span className="spin" />{t('Thinking…')}</> : <><Icon name="spark" size={15} />{ai ? t('Ask again') : t('Ask AI for advice')}</>}</button>}
      </div>
      {ai && (
        <div className="sugg-ai" role="status">
          <b><Icon name="spark" size={15} /> {t('AI advice')}</b>
          <div className="pre">{ai.advice}</div>
          <small className="muted">{ai.model === 'rules' ? t('Written from the suggestions below (AI is offline).') : t('Based only on the numbers below. Check before acting.')}</small>
        </div>
      )}
      <div className="sugg-list">
        {shown.map((s) => (
          <div className="sugg-item" key={s.key} style={{ '--c': TONE[s.tone].c }}>
            <span className="ic"><Icon name={s.icon || 'spark'} size={17} /></span>
            <div className="tx"><small>{t(s.area)} · {t(TONE[s.tone].label)}</small><b>{s.title}</b><p>{s.detail}</p></div>
            {s.action && <Link className="btn small ghost" to={s.action.to} state={s.action.state}>{t(s.action.label)}<Icon name="arrow" size={14} /></Link>}
          </div>
        ))}
      </div>
      {items.length > show && <button className="mini-link" onClick={() => setAll(!all)}>{all ? t('Show fewer') : t('Show all {n}', { n: items.length })}</button>}
    </section>
  );
}
