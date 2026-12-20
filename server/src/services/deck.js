// Builds a classroom-ready PowerPoint from the "Presentation" content type.
// Style: white slides, light blue corner triangles, geometric title slide, large black titles,
// worked examples revealed one step per click, answers under a blue "Press space to show the answer"
// cover, a purple countdown timer that turns red in the last minute, a pair-work picture on every
// Your Turn slide, real PowerPoint equations (stacked fractions) and a number on every slide.
//
// pptxgenjs writes the slides; the click animations and equations are then added to the slide XML,
// because pptxgenjs has no support for either.
const path = require('path');
const PptxGenJS = require('pptxgenjs');
const JSZip = require('jszip');
const { mathToText } = require('../utils/mathText');
const { inlineMath, displayMath } = require('../utils/omml');

const PAIR_IMG = path.join(__dirname, '..', '..', 'assets', 'pair-work.png');
const W = 13.333, H = 7.5, MX = 0.75;
const FONT = 'Inter';
const C = {
  ink: '111111', body: '222222', mute: '5B6475', step: '1F3A93', answer: '1E7B34', red: 'C62828',
  tri1: 'D6EAF8', tri2: '9CCAEE', tri3: '5DA9E0', cover: '2F6FD6', box: 'F3F8FD', boxLine: 'B9D8F2',
  purple: '7B4FC9', timerRed: 'D93025', card: 'EAF4FC',
};
const SZ = { title: 36, body: 28, step: 26, small: 20 };

// ---------- 1. Read the AI's structured Markdown ----------
const clean = (s) => s.replace(/^\s*[-*]\s+/, '').trim();
const minutesOf = (s, d) => { const m = /\((\d+)\s*min/i.exec(s || ''); return m ? Number(m[1]) : d; };

function parseDeck(text) {
  const deck = { title: '', course: '', outcomes: [], starter: null, keywords: [], reallife: [], sections: [], conclusion: [], worksheet: [] };
  let h2 = '', block = null, section = null, sub = '';
  const newProblem = (kind, heading, n, def) => ({ kind, n, minutes: minutesOf(heading, def), question: [], steps: [], answer: '' });
  const feed = (p, line) => {
    const q = /^question\s*:\s*(.*)$/i.exec(line);
    const s = /^step\s*(\d+)\s*[:.)-]\s*(.*)$/i.exec(line);
    const a = /^(?:final\s+)?answer\s*:\s*(.*)$/i.exec(line);
    if (q) p.question.push(q[1]);
    else if (s) p.steps.push(s[2]);
    else if (a) p.answer = a[1];
    else if (p.steps.length) p.steps.push(line); // extra working line, e.g. a display equation
    else p.question.push(line);
  };
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('# ')) { deck.title = line.slice(2).replace(/^presentation\s*:\s*/i, '').trim(); continue; }
    if (line.startsWith('## ')) {
      h2 = line.slice(3).trim(); sub = ''; block = null;
      const low = h2.toLowerCase();
      if (/^section\s*\d*/i.test(h2) || (!/learning|starter|key word|real.life|conclusion|worksheet|summary/.test(low))) {
        section = { title: h2.replace(/^section\s*\d+\s*[:.-]\s*/i, '').trim(), explain: [], blocks: [], summary: [] };
        deck.sections.push(section);
        h2 = 'section';
      } else if (/starter/.test(low)) { deck.starter = newProblem('starter', h2, 0, 3); block = deck.starter; h2 = 'starter'; }
      else h2 = low;
      continue;
    }
    if (line.startsWith('### ')) {
      sub = line.slice(4).trim(); const low = sub.toLowerCase();
      const num = Number((/(\d+)/.exec(sub) || [])[1]) || undefined;
      if (h2 === 'worksheet' || /^question/.test(low)) { block = newProblem('worksheet', sub, num || deck.worksheet.length + 1, 5); deck.worksheet.push(block); }
      else if (section && /example/.test(low)) { block = newProblem('example', sub, num || 1, 0); section.blocks.push(block); }
      else if (section && /your\s*turn|pairs?|try/.test(low)) { block = newProblem('yourturn', sub, num || 1, 3); section.blocks.push(block); }
      else block = null;
      continue;
    }
    const low = h2;
    if (/^course\s*:/i.test(line) && !deck.course) { deck.course = line.replace(/^course\s*:\s*/i, ''); continue; }
    if (block) { feed(block, clean(line)); continue; }
    if (/learning/.test(low)) deck.outcomes.push(clean(line));
    else if (/key word/.test(low)) {
      const m = /^\s*[-*]?\s*\**([^*:]+?)\**\s*:\s*(.+)$/.exec(line);
      if (m) deck.keywords.push({ term: m[1].trim(), meaning: m[2].trim() });
    } else if (/real.life/.test(low)) deck.reallife.push(clean(line));
    else if (/conclusion/.test(low)) deck.conclusion.push(clean(line));
    else if (low === 'section' && section) {
      if (/summary/i.test(sub)) section.summary.push(clean(line)); else section.explain.push(clean(line));
    }
  }
  deck.outcomes = deck.outcomes.slice(0, 3);
  return deck;
}

