import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, download } from '../api';
import { useAuth } from '../auth';
import { usePrefs } from '../prefs/prefs';
import { Markdown, Seg, TeX, inlineTeX } from './ui';
import Icon from './Icon';
import { label } from '../format';

const STUDENT = new Set(['worksheet', 'classwork', 'homework', 'quiz', 'mock_exam', 'midterm_exam', 'final_exam']);
const PAIR_IMG = '/pair-work.png';

// Download buttons shared by the library page and Make material.
export function Downloads({ item, small }) {
  const { t } = usePrefs();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  if (!item) return null;
  const kind = t(label(item.contentType));
  const get = (format, extra = '') => { setOpen(false); download(`/content/${item._id}/export?format=${format}${extra}`, `${kind} - ${item.topic}.${format}`); };
  const deck = item.contentType === 'presentation';
  return (
    <div className="dl" ref={ref}>
      <button className={`btn ${small ? 'small' : ''} primary`} onClick={() => setOpen(!open)} aria-expanded={open}><Icon name="down" size={16} />{t('Download')}</button>
      {open && (
        <div className="dl-menu" role="menu">
          {deck && <button role="menuitem" onClick={() => get('pptx')}><b>PowerPoint</b><small>{t('Slides with clicks, covers and timers')}</small></button>}
          <button role="menuitem" onClick={() => get('pdf')}><b>PDF</b><small>{deck ? t('One slide per page, all answers showing') : STUDENT.has(item.contentType) ? t('Teacher copy with the answer key') : t('Ready to print')}</small></button>
          {STUDENT.has(item.contentType) && <button role="menuitem" onClick={() => get('pdf', '&answers=false')}><b>{t('PDF, student copy')}</b><small>{t('Without the answer key')}</small></button>}
          <button role="menuitem" onClick={() => get('docx')}><b>Word</b><small>{item.docTemplate ? t('Built in your Word template') : t('Edit in Word, equations included')}</small></button>
          {STUDENT.has(item.contentType) && <button role="menuitem" onClick={() => get('docx', '&answers=false')}><b>{t('Word, student copy')}</b><small>{t('Without the answer key')}</small></button>}
        </div>
      )}
    </div>
  );
}

