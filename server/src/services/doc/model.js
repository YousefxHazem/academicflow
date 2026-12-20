// Reads the Markdown the AI writes into a simple document model shared by the PDF and Word files:
// title, meta lines, sections, questions (kept together with their options and equations),
// bullet lists, tables and display equations. The answer key / mark scheme is marked so it can be
// coloured (steps dark blue, final answers green, marks red) and left out of the student copy.

// Plain, human punctuation: no em dashes anywhere in the files.
const tidy = (s) => String(s)
  .replace(/\s+—\s+/g, ', ').replace(/—/g, ', ').replace(/\s+–\s+/g, ' to ').replace(/,\s*,/g, ',')
  .replace(/ /g, ' ');

const MATH = /(\$\$[^$]+?\$\$|\\\[.+?\\\]|\\\(.+?\\\)|\$(?!\s)[^$\n]+?(?<!\s)\$(?!\d))/g;
const unwrap = (m) => (m.startsWith('$$') || m.startsWith('\\[') || m.startsWith('\\(') ? m.slice(2, -2) : m.slice(1, -1));

// "Find **x** when $y = 2$" -> [{ text: 'Find ' }, { text: 'x', bold }, { text: ' when ' }, { math: 'y = 2' }]
function runs(line, base = {}) {
  const out = [];
  String(line).split(MATH).forEach((part, i) => {
    if (!part) return;
    if (i % 2 === 1) { out.push({ ...base, math: unwrap(part) }); return; }
    part.split(/(\*\*[^*]+\*\*|__[^_]+__)/g).forEach((p) => {
      if (!p) return;
      const b = (p.startsWith('**') && p.endsWith('**')) || (p.startsWith('__') && p.endsWith('__'));
      out.push({ ...base, text: tidy(b ? p.slice(2, -2) : p.replace(/(^|\s)_([^_]+)_(?=\s|$|[.,;:])/g, '$1$2')), bold: base.bold || b });
    });
  });
  return out;
}
const plain = (rs) => rs.map((r) => r.text ?? r.math).join('');

const ANSWERS = /answer key|answers|mark scheme|marking scheme|solutions|model answers/i;
const STUDENT_TYPES = new Set(['worksheet', 'classwork', 'homework', 'quiz', 'mock_exam', 'midterm_exam', 'final_exam']);

function parse(text, { contentType } = {}) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const doc = { title: '', meta: [], blocks: [], studentSheet: STUDENT_TYPES.has(contentType), contentType };
  let answer = false, item = null, i = 0;
  const push = (b) => { b.answer = answer; doc.blocks.push(b); return b; };
  const endItem = () => { item = null; };

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();
    i += 1;
    if (!line || /^(-{3,}|\*{3,}|_{3,})$/.test(line)) { if (!line) continue; endItem(); continue; }
    if (/^_?offline sample/i.test(line)) continue;

    if (/^#\s+/.test(line) && !doc.title) { doc.title = tidy(line.replace(/^#\s+/, '')); continue; }
    if (/^#{1,2}\s+/.test(line)) {
      endItem();
      const t = line.replace(/^#{1,2}\s+/, '');
      answer = ANSWERS.test(t);
      push({ type: 'h2', runs: runs(t), answerStart: answer });
      continue;
    }
    if (/^#{3,6}\s+/.test(line)) { endItem(); push({ type: 'h3', runs: runs(line.replace(/^#{3,6}\s+/, '')) }); continue; }

    // Meta lines straight after the title (Syllabus alignment, Time allowed ...).
    if (!doc.blocks.length && /^(syllabus alignment|time allowed|total marks|course|duration|class|grade)\s*:/i.test(line)) { doc.meta.push(runs(line)); continue; }

    // Display equation, on one line or several.
    if (/^(\$\$|\\\[)/.test(line)) {
      let tex = line.replace(/^(\$\$|\\\[)/, '');
      if (/(\$\$|\\\])$/.test(tex) && tex.length > 1) tex = tex.replace(/(\$\$|\\\])$/, '');
      else {
        while (i < lines.length && !/(\$\$|\\\])\s*$/.test(lines[i])) tex += ` ${lines[i++].trim()}`;
        if (i < lines.length) tex += ` ${lines[i++].trim().replace(/(\$\$|\\\])\s*$/, '')}`;
      }
      const b = { type: 'math', tex: tex.trim() };
      if (item) item.parts.push(b); else push(b);
      continue;
    }

    // Table: consecutive lines that start with "|".
    if (line.startsWith('|')) {
      const owner = item; // a table straight after a question belongs to that question
      endItem();
      const rows = [line];
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(lines[i++].trim());
      const cells = rows.filter((r) => !/^\|?\s*:?-{2,}/.test(r.replace(/\|/g, '|').replace(/^\|\s*/, ''))).map((r) => r.replace(/^\||\|$/g, '').split('|').map((c) => runs(c.trim())));
      if (cells.length) {
        const t = { type: 'table', header: cells[0], rows: cells.slice(1) };
        if (owner) { owner.parts.push(t); item = owner; } else push(t);
      }
      continue;
    }

    const num = /^(\d+)[.)]\s+(.*)$/.exec(line);
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const indent = raw.length - raw.trimStart().length;
    if (num && indent < 2) {
      item = push({ type: 'item', n: Number(num[1]), runs: runs(num[2]), parts: [] });
      continue;
    }
    if (item && (indent >= 2 || /^\(?[A-Da-d][).]\s/.test(line) || /^(step\s*\d+|answer|final answer|working)\s*[:.]/i.test(line) || (bullet && indent >= 2))) {
      item.parts.push({ type: bullet ? 'sub' : 'line', runs: runs(bullet ? bullet[1] : line) });
      continue;
    }
    if (bullet) { endItem(); push({ type: 'bullet', runs: runs(bullet[1]) }); continue; }
    endItem();
    push({ type: 'p', runs: runs(line) });
  }
  return doc;
}

// Colour role of a line inside the answer key.
function answerRole(text) {
  if (/^\s*(step\s*\d+|working|method)\b/i.test(text)) return 'step';
  if (/^\s*(final\s+)?answer\b|^\s*therefore\b|^\s*so\b/i.test(text)) return 'final';
  return 'step';
}
// Splits "... [3 marks]" / "(M1, A1)" style mark notes out so they can be coloured red.
const MARKS = /(\[[^\]]*\b(?:marks?|M\d|A\d|B\d)\b[^\]]*\]|\[\d+\]|\((?:\d+\s*marks?|[MAB]\d(?:\s*,\s*[MAB]\d)*)\))/gi;

module.exports = { parse, runs, plain, tidy, answerRole, MARKS, STUDENT_TYPES };
