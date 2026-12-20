import { useEffect, useRef, useState } from 'react';
import { label } from '../format';
import { useT } from '../prefs/prefs';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import Icon from './Icon';
import { Illustration } from './Illustrations';

// Page title row: optional back link, title, one explanatory sentence and actions.
export const PageHeader = ({ title, sub, actions, back, children }) => (
  <header className="ph">
    <div style={{ minWidth: 0 }}>
      {back}
      <h1>{title}</h1>
      {sub && <p className="ph-sub">{sub}</p>}
    </div>
    {actions && <div className="ph-actions">{actions}</div>}
    {children}
  </header>
);
export const PageBody = ({ children }) => <>{children}</>;

export const Card = ({ title, sub, action, children, className = '', bodyClass = 'card-body' }) => (
  <section className={`card ${className}`}>
    {(title || action) && (
      <header className="card-head">
        <div><h2>{title}</h2>{sub && <div className="sub">{sub}</div>}</div>
        {action}
      </header>
    )}
    <div className={bodyClass}>{children}</div>
  </section>
);

export const Figures = ({ children }) => <div className="figs">{children}</div>;
export const Figure = ({ label: l, value, unit, note, tone }) => (
  <div className="fig">
    <div className="k">{l}</div>
    <div className="v">{value}{unit && <small>{unit}</small>}</div>
    {note && <div className={`d ${tone || ''}`}>{note}</div>}
  </div>
);

// Every status is a word plus an icon, never colour alone.
const TONES = { approved: 'green', present: 'green', resolved: 'green', pending: 'amber', late: 'amber', in_progress: 'amber', open: 'red', rejected: 'red', absent: 'red', on_leave: 'blue' };
const ICONS = { green: 'check', amber: 'clock', red: 'alert', blue: 'calendar' };
export function Badge({ value, tone, children, icon }) {
  const t = useT();
  const tn = tone || TONES[value] || 'grey';
  const ic = icon === false ? null : icon || ICONS[tn];
  return <span className={`badge ${tn} ${ic ? '' : 'plain'}`}>{ic && <Icon name={ic} size={14} stroke={2.2} />}{children || t(label(String(value)))}</span>;
}
export const Tag = ({ children }) => <span className="tag">{children}</span>;
export const Dot = ({ color }) => <span className="dot" style={{ '--c': color }} />;
export const CourseChip = ({ name, color }) => (name ? <span className="course-chip" style={{ '--c': color }}><span className="dot" />{name}</span> : null);