// Preview: the real PDF pages, the slides (presentations) or the plain text.
export default function Preview({ item, text }) {
  const { t } = usePrefs();
  const deck = item.contentType === 'presentation';
  const student = STUDENT.has(item.contentType);
  const [tab, setTab] = useState(deck ? 'slides' : 'pages');
  const [copy, setCopy] = useState('teacher');
  const [url, setUrl] = useState(null);
  const [err, setErr] = useState('');
  const version = `${item._id}-${item.updatedAt || ''}-${copy}`;
  useEffect(() => {
    if (tab !== 'pages') return undefined;
    let alive = true, made = null;
    setUrl(null); setErr('');
    api(`/content/${item._id}/export?format=pdf&inline=true${copy === 'student' ? '&answers=false' : ''}`, { raw: true })
      .then((r) => r.blob()).then((b) => { if (!alive) return; made = URL.createObjectURL(new Blob([b], { type: 'application/pdf' })); setUrl(made); })
      .catch((e) => alive && setErr(e.message));
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [tab, version]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="preview">
      <div className="row wrap preview-bar">
        <Seg value={tab} onChange={setTab} label={t('Preview')} options={[...(deck ? [['slides', t('Slides')]] : []), ['pages', deck ? t('PDF pages') : t('Pages')], ['text', t('Text')]]} />
        {tab === 'pages' && student && <Seg value={copy} onChange={setCopy} label={t('Copy')} options={[['teacher', t('Teacher copy')], ['student', t('Student copy')]]} />}
      </div>
      {tab === 'pages' && (
        <div className="pdf-frame">
          {url ? <iframe title={t('PDF preview')} src={`${url}#view=FitH&toolbar=1`} /> : err ? <p className="muted" style={{ padding: 20 }}>{err}</p> : <div className="pdf-wait"><span className="spin" />{t('Making the pages…')}</div>}
        </div>
      )}
      {tab === 'slides' && <SlideViewer item={item} />}
      {tab === 'text' && <div className="sheet"><Markdown text={text ?? item.contentText} /></div>}
    </div>
  );
}

// ---------- Slides in the browser ----------
// Same order as the PowerPoint. Space or the right arrow reveals the next step (cover first, then
// one step at a time); when everything is shown it moves to the next slide. Timers really count down.
function buildSlides(d) {
  const s = [];
  s.push({ kind: 'title', title: d.title, sub: d.course });
  if (d.outcomes.length) s.push({ kind: 'list', title: 'Learning outcomes', items: d.outcomes, numbered: true });
  if (d.starter && (d.starter.question.length || d.starter.answer)) s.push({ kind: 'problem', title: 'Starter activity', sub: 'Work with your partner', p: d.starter, pair: true, cover: true, minutes: d.starter.minutes || 3, all: true });
  if (d.keywords.length) s.push({ kind: 'keywords', title: 'Key words', items: d.keywords });
  if (d.reallife.length) s.push({ kind: 'list', title: 'Real-life examples', items: d.reallife });
  d.sections.forEach((sec, i) => {
    if (sec.explain.length) s.push({ kind: 'list', title: d.sections.length > 1 ? `Part ${i + 1}: ${sec.title}` : sec.title, items: sec.explain });
    sec.blocks.forEach((b) => s.push(b.kind === 'example'
      ? { kind: 'problem', title: `Example ${b.n}`, sub: sec.title, p: b }
      : { kind: 'problem', title: `Your turn ${b.n}`, sub: 'Work in pairs', p: b, pair: true, cover: true, minutes: b.minutes || 3 }));
    if (sec.summary.length) s.push({ kind: 'list', title: `Summary: ${sec.title}`, items: sec.summary, tick: true });
  });
  if (d.conclusion.length) s.push({ kind: 'list', title: 'Conclusion and summary', items: d.conclusion, tick: true });
  d.worksheet.forEach((q) => s.push({ kind: 'problem', title: `Worksheet: Question ${q.n}`, sub: 'Work on your own. Show your working step by step.', p: q, cover: true, minutes: q.minutes || 5, all: true }));
  s.push({ kind: 'end' });
  return s.map((x) => ({ ...x, steps: x.kind === 'problem' ? stepsOf(x.p) : [] }));
}
const stepsOf = (p) => {
  let k = 0;
  return [...p.steps.map((st) => (/^\s*(\$\$|\\\[)/.test(st) ? { text: st, display: true } : { label: `Step ${++k}:`, text: st.replace(/^step\s*\d+\s*[:.)-]\s*/i, '') })), ...(p.answer ? [{ label: 'Answer:', text: p.answer, answer: true }] : [])];
};
// Clicks a slide needs before everything is visible.
const clicksOf = (s) => (s.kind !== 'problem' ? (s.kind === 'keywords' ? s.items.length : 0) : (s.cover ? 1 : 0) + (s.all ? 0 : Math.max(0, s.steps.length - (s.cover ? 1 : 0))));

function SlideViewer({ item }) {
  const { t } = usePrefs();
  const { user } = useAuth();
  const [deck, setDeck] = useState(null);
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [full, setFull] = useState(false);
  const box = useRef(null);
  useEffect(() => { api(`/content/${item._id}/deck`).then((r) => setDeck(r.deck)).catch(() => setDeck(null)); }, [item._id, item.updatedAt]);
  const slides = useMemo(() => (deck ? buildSlides(deck) : []), [deck]);
  const cur = slides[i];
  const go = useCallback((n) => { setI(Math.max(0, Math.min(slides.length - 1, n))); setShown(0); }, [slides.length]);
  const next = useCallback(() => { if (cur && !showAll && shown < clicksOf(cur)) setShown(shown + 1); else go(i + 1); }, [cur, shown, showAll, i, go]);
  const prev = useCallback(() => { if (shown > 0 && !showAll) setShown(shown - 1); else go(i - 1); }, [shown, showAll, i, go]);
  useEffect(() => {
    const k = (e) => {
      if (!box.current || (!full && !box.current.matches(':hover') && document.activeElement !== box.current)) return;
      if ([' ', 'ArrowRight', 'PageDown', 'Enter'].includes(e.key)) { e.preventDefault(); next(); }
      else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); prev(); }
      else if (e.key === 'Escape' && full) setFull(false);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [next, prev, full]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (full && !document.fullscreenElement) el.requestFullscreen?.().catch(() => {});
    if (!full && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }, [full]);
  useEffect(() => { const f = () => { if (!document.fullscreenElement) setFull(false); }; document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  if (!deck) return <div className="pdf-wait"><span className="spin" />{t('Loading…')}</div>;
  return (
    <div className="slides">
      <div className={`stage ${full ? 'full' : ''}`} ref={box} tabIndex={0} onClick={(e) => { if (!e.target.closest('button')) next(); }}>
        <Slide s={cur} n={i + 1} shown={showAll ? 99 : shown} who={{ teacherName: user?.name }} />
        {full && <button className="stage-close icon-btn" onClick={() => setFull(false)} aria-label={t('Close')}><Icon name="x" /></button>}
      </div>
      <div className="row wrap slide-bar">
        <button className="icon-btn bordered" onClick={prev} aria-label={t('Previous')}><Icon name="back" size={17} /></button>
        <span className="small"><b>{i + 1}</b> / {slides.length}</span>
        <button className="icon-btn bordered" onClick={next} aria-label={t('Next')}><Icon name="arrow" size={17} /></button>
        <span className="small muted hide-sm">{t('Click the slide or press space to show the next step')}</span>
        <span className="spacer" />
        <label className="check small"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />{t('Show all answers')}</label>
        <button className="btn small" onClick={() => setFull(true)}><Icon name="eye" size={15} />{t('Present')}</button>
      </div>
      <div className="sthumbs">
        {slides.map((s, k) => <button key={k} className={`sthumb ${k === i ? 'on' : ''}`} onClick={() => go(k)} aria-label={`${k + 1}`}><span>{k + 1}</span><small>{s.title || (s.kind === 'end' ? t('Thank you') : '')}</small></button>)}
      </div>
    </div>
  );
}

const Rich = ({ text }) => <>{inlineTeX(String(text || ''))}</>;

function Timer({ minutes }) {
  const [left, setLeft] = useState(minutes * 60);
  const [run, setRun] = useState(false);
  useEffect(() => { setLeft(minutes * 60); setRun(false); }, [minutes]);
  useEffect(() => { if (!run || left <= 0) return undefined; const id = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(id); }, [run, left]);
  const m = Math.floor(left / 60), s = String(left % 60).padStart(2, '0');
  return <button className={`s-timer ${left <= 60 ? 'red' : ''}`} onClick={(e) => { e.stopPropagation(); setRun(!run); }}>{left <= 0 ? "Time's up" : `${m}:${s}`}<small>{run ? 'pause' : left === minutes * 60 ? 'start' : 'resume'}</small></button>;
}

function Slide({ s, n, shown, who }) {
  if (!s) return null;
  if (s.kind === 'title') return (
    <div className="slide s-title"><i className="g1" /><i className="g2" /><i className="g3" /><i className="g4" />
      <div className="s-tbar" /><h1><Rich text={s.title} /></h1>{s.sub && <p>{s.sub}</p>}<div className="s-who"><b>{who.teacherName || ''}</b></div><span className="s-n">{n}</span></div>
  );
  if (s.kind === 'end') return <div className="slide s-end"><i className="c1" /><i className="c2" /><h1>Thank you</h1><p>Any questions?</p><span className="s-n">{n}</span></div>;
  return (
    <div className="slide"><i className="c1" /><i className="c2" />
      <h2>{s.title}</h2>{s.sub && <p className="s-sub">{s.sub}</p>}
      {s.kind === 'list' && (s.numbered
        ? <div className="s-out">{s.items.map((o, k) => <div key={k}><b>{k + 1}</b><span><Rich text={o} /></span></div>)}</div>
        : <ul className={`s-list ${s.tick ? 'tick' : ''}`}>{s.items.map((x, k) => <li key={k}><Rich text={x} /></li>)}</ul>)}
      {s.kind === 'keywords' && <div className="s-keys">{s.items.map((k, j) => <div key={j} className={j < shown ? '' : 'hidden'}><b>{k.term}</b><span><Rich text={k.meaning} /></span></div>)}</div>}
      {s.kind === 'problem' && (
        <div className={`s-prob ${s.pair ? 'pair' : ''}`}>
          <div className="s-main">
            <div className="s-q">{(s.p.question.length ? s.p.question : ['']).map((q, k) => <p key={k}><Rich text={q} /></p>)}</div>
            <div className="s-steps">
              {s.steps.map((st, k) => {
                const visible = s.cover ? (shown >= 1 && (s.all || k < shown)) : k < shown;
                return <div key={k} className={`s-step ${st.answer ? 'ans' : ''} ${st.display ? 'disp' : ''} ${visible ? '' : 'hidden'}`}>{st.label && <b>{st.label} </b>}{st.display ? <TeX src={st.text.replace(/^\s*(\$\$|\\\[)|(\$\$|\\\])\s*$/g, '')} display /> : <Rich text={st.text} />}</div>;
              })}
              {s.cover && shown < 1 && <div className="s-cover">Press space to show the answer</div>}
            </div>
          </div>
          {(s.pair || s.minutes) && <div className="s-side">{s.pair && <img src={PAIR_IMG} alt="" />}{s.minutes && <Timer minutes={s.minutes} />}</div>}
        </div>
      )}
      <span className="s-n">{n}</span>
    </div>
  );
}
