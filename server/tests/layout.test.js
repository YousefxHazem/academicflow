// Layout checks for the PDF files: nothing drawn on top of anything else, nothing outside the
// page, no blank pages, questions never split across pages and table headers repeated.
// Every word and formula box the writer draws is recorded and compared.
const { describe, test } = require('node:test');
const { expect } = require('./expect');
const { documentPdf } = require('../src/services/doc/pdf');
const { slidesPdf } = require('../src/services/doc/slidesPdf');
const S = require('../src/services/samples');

function problems(boxes, { width, height, margin, footer = 24 }) {
  const out = [];
  const byPage = new Map();
  for (const b of boxes) { if (!byPage.has(b.page)) byPage.set(b.page, []); byPage.get(b.page).push(b); }
  for (const [page, list] of byPage) {
    for (const b of list) {
      if (b.x < margin - 2 || b.x + b.w > width - margin + 2 || b.y < margin - 6 || b.y + b.h > height - margin + 4 - (footer ? 0 : 0)) out.push(`page ${page + 1}: "${b.s}" outside the page area`);
    }
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ix > 1.2 && iy > 1.2) out.push(`page ${page + 1}: "${a.s}" overlaps "${b.s}"`);
      }
    }
  }
  return out;
}
const pagesWithContent = (boxes) => new Set(boxes.map((b) => b.page)).size;

const LONG_Q = 'A factory makes 1250 bolts every hour and packs them into boxes of 48, keeping the rest for the next hour, while a second machine checks every fifth box and rejects boxes with more than two faulty bolts; how many full boxes are packed in a working day of seven and a half hours?';
const STRESS = `# Worksheet: Stress test for layout and page breaks
Syllabus alignment: 1.1, 1.2 and 1.3 with a very long alignment line that keeps going to check that wrapping in the meta area works properly
Time allowed: 45 minutes | Total marks: 60
## Instructions
Answer every question. Show your working step by step. Supercalifragilisticexpialidociousandevenlongerwordwithoutanyspaces should still wrap.
## Part A: Long questions
${Array.from({ length: 9 }, (_, i) => `${i + 1}. ${LONG_Q} Use $\\frac{${i + 2}}{${i + 3}}$ of the total. [${(i % 5) + 1} marks]`).join('\n')}
## Part B: Multiple choice
${Array.from({ length: 6 }, (_, i) => `${i + 10}. Which is equal to $\\frac{${i + 1}}{4}$? [1 mark]\n   (A) $0.${i}5$ (B) $\\frac{${i + 2}}{8}$ (C) ${i + 1} quarters (D) none of these`).join('\n')}
## Part C: Tables and wide equations
16. Complete the frequency table. [4 marks]

| Class interval | Frequency | Midpoint | Frequency times midpoint |
|---|---|---|---|
${Array.from({ length: 12 }, (_, i) => `| ${i * 10} to ${i * 10 + 9} | ${i + 3} | ${i * 10 + 4.5} | ? |`).join('\n')}
17. Show that
$$
\\int_0^1 x^2 e^{x}\\,dx + \\int_0^1 x e^{x}\\,dx + \\int_0^1 e^{x}\\,dx = \\left[x^2 e^{x} - 2x e^{x} + 2e^{x}\\right]_0^1 + \\left[x e^{x} - e^{x}\\right]_0^1 + \\left[e^{x}\\right]_0^1
$$
[6 marks]
## Data for the class

| Student | Mark | Comment |
|---|---|---|
${Array.from({ length: 45 }, (_, i) => `| Student number ${i + 1} | ${40 + (i % 20)} | ${i % 3 ? 'Good work' : 'Needs to show more working in every question and check the units'} |`).join('\n')}
## Answer key
${Array.from({ length: 17 }, (_, i) => `${i + 1}. Step 1: Write what you know, $x = ${i}$ [M1]\n   Step 2: Use the formula $\\frac{y_2}{x_2} = \\frac{y_1}{x_1}$ and substitute [M1]\n   Answer: ${i * 3} boxes [A1]`).join('\n')}
`;

const CASES = [
  ['worksheet (stress)', 'worksheet', STRESS],
  ['lesson plan sample', 'lesson_plan', S.SAMPLE_LESSON('Integration by parts', 'Math 2')],
  ['mock exam sample', 'mock_exam', S.SAMPLE_EXAM('Integration by parts', 'Math 2')],
  ['generic homework', 'homework', S.GENERIC('Homework', 'Percentages', 'Grade 9', ['## Questions (8 questions, increasing difficulty)', '## Answer key'])],
  ['quiz with Arabic text', 'quiz', '# Quiz: Fractions\n## Choose the correct answer\n1. ما هو نصف العدد 10؟ [1 mark]\n   (A) 5 (B) 2\n## Answer key\n1. Answer: (A) [A1]'],
  ['empty document', 'worksheet', ''],
];

