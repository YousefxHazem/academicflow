// Word (.docx) files with the same rules as the PDFs: Times New Roman 12 pt, black text, real
// Word equations (stacked fractions you can edit), questions kept together on one page, table rows
// never split and header rows repeated, page numbers, and the answer key on its own page with
// steps in dark blue, final answers in green and marks in red.
const JSZip = require('jszip');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle,
  TabStopType, Footer, PageNumber, ShadingType, HeightRule,
} = require('docx');
const { parse, plain, answerRole, MARKS } = require('./model');
const { wordInline, wordDisplay } = require('../../utils/omml');
const { mathToText } = require('../../utils/mathText');

const FONT = 'Times New Roman';
const C = { ink: '000000', step: '1F3A93', final: '1E7B34', mark: 'C62828', light: '3D8FD1', grey: '666666' };
const WORK_TYPES = new Set(['worksheet', 'classwork', 'homework']);
const isMark = (p) => new RegExp(`^${MARKS.source}$`, 'i').test(String(p).trim());

async function documentDocx(item, { answers = true, who = {}, school = '', noHeader = false, noTitle = false } = {}) {
  const model = parse(item.contentText, { contentType: item.contentType });
  const maths = [];
  const work = WORK_TYPES.has(item.contentType);

  // Runs -> TextRuns; maths becomes a placeholder replaced by a real equation afterwards.
  const tr = (runs, { size = 24, color = C.ink, bold = false, underline = false, role = null } = {}) => {
    const out = [];
    for (const r of runs) {
      const col = r.color || (role === 'final' ? C.final : role === 'step' ? C.step : color);
      const b = bold || r.bold || role === 'final';
      if (r.math != null) {
        maths.push({ tex: r.math, size, color: col, bold: b });
        out.push(new TextRun({ text: `⟦${maths.length - 1}⟧`, font: FONT, size, color: col }));
        continue;
      }
      String(r.text).split(MARKS).filter((p) => p !== '' && p !== undefined).forEach((p) => {
        const m = isMark(p);
        out.push(new TextRun({ text: p, font: FONT, size, bold: b || (m && Boolean(role)), color: m ? C.mark : col, underline: underline ? {} : undefined }));
      });
    }
    return out;
  };
  const P = (children, o = {}) => new Paragraph({ children, spacing: { after: o.after ?? 80, before: o.before ?? 0, line: 300, lineRule: 'atLeast' }, keepNext: o.keepNext, keepLines: true, alignment: o.align, indent: o.indent, pageBreakBefore: o.pageBreak, border: o.border, tabStops: o.tabStops });
  const body = [];

  // Header: school and teacher on one line, title, meta, student details.
  const left = [school, item.gradeLevel].filter(Boolean).join(' · ');
  if (!noHeader && (left || who.name)) {
    body.push(P([new TextRun({ text: left, font: FONT, size: 21, bold: true }), new TextRun({ text: `\t${who.name || ''}`, font: FONT, size: 21 })],
      { tabStops: [{ type: TabStopType.RIGHT, position: 9638 }], border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: C.ink, space: 4 } }, after: 160 }));
  }
  if (!noTitle) body.push(P(tr([{ text: model.title || item.topic }], { size: 34, bold: true }), { align: AlignmentType.CENTER, after: 80 }));
  for (const m of model.meta) body.push(P(tr(m, { size: 22 }), { align: AlignmentType.CENTER, after: 40 }));
  if (model.studentSheet) {
    const cell = (label, w) => new TableCell({ width: { size: w, type: WidthType.PERCENTAGE }, children: [P([new TextRun({ text: `${label}:`, font: FONT, size: 22, bold: true })], { after: 0 })], margins: { top: 100, bottom: 100, left: 120, right: 120 } });
    body.push(P([], { after: 60 }));
    body.push(new Table({ width: { size: 9638, type: WidthType.DXA }, columnWidths: [4819, 2410, 2409], rows: [new TableRow({ children: [cell('Name', 50), cell('Class', 25), cell('Date', 25)] })] }));
    if (!answers) body.push(P([new TextRun({ text: 'Student copy', font: FONT, size: 18, color: C.grey })], { align: AlignmentType.RIGHT, after: 0 }));
  }
  body.push(P([], { after: 120 }));

  // Final answers for the light blue note in each working space (same order matching as the PDF).
  const items = model.blocks.filter((b) => b.type === 'item');
  const qs = items.filter((b) => !b.answer), as = items.filter((b) => b.answer);
  const finals = new Map();
  if (work && answers && as.length && as.length === qs.length) { // never in the student copy
    qs.forEach((q, i) => {
      const all = [{ runs: as[i].runs }, ...as[i].parts.filter((p) => p.runs)];
      const f = all.find((p) => /^\s*(final\s+)?answer\s*[:.]/i.test(plain(p.runs))) || all[all.length - 1];
      finals.set(q, f.runs.map((r) => (r.text ? { ...r, text: r.text.replace(/^\s*(final\s+)?answer\s*[:.]\s*/i, '').replace(MARKS, '') } : r)));
    });
  }

  const table = (t) => {
    const cols = Math.max(t.header.length, ...t.rows.map((r) => r.length));
    const row = (cells, header) => new TableRow({
      tableHeader: header, cantSplit: true,
      children: Array.from({ length: cols }, (_, c) => new TableCell({
        shading: header ? { type: ShadingType.CLEAR, color: 'auto', fill: 'EDEDED' } : undefined,
        margins: { top: 60, bottom: 60, left: 100, right: 100 },
        children: [P(tr(cells[c] || [], { size: 22, bold: header }), { after: 0 })],
      })),
    });
    const lens = Array.from({ length: cols }, (_, c) => Math.max(4, ...[t.header, ...t.rows].map((r) => Math.min(60, plain(r[c] || []).length))));
    const sum = lens.reduce((a, x) => a + x, 0);
    const widths = lens.map((l) => Math.max(900, Math.round((l / sum) * 9638)));
    const k = 9638 / widths.reduce((a, x) => a + x, 0);
    const ln = { style: BorderStyle.SINGLE, size: 6, color: '555555' };
    return new Table({ width: { size: 9638, type: WidthType.DXA }, columnWidths: widths.map((x) => Math.round(x * k)), borders: { top: ln, bottom: ln, left: ln, right: ln, insideHorizontal: ln, insideVertical: ln }, rows: [row(t.header, true), ...t.rows.map((r) => row(r, false))] });
  };

  let inAnswers = false;
  for (const b of model.blocks) {
    if (b.answer && !answers) continue;
    if (b.answerStart && !inAnswers) {
      inAnswers = true;
      body.push(P(tr(b.runs, { size: 28, bold: true, underline: true }), { pageBreak: true, keepNext: true, after: 60 }));
      body.push(P([new TextRun({ text: 'Key: ', font: FONT, size: 21, bold: true }), new TextRun({ text: 'steps', font: FONT, size: 21, bold: true, color: C.step }), new TextRun({ text: ' in dark blue, ', font: FONT, size: 21 }),
        new TextRun({ text: 'final answers', font: FONT, size: 21, bold: true, color: C.final }), new TextRun({ text: ' in green, ', font: FONT, size: 21 }), new TextRun({ text: 'marks', font: FONT, size: 21, bold: true, color: C.mark }), new TextRun({ text: ' in red.', font: FONT, size: 21 })], { keepNext: true, after: 160 }));
      continue;
    }
    if (b.type === 'h2') {
      body.push(P(tr(b.runs, { size: 27, bold: true, underline: true }), { keepNext: true, before: 200, after: 60 }));
      if (work && !b.answer && /^(section|part)\b/i.test(plain(b.runs))) body.push(P(tr([{ text: 'Write your working step by step.' }], { size: 22, bold: true, underline: true }), { keepNext: true, after: 80 }));
      continue;
    }
    if (b.type === 'h3') { body.push(P(tr(b.runs, { size: 25, bold: true }), { keepNext: true, before: 120, after: 40 })); continue; }
    if (b.type === 'math') { body.push(P(tr([{ math: b.tex, display: true }]), { align: AlignmentType.CENTER })); continue; }
    if (b.type === 'table') { body.push(table(b), P([], { after: 120 })); continue; }
    const role = b.answer ? answerRole(plain(b.runs)) : null;
    if (b.type === 'p') { body.push(P(tr(b.runs, { role }))); continue; }
    if (b.type === 'bullet') { body.push(P([new TextRun({ text: '•\t', font: FONT, size: 24, color: role ? C.step : C.ink }), ...tr(b.runs, { role })], { indent: { left: 360, hanging: 360 } })); continue; }
    if (b.type === 'item') {
      // Everything in a question carries "keep with next" so Word keeps it on one page.
      const group = [];
      group.push({ children: [new TextRun({ text: `${b.n}.\t`, font: FONT, size: 24, color: role ? C.step : C.ink }), ...tr(b.runs, { role })], indent: { left: 400, hanging: 400 } });
      for (const p of b.parts) {
        if (p.type === 'table') { group.push({ table: table(p) }); continue; }
        if (p.type === 'math') { group.push({ children: tr([{ math: p.tex, display: true }], { color: b.answer ? C.step : C.ink }), align: AlignmentType.CENTER }); continue; }
        const r = b.answer ? answerRole(plain(p.runs)) : null;
        group.push({ children: p.type === 'sub' ? [new TextRun({ text: '•\t', font: FONT, size: 24 }), ...tr(p.runs, { role: r })] : tr(p.runs, { role: r }), indent: p.type === 'sub' ? { left: 760, hanging: 360 } : { left: 400 } });
      }
      const isMcq = b.parts.some((p) => p.runs && /^\(?[A-D][).]\s/.test(plain(p.runs))) || /\([A-D]\)/.test(plain(b.runs));
      if (work && !b.answer && !isMcq) {
        const m = /(\d+)\s*marks?/i.exec(plain(b.runs));
        const n = Math.max(3, Math.min(9, (m ? Number(m[1]) : 2) + 2));
        // Ruled working space: one table row per line (Word would merge bordered paragraphs).
        // The final answer sits small and light blue at the bottom right of the last line.
        const fin = finals.get(b);
        const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
        const lineB = { style: BorderStyle.SINGLE, size: 4, color: 'C9C9C9' };
        group.push({ table: new Table({
          width: { size: 9238, type: WidthType.DXA }, columnWidths: [9238], indent: { size: 400, type: WidthType.DXA },
          borders: { top: none, left: none, right: none, bottom: none, insideHorizontal: none, insideVertical: none },
          rows: Array.from({ length: n }, (_, k) => new TableRow({ cantSplit: true, height: { value: 400, rule: HeightRule.EXACT },
            children: [new TableCell({ width: { size: 9238, type: WidthType.DXA }, borders: { top: none, left: none, right: none, bottom: lineB }, verticalAlign: 'bottom',
              children: [new Paragraph({ keepNext: true, keepLines: true, alignment: AlignmentType.RIGHT, spacing: { after: 0 },
                children: k === n - 1 && fin ? tr(fin, { size: 19, color: C.light }) : [new TextRun({ text: '', font: FONT, size: 20 })] })] })] })),
        }) });
      }
      group.forEach((g, k) => {
        if (g.table) { body.push(g.table); if (k === group.length - 1) body.push(new Paragraph({ children: [], spacing: { after: 120 } })); return; }
        body.push(new Paragraph({ children: g.children, alignment: g.align, indent: g.indent, border: g.border, keepLines: true, keepNext: k < group.length - 1,
          spacing: { after: k === group.length - 1 ? 160 : 40, line: 300, lineRule: 'atLeast' } }));
      });
    }
  }

  const doc = new Document({
    creator: who.name || 'AcademicFlow', title: model.title || item.topic,
    styles: { default: { document: { run: { font: FONT, size: 24, color: C.ink } } } },
    sections: [{
      properties: { page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
      footers: { default: new Footer({ children: [new Paragraph({ tabStops: [{ type: TabStopType.RIGHT, position: 9638 }], children: [
        new TextRun({ text: model.title || item.topic, font: FONT, size: 18, color: C.grey }),
        new TextRun({ text: '\tPage ', font: FONT, size: 18, color: C.grey }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 18, color: C.grey }), new TextRun({ text: ' of ', font: FONT, size: 18, color: C.grey }), new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONT, size: 18, color: C.grey }),
      ] })] }) },
      children: body,
    }],
  });
  const buf = await Packer.toBuffer(doc);

  // Swap the placeholders for real Word equations.
  const zip = await JSZip.loadAsync(buf);
  let xml = await zip.file('word/document.xml').async('string');
  // A paragraph that holds only one equation becomes a centred display equation.
  xml = xml.replace(/<w:r>(?:<w:rPr>(?:(?!<\/w:rPr>).)*<\/w:rPr>)?<w:t(?: [^>]*)?>⟦(\d+)⟧<\/w:t><\/w:r>/g, (all, k, off, src) => {
    const e = maths[Number(k)];
    const pStart = src.lastIndexOf('<w:p>', off) >= 0 ? Math.max(src.lastIndexOf('<w:p>', off), src.lastIndexOf('<w:p ', off)) : src.lastIndexOf('<w:p ', off);
    const pEnd = src.indexOf('</w:p>', off);
    const para = src.slice(pStart, pEnd);
    const alone = (para.match(/<w:r>/g) || []).length === 1 && /w:jc w:val="center"/.test(para);
    const o = { size: e.size, color: e.color, bold: e.bold };
    try { return alone ? wordDisplay(e.tex, o) : wordInline(e.tex, o); } catch { return `<w:r><w:t xml:space="preserve">${mathToText(`$${e.tex}$`)}</w:t></w:r>`; }
  });
  zip.file('word/document.xml', xml);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

module.exports = { documentDocx };