// ---------- 2. Text helpers ----------
// Splits a line into runs: plain text, **bold** text and $maths$. Maths becomes a placeholder token
// that is swapped for a real PowerPoint equation after the file is written.
const MATH = /(\$\$[^$]+?\$\$|\\\[.+?\\\]|\\\(.+?\\\)|\$(?!\s)[^$\n]+?(?<!\s)\$(?!\d))/g;
const stripMath = (m) => (m.startsWith('$$') || m.startsWith('\\[') || m.startsWith('\\(') ? m.slice(2, -2) : m.slice(1, -1));
const plainLen = (s) => mathToText(s.replace(/\*\*/g, '')).length;
const hasTall = (s) => /\\(frac|dfrac|int|sum|sqrt)|\^\{[^}]{3,}/.test(s);

function estLines(s, w, fs) { const cpl = Math.max(12, Math.floor(w / ((fs / 72) * 0.53))); return Math.max(1, Math.ceil(plainLen(s) / cpl)); }
function estH(lines, w, fs, gap = 0.12) {
  return lines.reduce((h, s) => h + estLines(s, w, fs) * (fs / 72) * (hasTall(s) ? 1.55 : 1.3) + gap, 0.04);
}

class SlideMaker {
  constructor(pptx) { this.pptx = pptx; this.maths = []; this.anims = []; this.n = 0; }
  start(opts = {}) {
    const s = this.pptx.addSlide();
    s.background = { color: 'FFFFFF' };
    this.slide = s; this.n += 1; this.seq = 0;
    this.maths[this.n] = {}; this.anims[this.n] = [];
    if (!opts.plain) this.corners();
    if (!opts.noNumber) s.addText(String(this.n), { x: W - 0.72, y: H - 0.5, w: 0.55, h: 0.36, fontFace: FONT, fontSize: 14, bold: true, color: '1C2B4A', align: 'right', objectName: `num${this.n}` });
    return s;
  }
  name(p) { this.seq += 1; return `${p}${this.n}_${this.seq}`; }
  corners() {
    const s = this.slide, P = this.pptx.ShapeType;
    s.addShape(P.rtTriangle, { x: 0, y: 0, w: 1.55, h: 1.55, flipV: true, fill: { color: C.tri1 }, line: { color: C.tri1, width: 0 } });
    s.addShape(P.rtTriangle, { x: 0, y: 0, w: 0.8, h: 0.8, flipV: true, fill: { color: C.tri2 }, line: { color: C.tri2, width: 0 } });
    s.addShape(P.rtTriangle, { x: W - 1.55, y: H - 1.55, w: 1.55, h: 1.55, flipH: true, fill: { color: C.tri1 }, line: { color: C.tri1, width: 0 } });
    s.addShape(P.rtTriangle, { x: W - 0.8, y: H - 0.8, w: 0.8, h: 0.8, flipH: true, fill: { color: C.tri2 }, line: { color: C.tri2, width: 0 } });
  }
  title(text, sub) {
    this.slide.addText(text, { x: MX + 0.35, y: 0.32, w: W - 2 * MX - 0.7, h: 0.85, fontFace: FONT, fontSize: SZ.title, bold: true, color: C.ink, valign: 'middle', fit: 'shrink' });
    if (sub) this.slide.addText(sub, { x: MX + 0.37, y: 1.08, w: W - 2 * MX - 0.7, h: 0.4, fontFace: FONT, fontSize: 16, color: C.mute });
  }
  // paragraphs: [{ text, color, bold, size, bullet, align }] -> one text box. Returns its name.
  text(paras, box, { name, valign = 'top', fill, line, inset = 0.08, shrink = false } = {}) {
    const nm = name || this.name('t');
    let hasMath = false;
    const runs = [];
    paras.forEach((p, pi) => {
      const base = { fontFace: FONT, fontSize: p.size || SZ.body, color: p.color || C.body, bold: Boolean(p.bold), align: p.align || 'left', paraSpaceAfter: p.after ?? 8 };
      if (p.bullet) base.bullet = p.bullet === true ? { indent: 22 } : p.bullet;
      const parts = String(p.text).split(MATH).filter((x) => x !== '');
      if (!parts.length) parts.push(' ');
      parts.forEach((part, k) => {
        const last = k === parts.length - 1 && pi < paras.length - 1;
        if (/^(\$|\\\(|\\\[)/.test(part) && MATH.test(part)) {
          MATH.lastIndex = 0;
          hasMath = true;
          const key = `M${nm}`;
          const list = this.maths[this.n][key] || (this.maths[this.n][key] = []);
          const display = part.startsWith('$$') || part.startsWith('\\[');
          list.push({ tex: stripMath(part), display: display && parts.length === 1, size: (p.size || SZ.body) * 100, color: p.color || C.body, bold: Boolean(p.bold) });
          runs.push({ text: `⟦${list.length - 1}⟧`, options: { ...base, ...(display && parts.length === 1 ? { align: 'center' } : {}), breakLine: last } });
        } else {
          MATH.lastIndex = 0;
          part.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).forEach((t, j, arr) => {
            const b = t.startsWith('**') && t.length > 4;
            runs.push({ text: b ? t.slice(2, -2) : t, options: { ...base, bold: base.bold || b, breakLine: last && j === arr.length - 1 } });
          });
        }
      });
    });
    this.slide.addText(runs, { ...box, valign, margin: inset * 72, objectName: hasMath ? `M${nm}` : nm, fill: fill ? { color: fill } : undefined, line: line ? { color: line, width: 1.25 } : undefined, fit: shrink ? 'shrink' : undefined, rectRadius: fill ? 0.12 : undefined, shape: fill ? this.pptx.ShapeType.roundRect : undefined });
    return hasMath ? `M${nm}` : nm;
  }
  shape(kind, box, opts) { const nm = opts.objectName || this.name('s'); this.slide.addShape(kind, { ...box, ...opts, objectName: nm }); return nm; }
  click(effects) { this.anims[this.n].push(effects); }
  // Countdown: the purple box starts on the first click and changes every 30 seconds
  // (every minute for long tasks), turning red for the last minute.
  timer(minutes, box) {
    const total = minutes * 60, stepS = total > 300 ? 60 : 30;
    const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const effects = [];
    for (let left = total; left >= 0; left -= stepS) {
      const red = left <= 60;
      const nm = this.name('tm');
      this.slide.addText(left === 0 ? "Time's up" : fmt(left), { ...box, objectName: nm, shape: this.pptx.ShapeType.roundRect, rectRadius: 0.14, fill: { color: red ? C.timerRed : C.purple }, color: 'FFFFFF', fontFace: FONT, fontSize: left === 0 ? 22 : 30, bold: true, align: 'center', valign: 'middle' });
      if (left !== total) effects.push({ name: nm, kind: 'in', delay: (total - left) * 1000 });
    }
    this.slide.addText(`${minutes} minute${minutes === 1 ? '' : 's'}`, { x: box.x, y: box.y + box.h + 0.04, w: box.w, h: 0.32, fontFace: FONT, fontSize: 13, color: C.mute, align: 'center' });
    return effects;
  }
  cover(box, label = 'Press space to show the answer') {
    const nm = this.name('cv');
    this.slide.addText(label, { ...box, objectName: nm, shape: this.pptx.ShapeType.roundRect, rectRadius: 0.14, fill: { color: C.cover }, color: 'FFFFFF', fontFace: FONT, fontSize: 24, bold: true, align: 'center', valign: 'middle' });
    return nm;
  }
}

// ---------- 3. Slides ----------
function titleSlide(m, deck, who) {
  const s = m.start({ plain: true, noNumber: false });
  const P = m.pptx.ShapeType;
  // Geometric band of triangles on the right.
  const tris = [
    [8.4, 0, 4.93, 7.5, C.tri1, 'rtTriangle', { flipH: true }], [10.1, 0, 3.23, 3.9, C.tri2, 'rtTriangle', { flipH: true, flipV: true }],
    [9.6, 3.6, 3.73, 3.9, C.tri3, 'rtTriangle', { flipH: true }], [11.6, 0, 1.73, 1.9, '2F80C9', 'rtTriangle', { flipH: true, flipV: true }],
    [7.2, 5.6, 2.6, 1.9, C.tri2, 'triangle', {}], [0, 0, 1.4, 1.4, C.tri1, 'rtTriangle', { flipV: true }], [0, 0, 0.7, 0.7, C.tri2, 'rtTriangle', { flipV: true }],
  ];
  tris.forEach(([x, y, w, h, color, kind, f]) => s.addShape(P[kind], { x, y, w, h, ...f, fill: { color }, line: { color, width: 0 } }));
  s.addShape(P.rect, { x: MX + 0.2, y: 2.25, w: 0.12, h: 2.0, fill: { color: C.cover }, line: { color: C.cover, width: 0 } });
  m.text([{ text: deck.title || 'Lesson', size: 46, bold: true, color: C.ink, after: 0 }], { x: MX + 0.5, y: 2.05, w: 7.4, h: 1.6 }, { valign: 'middle', shrink: true });
  if (deck.course) s.addText(deck.course, { x: MX + 0.52, y: 3.65, w: 7.2, h: 0.55, fontFace: FONT, fontSize: 22, color: C.mute });
  s.addText([
    { text: who.name, options: { bold: true, fontSize: 24, color: C.ink, breakLine: true } },
    { text: who.role, options: { fontSize: 20, color: C.mute } },
  ], { x: MX + 0.5, y: 4.95, w: 7.4, h: 1.0, fontFace: FONT });
}

function outcomesSlide(m, deck) {
  if (!deck.outcomes.length) return;
  m.start(); m.title('Learning outcomes', 'By the end of this lesson you will');
  const h = 1.35, gap = 0.3, y0 = 1.85;
  deck.outcomes.forEach((o, i) => {
    const y = y0 + i * (h + gap);
    m.slide.addShape(m.pptx.ShapeType.roundRect, { x: MX + 0.35, y, w: W - 2 * MX - 0.7, h, rectRadius: 0.14, fill: { color: C.card }, line: { color: C.boxLine, width: 1 } });
    m.slide.addText(String(i + 1), { x: MX + 0.6, y: y + 0.27, w: 0.8, h: 0.8, shape: m.pptx.ShapeType.ellipse, fill: { color: C.cover }, color: 'FFFFFF', fontFace: FONT, fontSize: 28, bold: true, align: 'center', valign: 'middle' });
    m.text([{ text: o, size: 26, color: C.ink, after: 0 }], { x: MX + 1.65, y: y + 0.1, w: W - 2 * MX - 2.3, h: h - 0.2 }, { valign: 'middle', shrink: true });
  });
}

// Question box at the top of a problem slide; returns its bottom edge.
function questionBox(m, lines, y, w) {
  const qw = w - 0.4;
  const h = Math.min(2.6, Math.max(0.85, estH(lines, qw, SZ.body, 0.06)));
  m.slide.addShape(m.pptx.ShapeType.roundRect, { x: MX + 0.35, y, w, h, rectRadius: 0.12, fill: { color: C.box }, line: { color: C.boxLine, width: 1 } });
  m.slide.addShape(m.pptx.ShapeType.rect, { x: MX + 0.35, y: y + 0.12, w: 0.09, h: h - 0.24, fill: { color: C.cover }, line: { color: C.cover, width: 0 } });
  m.text(lines.map((t) => ({ text: t, size: SZ.body, color: C.ink, after: 4 })), { x: MX + 0.6, y: y + 0.05, w: qw, h: h - 0.1 }, { valign: 'middle', shrink: true });
  return y + h;
}

// Steps shown one per click (or all at once), each on its own line, then the final answer in green.
// Long solutions continue on the next slide. With `opts.cover`, a blue "Press space" cover sits on
// top of the working; pressing space removes it. The countdown timer always takes the first click.
function problemSlides(m, p, heading, opts = {}) {
  let k = 0;
  const lines = [
    ...p.steps.map((st) => (/^\s*(\$\$|\\\[)/.test(st) ? { text: st.trim(), color: C.step, display: true } : { text: `Step ${++k}: ${st.replace(/^step\s*\d+\s*[:.)-]\s*/i, '')}`, color: C.step })),
    ...(p.answer ? [{ text: `Answer: ${p.answer}`, color: C.answer, bold: true }] : []),
  ];
  const fullW = W - 2 * MX - 0.7;
  let first = true, i = 0;
  do {
    m.start();
    m.title(first ? heading : `${heading} (continued)`, first ? opts.sub : undefined);
    const side = first && opts.side, timed = first && opts.minutes;
    const w = side ? fullW - 3.0 : timed ? fullW - 2.6 : fullW;
    const timerEffects = timed ? m.timer(opts.minutes, side ? { x: W - MX - 2.55, y: 4.2, w: 2.2, h: 0.85 } : { x: W - MX - 2.55, y: 1.55, w: 2.2, h: 0.85 }) : [];
    if (side) m.slide.addImage({ path: PAIR_IMG, x: W - MX - 2.85, y: 1.3, w: 2.8, h: 2.5, objectName: m.name('img') });
    let top = first ? questionBox(m, p.question.length ? p.question : [' '], 1.6, w) + 0.25 : 1.45;
    const avail = H - 0.6 - top;
    const chunk = [];
    let used = 0;
    while (i < lines.length) {
      const h = estH([lines[i].text], w, SZ.step, 0.08);
      if (chunk.length && used + h > avail) break;
      chunk.push({ ...lines[i], h }); used += h; i += 1;
    }
    let yy = top;
    const names = chunk.map((l) => {
      const nm = m.text([{ text: l.text, size: SZ.step, color: l.color, bold: l.bold, after: 0, align: l.display ? 'center' : 'left' }], { x: MX + 0.45, y: yy, w, h: l.h });
      yy += l.h; return nm;
    });
    // Cover is added last so it sits above the working.
    const cv = opts.cover && first && chunk.length ? m.cover({ x: MX + 0.35, y: top - 0.05, w: w + 0.2, h: Math.max(1.1, used + 0.15) }) : null;

    if (timerEffects.length) m.click(timerEffects);
    if (opts.reveal === 'all') {
      if (cv) m.click([{ name: cv, kind: 'out' }]); // everything underneath is already in place
    } else if (names.length) {
      if (cv) m.click([{ name: cv, kind: 'out' }, { name: names[0], kind: 'in' }]); else m.click([{ name: names[0], kind: 'in' }]);
      names.slice(1).forEach((nm) => m.click([{ name: nm, kind: 'in' }]));
    }
    first = false;
  } while (i < lines.length);
}

function keywordsSlide(m, deck) {
  if (!deck.keywords.length) return;
  m.start(); m.title('Key words');
  const items = deck.keywords.slice(0, 6);
  const cols = items.length > 3 ? 2 : 1;
  const rows = Math.ceil(items.length / cols);
  const gw = (W - 2 * MX - 0.7 - (cols - 1) * 0.35) / cols, gh = Math.min(1.55, (H - 1.75 - 0.8 - (rows - 1) * 0.25) / rows);
  items.forEach((k, i) => {
    const x = MX + 0.35 + (i % cols) * (gw + 0.35), y = 1.6 + Math.floor(i / cols) * (gh + 0.25);
    const nm = m.text([{ text: k.term, size: 26, bold: true, color: C.cover, after: 2 }, { text: k.meaning, size: 24, color: C.body, after: 0 }], { x, y, w: gw, h: gh }, { fill: C.card, line: C.boxLine, valign: 'middle', inset: 0.15, shrink: true });
    m.click([{ name: nm, kind: 'in' }]);
  });
}

function listSlide(m, title, items, { sub, reveal = false, tick = false } = {}) {
  if (!items.length) return;
  m.start(); m.title(title, sub);
  const w = W - 2 * MX - 0.7;
  const fs = items.length > 5 ? 24 : 26;
  let y = 1.65;
  items.forEach((t) => {
    const h = estH([t], w - 0.6, fs, 0.08);
    const nm = m.text([{ text: t, size: fs, color: C.body, bullet: tick ? { code: '2713', indent: 30 } : { indent: 30 }, after: 0 }], { x: MX + 0.45, y, w, h }, {});
    if (reveal) m.click([{ name: nm, kind: 'in' }]);
    y += h + 0.08;
  });
}

function thankYouSlide(m) {
  const s = m.start({ plain: true });
  const P = m.pptx.ShapeType;
  [[0, 0, 3.2, 3.2, C.tri1, { flipV: true }], [0, 0, 1.7, 1.7, C.tri2, { flipV: true }], [W - 3.2, H - 3.2, 3.2, 3.2, C.tri1, { flipH: true }], [W - 1.7, H - 1.7, 1.7, 1.7, C.tri2, { flipH: true }], [W - 2.4, 0, 2.4, 2.4, C.tri1, { flipH: true, flipV: true }]]
    .forEach(([x, y, w, h, color, f]) => s.addShape(P.rtTriangle, { x, y, w, h, ...f, fill: { color }, line: { color, width: 0 } }));
  s.addText('Thank you', { x: 1, y: 2.5, w: W - 2, h: 1.5, fontFace: FONT, fontSize: 60, bold: true, color: C.ink, align: 'center' });
  s.addText('Any questions?', { x: 1, y: 4.0, w: W - 2, h: 0.7, fontFace: FONT, fontSize: 26, color: C.mute, align: 'center' });
}

// ---------- 4. Post-processing: equations, click animations, tidy XML ----------
const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const A14 = 'http://schemas.microsoft.com/office/drawing/2010/main';
const escXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// pptxgenjs repeats <a:pPr> before every run of a paragraph; PowerPoint expects it once, first.
function tidyParagraphs(xml) {
  return xml.replace(/<a:p>([\s\S]*?)<\/a:p>/g, (all, inner) => {
    let seen = false;
    const fixed = inner.replace(/<a:pPr\b[^>]*\/>|<a:pPr\b[^>]*>[\s\S]*?<\/a:pPr>/g, (pp) => (seen ? '' : ((seen = true), pp)));
    return `<a:p>${fixed}</a:p>`;
  });
}

function applyMaths(xml, maths) {
  return xml.replace(/<p:sp>(?:(?!<p:sp>)[\s\S])*?<\/p:sp>/g, (sp) => {
    const m = /<p:cNvPr id="\d+" name="([^"]+)"/.exec(sp);
    if (!m || !maths[m[1]]) return sp;
    const list = maths[m[1]];
    const token = /<a:r>(<a:rPr\b[^>]*?(?:\/>|>[\s\S]*?<\/a:rPr>))<a:t>⟦(\d+)⟧<\/a:t><\/a:r>/g;
    const choice = sp.replace(token, (_, rpr, k) => { const e = list[Number(k)]; const o = { size: e.size, color: e.color, bold: e.bold }; return e.display ? displayMath(e.tex, o) : inlineMath(e.tex, o); });
    const fallback = sp.replace(token, (_, rpr, k) => `<a:r>${rpr}<a:t>${escXml(mathToText(`$${list[Number(k)].tex}$`))}</a:t></a:r>`);
    return `<mc:AlternateContent xmlns:mc="${MC}"><mc:Choice xmlns:a14="${A14}" Requires="a14">${choice}</mc:Choice><mc:Fallback>${fallback}</mc:Fallback></mc:AlternateContent>`;
  });
}

