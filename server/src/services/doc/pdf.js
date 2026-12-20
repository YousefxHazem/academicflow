// PDF files for every material (worksheets, quizzes, exams, lesson plans ...).
// Layout rules: Times New Roman style serif (Liberation Serif, same measurements), black text,
// A4 with 2 cm margins, real typeset maths, nothing split across a page (a question stays with its
// options, working space and equations; a heading stays with what follows; table rows are never
// cut and the header row repeats), page numbers, and the answer key on its own pages with
// steps in dark blue, final answers in green and marks in red.
const path = require('path');
const PDFDocument = require('pdfkit');
const SVGtoPDF = require('svg-to-pdfkit');
const { texSvg } = require('./mathSvg');
const { parse, plain, answerRole, MARKS } = require('./model');

const FONTS = path.join(__dirname, '..', '..', '..', 'assets', 'fonts');
const INK = '#111111', STEP = '#1F3A93', FINAL = '#1E7B34', MARK = '#C62828', LIGHT = '#3D8FD1', GREY = '#666666', RULE = '#B8B8B8';
const SIZE = { body: 12, small: 10, h1: 17, h2: 13.5, h3: 12.5, table: 11 };
const WORK_TYPES = new Set(['worksheet', 'classwork', 'homework']);

class Writer {
  constructor(opts = {}) {
    this.page = opts.page || { size: 'A4', margin: 56.7 };
    this.doc = new PDFDocument({ size: this.page.size, layout: this.page.layout || 'portrait', margins: { top: this.page.margin, bottom: this.page.margin, left: this.page.margin, right: this.page.margin }, bufferPages: true, info: opts.info || {} });
    const d = this.doc;
    d.registerFont('R', path.join(FONTS, 'LiberationSerif-Regular.ttf'));
    d.registerFont('B', path.join(FONTS, 'LiberationSerif-Bold.ttf'));
    d.registerFont('I', path.join(FONTS, 'LiberationSerif-Italic.ttf'));
    d.registerFont('BI', path.join(FONTS, 'LiberationSerif-BoldItalic.ttf'));
    this.left = d.page.margins.left; this.width = d.page.width - d.page.margins.left - d.page.margins.right;
    this.top = d.page.margins.top; this.bottom = d.page.height - d.page.margins.bottom - 18; // room for the footer
    this.y = this.top; this.onNewPage = null;
    if (opts.record) this.boxes = [];
    this.pageNo = 0; // index of the page being drawn
  }
  font(bold, italic) { return bold && italic ? 'BI' : bold ? 'B' : italic ? 'I' : 'R'; }
  metrics(f, s) { this.doc.font(f).fontSize(s); const fo = this.doc._font; return { asc: (fo.ascender / 1000) * s, desc: (-fo.descender / 1000) * s }; }