describe('PDF layout: no overlaps, nothing off the page, no blank pages', () => {
  for (const [name, type, text] of CASES) {
    for (const answers of [true, false]) {
      test(`${name}, ${answers ? 'teacher' : 'student'} copy`, async () => {
        const rec = {};
        const buf = await documentPdf({ contentType: type, topic: 'Topic', gradeLevel: 'Grade 11', contentText: text }, { answers, who: { name: 'Mr. Hazem Abdulwahed' }, school: 'NCST', record: rec });
        expect(buf.slice(0, 4).toString()).toBe('%PDF');
        const w = rec.writer;
        const total = w.pageCount;
        const p = problems(w.boxes, { width: w.doc.page.width, height: w.doc.page.height, margin: 56.7 });
        if (p.length) throw new Error(`${p.length} layout problems, first: ${p.slice(0, 3).join(' | ')}`);
        expect(pagesWithContent(w.boxes)).toBe(total); // no empty page
        if (!answers) expect(w.boxes.some((b) => /^Step$/.test(b.s))).toBe(false); // no answer key in the student copy
      });
    }
  }
  test('the student copy hides the small answer in each working space too', async () => {
    const text = '# Worksheet: T\n## Section A\n1. Question: What is 7 times 8? [1 mark]\n## Answer key\n1. Answer: fifty-six [1]';
    for (const answers of [true, false]) {
      const rec = {};
      await documentPdf({ contentType: 'worksheet', topic: 'T', contentText: text }, { answers, record: rec });
      expect(rec.writer.boxes.some((b) => /fifty/.test(b.s || ''))).toBe(answers);
    }
  });
  test('a long table repeats its header row on every page it covers', async () => {
    const rec = {};
    await documentPdf({ contentType: 'worksheet', topic: 'T', contentText: STRESS }, { record: rec });
    const w = rec.writer;
    const pagesWithRows = new Set(w.boxes.filter((b) => b.s === 'Student' || /^number$/.test(b.s)).map((b) => b.page));
    for (const pg of pagesWithRows) expect(w.boxes.some((b) => b.page === pg && b.s === 'Comment')).toBe(true);
  });
  test('every question stays on one page with its options', async () => {
    const rec = {};
    await documentPdf({ contentType: 'worksheet', topic: 'T', contentText: STRESS }, { answers: false, record: rec });
    const w = rec.writer;
    for (let n = 10; n <= 15; n++) {
      const q = w.boxes.find((b) => b.s === `${n}.`);
      const opt = w.boxes.filter((b) => b.s === '(D)' && b.page === q.page);
      expect(opt.length).toBeGreaterThan(0);
    }
  });
});

describe('slides PDF layout', () => {
  test('sample deck: no overlaps, nothing off the slide, no blank slides', async () => {
    const rec = {};
    await slidesPdf({ topic: 'Integration by parts', contentText: S.SAMPLE_DECK('Integration by parts', 'Math 2') }, { name: 'Dr. Sara', role: 'Teacher' }, { record: rec });
    const w = rec.writer;
    const p = problems(w.boxes, { width: 960, height: 540, margin: 24 });
    if (p.length) throw new Error(`${p.length} layout problems, first: ${p.slice(0, 3).join(' | ')}`);
    expect(pagesWithContent(w.boxes)).toBe(w.pageCount);
  });
  test('a very long example continues on the next slide instead of running off', async () => {
    const steps = Array.from({ length: 30 }, (_, i) => `Step ${i + 1}: ${LONG_Q.slice(0, 60 + (i % 4) * 20)} $\\frac{${i}}{7}$`).join('\n');
    const rec = {};
    await slidesPdf({ topic: 'Long', contentText: `# Long\n## Section 1: A\n### Example 1\nQuestion: ${LONG_Q}\n${steps}\nAnswer: 42` }, {}, { record: rec });
    const w = rec.writer;
    const p = problems(w.boxes, { width: 960, height: 540, margin: 24 });
    if (p.length) throw new Error(`${p.length} layout problems, first: ${p.slice(0, 3).join(' | ')}`);
    expect(w.pageCount).toBeGreaterThan(4);
  });
});