function timingXml(clicks, idOf) {
  let id = 2;
  const nid = () => ++id;
  const shapes = new Set();
  const clickPars = clicks.map((effects) => {
    const valid = effects.filter((e) => idOf[e.name]);
    if (!valid.length) return '';
    const outer = nid(), inner = nid();
    const pars = valid.map((e, j) => {
      const spid = idOf[e.name]; shapes.add(spid);
      const eff = nid(), set = nid();
      const cls = e.kind === 'out' ? 'exit' : 'entr';
      return `<p:par><p:cTn id="${eff}" presetID="1" presetClass="${cls}" presetSubtype="0" fill="hold" grpId="0" nodeType="${j === 0 ? 'clickEffect' : 'withEffect'}"><p:stCondLst><p:cond delay="${e.delay || 0}"/></p:stCondLst><p:childTnLst><p:set><p:cBhvr><p:cTn id="${set}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="${e.kind === 'out' ? 'hidden' : 'visible'}"/></p:to></p:set></p:childTnLst></p:cTn></p:par>`;
    }).join('');
    return `<p:par><p:cTn id="${outer}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${inner}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${pars}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
  }).join('');
  if (!clickPars) return '';
  const bld = [...shapes].map((s) => `<p:bldP spid="${s}" grpId="0" animBg="1"/>`).join('');
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${clickPars}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst><p:bldLst>${bld}</p:bldLst></p:timing>`;
}

async function finish(buf, maker, { animate = true } = {}) {
  const zip = await JSZip.loadAsync(buf);
  for (let n = 1; n <= maker.n; n++) {
    const f = `ppt/slides/slide${n}.xml`;
    let xml = await zip.file(f).async('string');
    xml = tidyParagraphs(xml);
    const idOf = {};
    for (const m of xml.matchAll(/<p:cNvPr id="(\d+)" name="([^"]+)"/g)) idOf[m[2]] = m[1];
    xml = applyMaths(xml, maker.maths[n] || {});
    // Effects are keyed by shape name; maths boxes were renamed with an "M" prefix.
    const clicks = (maker.anims[n] || []).map((g) => g.map((e) => ({ ...e, name: idOf[e.name] ? e.name : `M${e.name}` })));
    if (animate && clicks.length) xml = xml.replace('</p:sld>', `${timingXml(clicks, idOf)}</p:sld>`);
    zip.file(f, xml);
  }
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// ---------- 5. Whole deck ----------
async function buildDeck(item, who = {}, opts = {}) {
  const deck = parseDeck(item.contentText);
  if (!deck.title) deck.title = item.topic;
  if (!deck.course) deck.course = item.gradeLevel || '';
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = deck.title;
  pptx.author = who.name || 'AcademicFlow';
  const m = new SlideMaker(pptx);

  titleSlide(m, deck, { name: who.name || 'Teacher', role: who.role || 'Teacher' });
  outcomesSlide(m, deck);
  if (deck.starter && (deck.starter.question.length || deck.starter.answer)) {
    problemSlides(m, deck.starter, 'Starter activity', { minutes: deck.starter.minutes || 3, side: true, cover: true, reveal: 'all', sub: 'Work with your partner' });
  }
  keywordsSlide(m, deck);
  listSlide(m, 'Real-life examples', deck.reallife, { reveal: true });
  deck.sections.forEach((sec, si) => {
    const label = deck.sections.length > 1 ? `Part ${si + 1}: ${sec.title}` : sec.title;
    listSlide(m, label, sec.explain, { reveal: true });
    sec.blocks.forEach((b) => {
      if (b.kind === 'example') problemSlides(m, b, `Example ${b.n}`, { sub: sec.title });
      else problemSlides(m, b, `Your turn ${b.n}`, { minutes: b.minutes || 3, side: true, cover: true, sub: 'Work in pairs' });
    });
    listSlide(m, `Summary: ${sec.title}`, sec.summary, { tick: true });
  });
  listSlide(m, 'Conclusion and summary', deck.conclusion, { tick: true });
  deck.worksheet.forEach((q) => problemSlides(m, q, `Worksheet: Question ${q.n}`, { minutes: q.minutes, cover: true, reveal: 'all', sub: 'Work on your own. Show your working step by step.' }));
  thankYouSlide(m);

  const buf = await pptx.write({ outputType: 'nodebuffer' });
  return finish(buf, m, opts);
}

module.exports = { buildDeck, parseDeck };