  // Runs -> measured tokens.
  tokens(runs, st) {
    const out = [];
    for (const r of runs) {
      const color = r.color || st.color || INK;
      const size = r.size || st.size;
      if (r.math != null) {
        const tex = /\\(frac|dfrac)/.test(r.math) && !st.small ? `\\displaystyle ${r.math}` : r.math;
        const m = texSvg(tex, { size: size * 1.02, color });
        if (m.ok) { out.push({ kind: 'math', m, w: m.w, color }); continue; }
        r.text = r.math; // fall back to the plain text of the formula
      }
      const f = this.font(r.bold || st.bold, r.italic || st.italic);
      const parts = String(r.text).split(/(\s+)/);
      for (const p of parts) {
        if (!p) continue;
        this.doc.font(f).fontSize(size);
        if (/^\s+$/.test(p)) out.push({ kind: 'space', w: this.doc.widthOfString(' '), f, size });
        else out.push({ kind: 'text', s: p, f, size, color, w: this.doc.widthOfString(p), underline: r.underline || st.underline });
      }
    }
    return out;
  }
  // Greedy line breaking; very long words or formulas get a line of their own.
  lines(runs, width, st) {
    const toks = this.tokens(runs, st);
    const base = this.metrics('R', st.size);
    const lines = [];
    let cur = { items: [], w: 0 };
    const finish = () => {
      while (cur.items.length && cur.items[cur.items.length - 1].kind === 'space') cur.w -= cur.items.pop().w;
      let asc = base.asc, desc = base.desc;
      for (const it of cur.items) if (it.kind === 'math') { asc = Math.max(asc, it.m.h - it.m.d + 1); desc = Math.max(desc, it.m.d + 1); }
      const gap = st.size * (st.lead ?? 0.22);
      lines.push({ ...cur, asc, desc, h: asc + desc + gap });
      cur = { items: [], w: 0 };
    };
    for (const t of toks) {
      if (t.kind === 'space' && !cur.items.length) continue;
      if (cur.w + t.w > width && cur.items.length && t.kind !== 'space') finish();
      cur.items.push({ ...t, x: cur.w }); cur.w += t.w;
    }
    if (cur.items.length || !lines.length) finish();
    return lines;
  }
  drawLine(line, x, y, width, align = 'left') {
    const d = this.doc;
    const off = align === 'center' ? (width - line.w) / 2 : align === 'right' ? width - line.w : 0;
    const base = y + line.asc;
    const ul = line.items.filter((it) => it.underline && it.kind === 'text');
    if (ul.length) {
      const a = x + off + ul[0].x, b = x + off + ul[ul.length - 1].x + ul[ul.length - 1].w;
      d.moveTo(a, base + 1.6).lineTo(b, base + 1.6).lineWidth(0.7).strokeColor(ul[0].color || INK).stroke();
    }
    // Optional record of every drawn box, used by the tests to prove nothing overlaps.
    if (this.boxes) {
      const page = this.pageNo;
      for (const it of line.items) {
        if (it.kind === 'text') { const m = this.metrics(it.f, it.size); this.boxes.push({ page, x: x + off + it.x, y: base - m.asc * 0.8, w: it.w, h: (m.asc + m.desc) * 0.78, s: it.s }); }
        if (it.kind === 'math') this.boxes.push({ page, x: x + off + it.x, y: base - (it.m.h - it.m.d), w: it.m.w, h: it.m.h, s: '[math]' });
      }
    }
    for (const it of line.items) {
      if (it.kind === 'text') {
        d.font(it.f).fontSize(it.size).fillColor(it.color);
        const m = this.metrics(it.f, it.size);
        d.text(it.s, x + off + it.x, base - m.asc, { lineBreak: false });
      } else if (it.kind === 'math') {
        SVGtoPDF(d, it.m.svg, x + off + it.x, base - (it.m.h - it.m.d), { width: it.m.w, height: it.m.h, assumePt: true });
      }
    }
  }

  // ---------- rows and pagination ----------
  // A row is { h, draw(y) }. A unit is a list of rows that must stay on one page.
  textRows(runs, { x = 0, width = this.width, align = 'left', ...st }) {
    return this.lines(runs, width - (st.indent || 0) - x, st).map((ln, i) => ({
      h: ln.h, draw: (y) => {
        if (i === 0 && st.marker) { this.doc.font(st.bold ? 'B' : 'R').fontSize(st.size).fillColor(st.markerColor || INK); const mx = this.left + x, my = y + ln.asc - this.metrics('R', st.size).asc; this.doc.text(st.marker, mx, my, { lineBreak: false }); if (this.boxes) { const m = this.metrics('R', st.size); this.boxes.push({ page: this.pageNo, x: mx, y: y + ln.asc - m.asc * 0.8, w: this.doc.widthOfString(st.marker), h: (m.asc + m.desc) * 0.78, s: st.marker }); } }
        this.drawLine(ln, this.left + x + (st.indent || 0), y, width - (st.indent || 0) - x, align);
      },
    }));
  }
  gap(h) { return { h, draw: () => {} }; }
  newPage() { this.doc.addPage(); this.pageNo += 1; this.y = this.top; if (this.onNewPage) this.onNewPage(); }
  room() { return this.bottom - this.y; }
  place(unit) {
    const h = unit.reduce((s, r) => s + r.h, 0);
    if (h > this.room() && this.y > this.top + 1) {
      if (h <= this.bottom - this.top) this.newPage();
    }
    for (const r of unit) {
      if (this.y + r.h > this.bottom && this.y > this.top + 1) this.newPage();
      r.draw(this.y); this.y += r.h;
    }
  }
  rule(color = RULE, w = 0.8) { return { h: 6, draw: (y) => { this.doc.moveTo(this.left, y + 3).lineTo(this.left + this.width, y + 3).lineWidth(w).strokeColor(color).stroke(); } }; }

