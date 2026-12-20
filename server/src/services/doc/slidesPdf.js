// A presentation as a PDF: one 16:9 page per slide in the same style as the PowerPoint, with every
// answer showing (no covers, no timers) so it can be printed, shared or previewed in the browser.
// Long working continues on the next page; nothing is cut off or drawn on top of anything else.
const path = require('path');
const { Writer } = require('./pdf');
const { parseDeck } = require('../deck');

const FONTS = path.join(__dirname, '..', '..', '..', 'assets', 'fonts');
const PAIR = path.join(__dirname, '..', '..', '..', 'assets', 'pair-work.png');
const W = 960, H = 540, M = 54;
const C = { ink: '#111111', body: '#222222', mute: '#5B6475', step: '#1F3A93', answer: '#1E7B34', tri1: '#D6EAF8', tri2: '#9CCAEE', tri3: '#5DA9E0', blue: '#2F6FD6', box: '#F3F8FD', boxLine: '#B9D8F2', card: '#EAF4FC' };

class SlideWriter extends Writer {
  constructor(info, record) {
    super({ page: { size: [W, H], margin: M }, info, record });
    const d = this.doc;
    d.registerFont('R', path.join(FONTS, 'LiberationSans-Regular.ttf'));
    d.registerFont('B', path.join(FONTS, 'LiberationSans-Bold.ttf'));
    d.registerFont('I', path.join(FONTS, 'LiberationSans-Regular.ttf'));
    d.registerFont('BI', path.join(FONTS, 'LiberationSans-Bold.ttf'));
    d.registerFont('T', path.join(FONTS, 'DejaVuSans-Bold.ttf')); // has the tick mark
    this.n = 0; this.first = true;
  }
  slide({ plain = false } = {}) {
    if (!this.first) { this.doc.addPage({ size: [W, H], margins: { top: M, bottom: M, left: M, right: M } }); this.pageNo += 1; }
    this.first = false; this.n += 1;
    const d = this.doc;
    d.rect(0, 0, W, H).fill('#FFFFFF');
    if (!plain) {
      this.tri([[0, 0], [110, 0], [0, 110]], C.tri1); this.tri([[0, 0], [58, 0], [0, 58]], C.tri2);
      this.tri([[W, H], [W - 110, H], [W, H - 110]], C.tri1); this.tri([[W, H], [W - 58, H], [W, H - 58]], C.tri2);
    }
    d.page.margins.bottom = 0; // the number sits in the margin; this stops pdfkit adding a page
    d.font('B').fontSize(12).fillColor('#1C2B4A').text(String(this.n), W - 46, H - 30, { width: 30, align: 'right', lineBreak: false });
  }
  tri(pts, color) { const d = this.doc; d.polygon(...pts).fill(color); }
  text(runs, x, y, width, st) {
    let yy = y;
    for (const ln of this.lines(runs, width, st)) { this.drawLine(ln, x, yy, width, st.align); yy += ln.h; }
    return yy;
  }
  height(runs, width, st) { return this.lines(runs, width, st).reduce((s, l) => s + l.h, 0); }
  title(t, sub) {
    this.text(R(t), M + 18, 30, W - 2 * M - 40, { size: 28, bold: true, color: C.ink, lead: 0.1 });
    if (sub) this.text([{ text: sub }], M + 19, 72, W - 2 * M - 40, { size: 13, color: C.mute });
  }
}
// Markdown-ish line -> runs ($maths$ and **bold**).
const { runs } = require('./model');
const R = (s, o = {}) => runs(s).map((r) => ({ ...r, ...o }));