export function Alert({ kind = 'info', children, onClose }) {
  const t = useT();
  if (!children) return null;
  return (
  <div className={`alert ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
    <span>{typeof children === 'string' ? t(children) : children}</span>{onClose && <button className="icon-btn" onClick={onClose} aria-label="Dismiss"><Icon name="x" size={16} /></button>}
  </div>
);
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header className="card-head"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button></header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

// Friendly empty state: a small drawing, one sentence and optionally one action.
export const EmptyState = ({ art = 'notebook', title, children, action }) => (
  <div className="empty-state"><Illustration name={art} />{title && <h3>{title}</h3>}{children && <p>{children}</p>}{action}</div>
);
export const Empty = ({ children }) => <p className="empty">{children}</p>;

export const Field = ({ label: l, children, hint }) => (
  <label className="field"><span>{l}</span>{children}{hint && <small>{hint}</small>}</label>
);

// First-page preview of a piece of material, drawn from its title and course colour.
export const Thumb = ({ title, color, big }) => (
  <div className={`thumb ${big ? 'big' : ''}`} style={{ '--c': color }} aria-hidden="true">
    <div className="tt">{title}</div>
    {[0, 1, 2, 3, 4, 5].map((k) => <i key={k} style={{ top: (big ? 62 : 44) + k * (big ? 12 : 8), width: (big ? 92 : 56) - ((k * 13) % 26) }} />)}
  </div>
);

export const Skeleton = ({ lines = 6 }) => (
  <div aria-hidden="true">{Array.from({ length: lines }, (_, i) => <div key={i} className="skel" style={{ width: `${[78, 64, 82, 40, 70, 55, 74, 48][i % 8]}%` }} />)}</div>
);

// Maths written as LaTeX ($...$, $$...$$, \(...\), \[...\]) is typeset with KaTeX so fractions,
// powers and integrals look like a printed textbook. Bad LaTeX is shown in red instead of breaking the page.
const MATH = /(\$\$[^$]+?\$\$|\\\[[^\n]+?\\\]|\\\([^\n]+?\\\)|\$(?!\s)[^$\n]+?(?<!\s)\$(?!\d))/g;
export function TeX({ src, display }) {
  const html = katex.renderToString(src, { displayMode: display, throwOnError: false, strict: 'ignore', output: 'html' });
  return <span dir="ltr" className={display ? 'math-block' : 'math'} dangerouslySetInnerHTML={{ __html: html }} />;
}
const stripMath = (m) => (m.startsWith('$$') ? [m.slice(2, -2), true] : m.startsWith('\\[') ? [m.slice(2, -2), true] : m.startsWith('\\(') ? [m.slice(2, -2), false] : [m.slice(1, -1), false]);
const bold = (s, k) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') && p.length > 4 ? <strong key={`${k}-${i}`}>{inline(p.slice(2, -2), `${k}-${i}`)}</strong> : p));
function inline(s, k = 'x') {
  return s.split(MATH).map((p, i) => {
    if (i % 2 === 1) { const [src, display] = stripMath(p); return <TeX key={`${k}m${i}`} src={src} display={display} />; }
    return bold(p, `${k}t${i}`);
  });
}

// Inline text with $maths$ and **bold**, for the slide viewer.
export const inlineTeX = (s) => inline(s, 'pv');

// Small Markdown renderer for generated content (headings, bullets, numbered lists, bold, paragraphs, maths).
export function Markdown({ text, cursor }) {
  const out = [];
  let list = null;
  let block = null; // lines of a $$ ... $$ display equation spread over several lines
  const flush = () => { if (list) { const li = list.items.map((c, j) => <li key={j}>{c}</li>); out.push(list.ordered ? <ol key={out.length} start={list.start}>{li}</ol> : <ul key={out.length}>{li}</ul>); list = null; } };
  // A display equation directly under a list item belongs to that item, so numbering carries on.
  const display = (src, k) => { const m = <TeX key={k} src={src} display />; if (list) list.items[list.items.length - 1].push(m); else out.push(m); };
  (text || '').split('\n').forEach((line, i) => {
    const tr = line.trim();
    if (!tr && !block) return; // blank lines never break a numbered list
    if (block) {
      if (tr.endsWith('$$') || tr.endsWith('\\]')) { block.push(tr.slice(0, -2)); display(block.join(' '), i); block = null; }
      else block.push(tr);
      return;
    }
    if ((tr === '$$' || tr === '\\[') || ((tr.startsWith('$$') || tr.startsWith('\\[')) && !/(\$\$|\\\])$/.test(tr.slice(2)))) {
      block = [tr.slice(2)]; return;
    }
    const one = /^(?:\$\$(.+)\$\$|\\\[(.+)\\\])$/.exec(tr);
    if (one) { display(one[1] ?? one[2], i); return; }
    if (list && /^\[\d+\]$/.test(tr)) { list.items[list.items.length - 1].push(<span key={i}> {tr}</span>); return; }
    const bullet = /^\s*[-*] (.*)/.exec(line);
    const num = /^\s*(\d+)[.)] (.*)/.exec(line);
    if (bullet || num) {
      const ordered = Boolean(num);
      if (!list || list.ordered !== ordered) { flush(); list = { ordered, items: [], start: num ? Number(num[1]) : undefined }; }
      list.items.push([inline(bullet ? bullet[1] : num[2], i)]);
      return;
    }
    flush();
    if (line.startsWith('### ')) out.push(<h4 key={i}>{inline(line.slice(4), i)}</h4>);
    else if (line.startsWith('## ')) out.push(<h3 key={i}>{inline(line.slice(3), i)}</h3>);
    else if (line.startsWith('# ')) out.push(<h2 key={i}>{inline(line.slice(2), i)}</h2>);
    else if (tr) out.push(<p key={i}>{inline(line.replace(/^_|_$/g, ''), i)}</p>);
  });
  flush();
  if (block) out.push(<p key="open" className="muted">{'$$ ' + block.join(' ')}</p>); // still streaming
  if (cursor) out.push(<span key="cur" className="cur" />);
  return <div className="markdown" dir="auto">{out}</div>;
}

const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

// Drag-and-drop upload area; shows a file card once a file is chosen.
export function FileDrop({ accept, file, onChange, what, note, tag = 'PDF', capture }) {
  const t = useT();
  const [over, setOver] = useState(false);
  const input = useRef(null);
  const pick = (f) => onChange(f || null);
  if (file) {
    return (
      <div className="file-card">
        <span className="file-ic">{tag}</span>
        <span className="file-n"><span dir="ltr">{file.name}</span><small>{fmtSize(file.size)}</small></span>
        <button type="button" className="btn ghost small" onClick={() => { pick(null); if (input.current) input.current.value = ''; }}>{t('Remove')}</button>
      </div>
    );
  }
  return (
    <label className={`drop ${over ? 'over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]); }}>
      <input ref={input} type="file" accept={accept} capture={capture} onChange={(e) => pick(e.target.files[0])} />
      <Icon name="up" size={18} />
      <span className="drop-t">{t('Drop {what} here or', { what: what || t('a PDF') })} <u>{t('browse')}</u></span>
      {note && <small>{note}</small>}
    </label>
  );
}

// Coloured pill that opens a small menu, used for problem report status.
export function StatusSelect({ value, options, onChange }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  const tn = TONES[value] || 'grey';
  return (
    <span className="ssel" ref={ref}>
      <button type="button" className={`badge ssel-btn ${tn}`} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={ICONS[tn] || 'clock'} size={14} stroke={2.2} />{t(label(value))}<Icon name="down" size={12} stroke={2.6} />
      </button>
      {open && (
        <ul className="ssel-menu" role="listbox">
          {options.map((o) => (
            <li key={o} role="option" tabIndex={0} aria-selected={o === value} className={o === value ? 'cur' : ''}
              onClick={() => { setOpen(false); if (o !== value) onChange(o); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(false); if (o !== value) onChange(o); } }}>
              <span className={`ssel-dot ${TONES[o] || 'grey'}`} />{t(label(o))}{o === value && <span className="ssel-chk"><Icon name="check" size={14} /></span>}
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}

export const Seg = ({ value, options, onChange, label: aria }) => (
  <div className="seg" role="tablist" aria-label={aria}>
    {options.map(([k, text, n]) => (
      <button key={k} type="button" role="tab" aria-selected={value === k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>
        {text}{n != null && <span className="seg-n">{n}</span>}
      </button>
    ))}
  </div>
);

// Optional free-text instructions for the AI, with quick suggestions the teacher can tap to add.
const SUGGEST = {
  presentation: ['Use real-life examples from Bahrain', 'Show each example in a table', 'Make 6 worksheet questions', 'Only 2 learning outcomes', 'Use small, simple numbers'],
  default: ['Use real-life examples from Bahrain', 'Include a table', 'Make it easier for weaker students', 'Add one challenge question at the end', 'Show the marks for every question'],
};
export function ExtraInstructions({ value, onChange, type, rows = 4 }) {
  const t = useT();
  const add = (s) => { const v = value.trim(); if (v.includes(s)) return; onChange(v ? `${v}${/[.!?]$/.test(v) ? '' : '.'} ${s}.` : `${s}.`); };
  return (
    <div className="extra">
      <textarea rows={rows} maxLength={2000} value={value} onChange={(e) => onChange(e.target.value)}
        placeholder={t(type === 'presentation' ? 'for example: Use examples from a Bahrain supermarket. Make 6 worksheet questions. Give the starter 2 minutes.' : 'for example: 40-minute lesson with a real-life Bahrain example. Make it easier for weaker students.')} />
      <div className="extra-foot">
        <div className="chips">{(SUGGEST[type] || SUGGEST.default).map((s) => <button type="button" key={s} className="chip small" onClick={() => add(t(s))}><Icon name="plus" size={13} />{t(s)}</button>)}</div>
        <span className="small muted" dir="ltr">{value.length}/2000</span>
      </div>
    </div>
  );
}