  footer(text) {
    const d = this.doc;
    const range = d.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      d.switchToPage(i);
      const keep = d.page.margins.bottom;
      d.page.margins.bottom = 0; // writing inside the margin must not start a new page
      const y = d.page.height - d.page.margins.bottom + 6;
      d.font('R').fontSize(9).fillColor(GREY);
      if (text) {
        let t = text;
        while (t.length > 4 && d.widthOfString(t) > this.width * 0.6) t = `${t.slice(0, -2).trimEnd()}…`.replace(/……$/, '…');
        d.text(t, this.left, y, { lineBreak: false });
      }
      const p = `Page ${i + 1} of ${range.count}`;
      d.text(p, this.left + this.width - d.widthOfString(p), y, { lineBreak: false });
      d.page.margins.bottom = keep;
    }
  }
  get pageCount() { return this.pageNo + 1; }
  end() { this.finalPages = this.pageNo + 1; return new Promise((resolve, reject) => { const chunks = []; this.doc.on('data', (c) => chunks.push(c)); this.doc.on('end', () => resolve(Buffer.concat(chunks))); this.doc.on('error', reject); this.doc.end(); }); }
}

// Answer-key line: steps blue, final answer green, mark notes red.
function colourRuns(runs, role) {
  const color = role === 'final' ? FINAL : STEP;
  const out = [];
  for (const r of runs) {
    if (r.math != null) { out.push({ ...r, color, bold: role === 'final' || r.bold }); continue; }
    String(r.text).split(MARKS).forEach((p, i) => { if (p) out.push({ ...r, text: p, color: i % 2 ? MARK : color, bold: i % 2 ? true : role === 'final' || r.bold }); });
  }
  return out;
}
const marksOf = (runs) => { const m = /(\d+)\s*marks?/i.exec(plain(runs)); return m ? Number(m[1]) : null; };
// Plain question text with mark notes in red too, so marks stand out on the student sheet.
const isMark = (p) => new RegExp(`^${MARKS.source}$`, 'i').test(p.trim());
const redMarks = (runs) => runs.flatMap((r) => (r.math != null ? [r] : String(r.text).split(MARKS).filter((p) => p !== '' && p !== undefined).map((p) => ({ ...r, text: p, color: isMark(p) ? MARK : r.color }))));

// Final answers by question order, for the small light blue answer in each working space.
function finalAnswers(model) {
  const items = model.blocks.filter((b) => b.type === 'item');
  const qs = items.filter((b) => !b.answer), as = items.filter((b) => b.answer);
  const fin = (a) => {
    const all = [{ runs: a.runs }, ...a.parts.filter((p) => p.runs)];
    const f = all.find((p) => /^\s*(final\s+)?answer\s*[:.]/i.test(plain(p.runs))) || all[all.length - 1];
    return f.runs.map((r) => (r.text ? { ...r, text: r.text.replace(/^\s*(final\s+)?answer\s*[:.]\s*/i, '').replace(MARKS, '').replace(/\s+$/, ' ') } : r)).filter((r) => r.math != null || String(r.text).trim());
  };
  const map = new Map();
  if (as.length && as.length === qs.length) qs.forEach((q, i) => map.set(q, fin(as[i])));
  return map;
}