async function slidesPdf(item, who = {}, { record = null } = {}) {
  const deck = parseDeck(item.contentText);
  if (!deck.title) deck.title = item.topic;
  const s = new SlideWriter({ Title: deck.title, Author: who.name || 'AcademicFlow' }, Boolean(record));
  if (record) record.writer = s;
  const d = s.doc;
  const fw = W - 2 * M - 36; // full content width

  // Title slide
  s.slide({ plain: true });
  [[[620, 0], [W, 0], [W, H]], [[760, 0], [W, 0], [W, 280]], [[W, 260], [W, H], [700, H]], [[850, 0], [W, 0], [W, 130]], [[520, H], [620, 410], [720, H]], [[0, 0], [100, 0], [0, 100]], [[0, 0], [50, 0], [0, 50]]]
    .forEach((p, i) => s.tri(p, [C.tri1, C.tri2, C.tri3, '#2F80C9', C.tri2, C.tri1, C.tri2][i]));
  d.rect(M + 14, 168, 8, 140).fill(C.blue);
  let y = s.text(R(deck.title), M + 40, 172, 520, { size: 38, bold: true, color: C.ink, lead: 0.12 });
  if (deck.course) s.text([{ text: deck.course }], M + 42, y + 6, 520, { size: 17, color: C.mute });
  s.text([{ text: who.name || 'Teacher', bold: true }], M + 40, 360, 520, { size: 19, color: C.ink });
  s.text([{ text: who.role || '' }], M + 40, 388, 520, { size: 15, color: C.mute });

  // Learning outcomes
  if (deck.outcomes.length) {
    s.slide(); s.title('Learning outcomes', 'By the end of this lesson you will');
    let yy = 116;
    deck.outcomes.forEach((o, i) => {
      const h = Math.max(70, s.height(R(o), fw - 110, { size: 19 }) + 26);
      d.roundedRect(M + 18, yy, fw, h, 10).fillAndStroke(C.card, C.boxLine);
      d.circle(M + 58, yy + h / 2, 20).fill(C.blue);
      d.font('B').fontSize(19).fillColor('#FFFFFF').text(String(i + 1), M + 38, yy + h / 2 - 11, { width: 40, align: 'center', lineBreak: false });
      const th = s.height(R(o), fw - 110, { size: 19 });
      s.text(R(o), M + 96, yy + (h - th) / 2, fw - 110, { size: 19, color: C.ink });
      yy += h + 16;
    });
  }

  // A question box and the steps with the answer, all visible; continues on the next slide if long.
  const problem = (p, heading, { sub, pair } = {}) => {
    const lines = [];
    let k = 0;
    for (const st of p.steps) lines.push(/^\s*(\$\$|\\\[)/.test(st) ? { runs: R(st), color: C.step, center: true } : { runs: [{ text: `Step ${++k}: `, bold: true }, ...R(st.replace(/^step\s*\d+\s*[:.)-]\s*/i, ''))], color: C.step });
    if (p.answer) lines.push({ runs: [{ text: 'Answer: ', bold: true }, ...R(p.answer, { bold: true })], color: C.answer });
    const qw = pair ? fw - 190 : fw;
    let i = 0, first = true;
    do {
      s.slide(); s.title(first ? heading : `${heading} (continued)`, first ? sub : undefined);
      let yy = 110;
      if (first && pair) d.image(PAIR, W - M - 168, 100, { width: 160 });
      if (first) {
        const q = p.question.length ? p.question : [' '];
        const qh = q.reduce((h, l) => h + s.height(R(l), qw - 40, { size: 20 }), 0) + 24;
        d.roundedRect(M + 18, yy, qw, qh, 10).fillAndStroke(C.box, C.boxLine);
        d.rect(M + 18, yy + 8, 6, qh - 16).fill(C.blue);
        let qy = yy + 12;
        for (const l of q) qy = s.text(R(l), M + 38, qy, qw - 40, { size: 20, color: C.ink });
        yy += qh + 18;
      }
      const sw = first && pair ? qw : fw;
      while (i < lines.length) {
        const l = lines[i];
        const st = { size: 19, color: l.color, align: l.center ? 'center' : 'left' };
        const h = s.height(l.runs.map((r) => ({ ...r, color: r.color || l.color })), sw - 20, st) + 8;
        if (yy + h > H - 44 && yy > 130) break;
        yy = s.text(l.runs.map((r) => ({ ...r, color: r.color || l.color })), M + 26, yy, sw - 20, st) + 8;
        i += 1;
      }
      first = false;
    } while (i < lines.length);
  };

  const list = (title, items, { tick, sub } = {}) => {
    if (!items.length) return;
    let i = 0, first = true;
    do {
      s.slide(); s.title(first ? title : `${title} (continued)`, first ? sub : undefined);
      let yy = 112;
      while (i < items.length) {
        const h = s.height(R(items[i]), fw - 40, { size: 20 }) + 12;
        if (yy + h > H - 44 && yy > 130) break;
        d.font(tick ? 'T' : 'B').fontSize(tick ? 17 : 20).fillColor(tick ? C.answer : C.blue).text(tick ? '✓' : '•', M + 24, yy, { lineBreak: false });
        yy = s.text(R(items[i]), M + 52, yy, fw - 40, { size: 20, color: C.body }) + 12;
        i += 1;
      }
      first = false;
    } while (i < items.length);
  };

  if (deck.starter && (deck.starter.question.length || deck.starter.answer)) problem(deck.starter, 'Starter activity', { sub: `Work with your partner (${deck.starter.minutes || 3} minutes)`, pair: true });
  if (deck.keywords.length) {
    s.slide(); s.title('Key words');
    const items = deck.keywords.slice(0, 6), cols = items.length > 3 ? 2 : 1, rows = Math.ceil(items.length / cols);
    const gw = (fw - (cols - 1) * 18) / cols, gh = Math.min(108, (H - 112 - 50 - (rows - 1) * 14) / rows);
    items.forEach((k, i) => {
      const x = M + 18 + (i % cols) * (gw + 18), yy = 112 + Math.floor(i / cols) * (gh + 14);
      d.roundedRect(x, yy, gw, gh, 10).fillAndStroke(C.card, C.boxLine);
      const y2 = s.text([{ text: k.term, bold: true }], x + 14, yy + 12, gw - 28, { size: 19, color: C.blue });
      s.text(R(k.meaning), x + 14, y2 + 2, gw - 28, { size: 16, color: C.body });
    });
  }
  list('Real-life examples', deck.reallife);
  deck.sections.forEach((sec, si) => {
    list(deck.sections.length > 1 ? `Part ${si + 1}: ${sec.title}` : sec.title, sec.explain);
    for (const b of sec.blocks) {
      if (b.kind === 'example') problem(b, `Example ${b.n}`, { sub: sec.title });
      else problem(b, `Your turn ${b.n}`, { sub: `Work in pairs (${b.minutes || 3} minutes)`, pair: true });
    }
    list(`Summary: ${sec.title}`, sec.summary, { tick: true });
  });
  list('Conclusion and summary', deck.conclusion, { tick: true });
  deck.worksheet.forEach((q) => problem(q, `Worksheet: Question ${q.n}`, { sub: `Work on your own (${q.minutes || 5} minutes)` }));

  s.slide({ plain: true });
  s.tri([[0, 0], [230, 0], [0, 230]], C.tri1); s.tri([[0, 0], [120, 0], [0, 120]], C.tri2);
  s.tri([[W, H], [W - 230, H], [W, H - 230]], C.tri1); s.tri([[W, H], [W - 120, H], [W, H - 120]], C.tri2);
  s.text([{ text: 'Thank you', bold: true }], 0, 200, W, { size: 52, color: C.ink, align: 'center' });
  s.text([{ text: 'Any questions?' }], 0, 280, W, { size: 22, color: C.mute, align: 'center' });
  return s.end();
}

module.exports = { slidesPdf };