async function documentPdf(item, { answers = true, who = {}, school = '', record = null } = {}) {
  const model = parse(item.contentText, { contentType: item.contentType });
  const w = new Writer({ info: { Title: model.title || item.topic, Author: who.name || 'AcademicFlow' }, record: Boolean(record) });
  if (record) record.writer = w;
  // The student copy never shows answers, not even the small one in the working space.
  const finals = WORK_TYPES.has(item.contentType) && answers ? finalAnswers(model) : new Map();
  const work = WORK_TYPES.has(item.contentType);

  // Header: school and teacher, title, meta lines, student details.
  const head = [];
  const left = [school, item.gradeLevel].filter(Boolean).join(' · ');
  if (left || who.name) {
    head.push({ h: 16, draw: (y) => {
      const d = w.doc; d.font('B').fontSize(10.5).fillColor(INK).text(left, w.left, y, { lineBreak: false });
      if (who.name) { d.font('R').fontSize(10.5); const t = who.name; d.text(t, w.left + w.width - d.widthOfString(t), y, { lineBreak: false }); }
    } }, w.rule(INK, 0.6), w.gap(6));
  }
  head.push(...w.textRows([{ text: model.title || item.topic }], { size: SIZE.h1, bold: true, align: 'center', lead: 0.3 }), w.gap(4));
  for (const m of model.meta) head.push(...w.textRows(m, { size: 11, align: 'center', color: INK }));
  if (model.studentSheet) {
    head.push(w.gap(8), { h: 30, draw: (y) => {
      const d = w.doc; const cols = [['Name', 0.5], ['Class', 0.25], ['Date', 0.25]];
      let x = w.left;
      d.rect(w.left, y, w.width, 26).lineWidth(0.8).strokeColor(INK).stroke();
      cols.forEach(([label, f], i) => {
        const cw = w.width * f;
        if (i) d.moveTo(x, y).lineTo(x, y + 26).stroke();
        d.font('B').fontSize(11).fillColor(INK).text(`${label}:`, x + 8, y + 8, { lineBreak: false });
        x += cw;
      });
    } });
    if (!answers) head.push(...w.textRows([{ text: 'Student copy' }], { size: 9.5, color: GREY, align: 'right' }));
  }
  head.push(w.gap(10));
  w.place(head);

  let pending = []; // a heading waits here so it moves with the block after it
  let inAnswers = false;
  const flush = (unit) => { w.place([...pending, ...unit]); pending = []; };

  for (const b of model.blocks) {
    if (b.answer && !answers) continue;
    if (b.answerStart && !inAnswers) {
      inAnswers = true;
      if (pending.length) flush([]);
      w.newPage();
      pending.push(...w.textRows(b.runs, { size: SIZE.h2 + 1, bold: true, underline: true }), w.gap(2));
      pending.push(...w.textRows([{ text: 'Key: ', bold: true }, { text: 'steps', color: STEP, bold: true }, { text: ' in dark blue, ' }, { text: 'final answers', color: FINAL, bold: true }, { text: ' in green, ' }, { text: 'marks', color: MARK, bold: true }, { text: ' in red.' }], { size: 10.5 }), w.gap(6));
      continue;
    }
    if (b.type === 'h2') {
      if (pending.length) flush([]);
      pending.push(w.gap(8), ...w.textRows(b.runs, { size: SIZE.h2, bold: true, underline: true }));
      if (work && !b.answer && /^(section|part)\b/i.test(plain(b.runs))) pending.push(...w.textRows([{ text: 'Write your working step by step.', bold: true, underline: true }], { size: 11 }));
      pending.push(w.gap(4));
      continue;
    }
    if (b.type === 'h3') { pending.push(w.gap(4), ...w.textRows(b.runs, { size: SIZE.h3, bold: true }), w.gap(2)); continue; }
    if (b.type === 'p') {
      const role = b.answer ? answerRole(plain(b.runs)) : null;
      flush([...w.textRows(b.answer ? colourRuns(b.runs, role) : redMarks(b.runs), { size: SIZE.body }), w.gap(3)]);
      continue;
    }
    if (b.type === 'bullet') {
      const role = b.answer ? answerRole(plain(b.runs)) : null;
      flush([...w.textRows(b.answer ? colourRuns(b.runs, role) : b.runs, { size: SIZE.body, indent: 18, marker: '•', x: 4 }), w.gap(2)]);
      continue;
    }
    if (b.type === 'math') { flush([...w.textRows([{ math: b.tex }], { size: SIZE.body, align: 'center' }), w.gap(4)]); continue; }
    if (b.type === 'item') {
      const unit = [];
      const role = b.answer ? answerRole(plain(b.runs)) : null;
      unit.push(...w.textRows(b.answer ? colourRuns(b.runs, role) : redMarks(b.runs), { size: SIZE.body, indent: 24, marker: `${b.n}.`, bold: false }));
      for (const p of b.parts) {
        if (p.type === 'table') { const t = tableRows(w, p); unit.push(w.gap(4), t.header, ...t.rows, w.gap(4)); continue; }
        if (p.type === 'math') unit.push(w.gap(2), ...w.textRows([{ math: p.tex, color: b.answer ? STEP : INK }], { size: SIZE.body, align: 'center' }), w.gap(2));
        else {
          const r = b.answer ? colourRuns(p.runs, answerRole(plain(p.runs))) : redMarks(p.runs);
          unit.push(...w.textRows(r, { size: SIZE.body, indent: p.type === 'sub' ? 40 : 24, marker: p.type === 'sub' ? '•' : undefined, x: p.type === 'sub' ? 26 : 0 }));
        }
      }
      // Working space with ruled lines (worksheets, classwork, homework) and the final answer
      // small and light blue in the bottom right corner.
      const isMcq = b.parts.some((p) => p.runs && /^\(?[A-D][).]\s/.test(plain(p.runs))) || /\([A-D]\)/.test(plain(b.runs));
      if (work && !b.answer && !isMcq) {
        const marks = marksOf(b.runs);
        const n = Math.max(3, Math.min(9, (marks || 2) + 2));
        const fin = finals.get(b);
        const lineGap = 20;
        unit.push({ h: n * lineGap + 10, draw: (y) => {
          const d = w.doc;
          for (let k = 1; k <= n; k++) d.moveTo(w.left + 24, y + k * lineGap).lineTo(w.left + w.width, y + k * lineGap).lineWidth(0.4).strokeColor('#C9C9C9').stroke();
          if (fin && fin.length) {
            const ln = w.lines(fin.map((r) => ({ ...r, color: LIGHT, bold: false })), w.width * 0.5, { size: 9.5, small: true })[0];
            w.drawLine(ln, w.left + w.width * 0.5, y + n * lineGap - ln.h + 1, w.width * 0.5, 'right');
          }
        } });
      }
      unit.push(w.gap(work && !b.answer ? 6 : 5));
      flush(unit);
      continue;
    }
    if (b.type === 'table') { if (pending.length) flush([]); drawTable(w, b); continue; }
  }
  if (pending.length) flush([]);
  w.footer(model.title || item.topic);
  return w.end();
}

// Table with even padding; rows never split and the header repeats on each new page.
function tableRows(w, b) {
  const cols = Math.max(b.header.length, ...b.rows.map((r) => r.length));
  const len = Array.from({ length: cols }, (_, c) => Math.max(4, ...[b.header, ...b.rows].map((r) => Math.min(60, plain(r[c] || []).length))));
  const total = len.reduce((a, x) => a + x, 0);
  const widths = len.map((l) => Math.max(60, (l / total) * w.width));
  const scale = w.width / widths.reduce((a, x) => a + x, 0);
  const cw = widths.map((x) => x * scale);
  const pad = 5;
  const rowOf = (cells, header) => {
    const laid = cw.map((width, c) => w.lines(cells[c] || [], width - 2 * pad, { size: SIZE.table, bold: header }));
    const h = Math.max(...laid.map((ls) => ls.reduce((s, l) => s + l.h, 0))) + 2 * pad;
    return { h, draw: (y) => {
      const d = w.doc; let x = w.left;
      if (header) d.rect(w.left, y, w.width, h).fillColor('#EDEDED').fill();
      laid.forEach((ls, c) => {
        let yy = y + pad;
        for (const l of ls) { w.drawLine(l, x + pad, yy, cw[c] - 2 * pad); yy += l.h; }
        d.rect(x, y, cw[c], h).lineWidth(0.6).strokeColor('#555555').stroke();
        x += cw[c];
      });
    } };
  };
  return { header: rowOf(b.header, true), rows: b.rows.map((r) => rowOf(r, false)) };
}
function drawTable(w, b) {
  const { header, rows } = tableRows(w, b);
  w.place([w.gap(4), header]);
  w.onNewPage = () => { header.draw(w.y); w.y += header.h; };
  for (const r of rows) w.place([r]);
  w.onNewPage = null;
  w.place([w.gap(8)]);
}

module.exports = { documentPdf, Writer, colourRuns, INK, STEP, FINAL, MARK, LIGHT, GREY };
