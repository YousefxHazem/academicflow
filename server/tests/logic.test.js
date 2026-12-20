// Pure logic: dates, document reading, maths converters, plan import, deck building.
// No database or network; every function is called directly with edge cases.
const { describe, test } = require('node:test');
const { expect } = require('./expect');
const { DOMParser } = require('@xmldom/xmldom');

const wellFormed = (xml) => {
  const errors = [];
  new DOMParser({ onError: (level, msg) => { if (level !== 'warning') errors.push(msg); } }).parseFromString(xml, 'text/xml');
  return errors;
};

describe('week dates around the school calendar', () => {
  const { assignDates, addDays, weekStart, weekday, schoolDays } = require('../src/services/planning');
  test('date helpers', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(weekday('2026-11-08')).toBe(0); // Sunday
    expect(weekStart('2026-11-12')).toBe('2026-11-08');
    expect(weekStart('2026-11-14')).toBe('2026-11-08'); // Saturday belongs to the week that started on Sunday
  });
  test('no term start leaves weeks unchanged', () => {
    const w = assignDates([{ n: 1 }], {});
    expect(w[0].start).toBeUndefined();
  });
  test('term starting mid-week starts week 1 on that Sunday', () => {
    const w = assignDates([{ n: 1 }, { n: 2 }], { termStart: '2026-09-09' });
    expect(w[0].start).toBe('2026-09-06'); expect(w[0].end).toBe('2026-09-10'); expect(w[1].start).toBe('2026-09-13');
  });
  test('a part-holiday week is still a teaching week; a full-holiday week is skipped', () => {
    const hol = [{ start: '2026-12-16', end: '2026-12-17' }, { start: '2026-12-20', end: '2026-12-31' }];
    const w = assignDates([{ n: 1 }, { n: 2 }, { n: 3 }], { termStart: '2026-12-13', holidays: hol });
    expect(w.map((x) => x.start).join()).toBe('2026-12-13,2027-01-03,2027-01-10');
    expect(schoolDays('2026-12-13', hol).length).toBe(3); // Sun, Mon, Tue
  });
  test('a week with its own date keeps it and the next weeks follow it', () => {
    const w = assignDates([{ n: 1, start: '2026-10-04' }, { n: 2 }], { termStart: '2026-09-06' });
    expect(w[0].start).toBe('2026-10-04'); expect(w[1].start).toBe('2026-10-11');
  });
  test('weeks are sorted by number', () => {
    const w = assignDates([{ n: 3 }, { n: 1 }, { n: 2 }], { termStart: '2026-09-06' });
    expect(w.map((x) => x.n).join()).toBe('1,2,3');
  });
});

describe('leave counts school days only', () => {
  const { schoolDays } = require('../src/models/LeaveRequest');
  const D = (s) => new Date(`${s}T00:00:00Z`);
  test('Sunday to Thursday is 5 days', () => expect(schoolDays(D('2026-11-08'), D('2026-11-12'))).toBe(5));
  test('Thursday to Sunday skips Friday and Saturday', () => expect(schoolDays(D('2026-11-12'), D('2026-11-15'))).toBe(2));
  test('a weekend only is 0 days', () => expect(schoolDays(D('2026-11-13'), D('2026-11-14'))).toBe(0));
  test('one day', () => expect(schoolDays(D('2026-11-09'), D('2026-11-09'))).toBe(1));
});

describe('reading the AI text into documents', () => {
  const { parse, runs, tidy, answerRole, MARKS } = require('../src/services/doc/model');
  test('em dashes are removed', () => {
    expect(tidy('Step one — then two').includes('—')).toBe(false);
    expect(tidy('a—b')).toBe('a, b');
  });
  test('currency is not maths, $1$ is', () => {
    expect(runs('It costs $5 or $10').every((r) => r.math == null)).toBe(true);
    expect(runs('Answer: $1$').some((r) => r.math === '1')).toBe(true);
    expect(runs('Find $\\frac{1}{2}$ of **20**').map((r) => (r.math != null ? 'M' : r.bold ? 'B' : 'T')).join('')).toBe('TMTB');
  });
  test('structure: title, meta, sections, questions with options, owned table, display maths, answer key', () => {
    const d = parse(`# Quiz: Fractions
Syllabus alignment: 1.1
Time allowed: 20 minutes
## Section A
1. Which is bigger? [1 mark]
   (A) 1/2 (B) 1/3
2. Fill the table. [2 marks]

| x | y |
|---|---|
| 1 | 2 |
3. Show that
$$
\\frac{1}{2} + \\frac{1}{4} = \\frac{3}{4}
$$
## Answer key
1. Answer: (A) [A1]`, { contentType: 'quiz' });
    expect(d.title).toBe('Quiz: Fractions');
    expect(d.meta.length).toBe(2);
    expect(d.studentSheet).toBe(true);
    const items = d.blocks.filter((b) => b.type === 'item');
    expect(items.length).toBe(4);
    expect(items[0].parts.length).toBe(1);
    expect(items[1].parts[0].type).toBe('table');
    expect(items[2].parts[0].type).toBe('math');
    expect(items[2].parts[0].tex.includes('\\frac{3}{4}')).toBe(true);
    expect(items[3].answer).toBe(true);
    expect(items[0].answer).toBe(false);
  });
  test('answer roles and mark notes', () => {
    expect(answerRole('Step 2: divide')).toBe('step');
    expect(answerRole('Answer: 6')).toBe('final');
    expect(answerRole('Final answer: 6')).toBe('final');
    expect(('x [M1] y [2 marks] z [1] (A1)'.match(MARKS) || []).length).toBe(4);
  });
  test('empty and odd input never throws', () => {
    for (const t of ['', '#', '##', '| |', '1.', '$$', '$x', '- ', '### only', '\n\n\n']) parse(t, { contentType: 'worksheet' });
  });
});

describe('maths converters', () => {
  const { tex, mathToText } = require('../src/utils/mathText');
  const { toOmml, wordInline, inlineMath } = require('../src/utils/omml');
  const { texSvg } = require('../src/services/doc/mathSvg');
  const SAMPLES = ['\\frac{d}{dx}[c \\cdot f(x)] = c \\cdot f\'(x)', '\\int_0^1 x^2 e^{x}\\,dx', 'A = P\\left(1 + \\frac{r}{100n}\\right)^{nt}', '\\sqrt[3]{x^2+1}',
    '\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}', '\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1', '\\vec{v} \\cdot \\hat{u}', 'x_{n+1}', 'P(A \\cap B)', '\\text{speed} = \\frac{\\text{distance}}{\\text{time}}',
    '\\left[ x \\right]_0^1', '{', '}', '\\frac{1}', '^2', '\\unknowncommand{x}', '', '\\left( x', 'a_b^c', '\\%'];
  test('plain-text fallback for every sample', () => { for (const s of SAMPLES) { const o = tex(s); expect(typeof o).toBe('string'); } });
  test('readable fallback text', () => {
    expect(mathToText('$\\frac{1}{2}$')).toBe('1/2');
    expect(mathToText('$x^2$')).toBe('x²');
    expect(mathToText('$\\int_0^1 f$')).toBe('∫₀¹ f');
  });
  test('PowerPoint and Word equations are well-formed XML for every sample', () => {
    const ns = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    for (const s of SAMPLES) {
      expect(wellFormed(`<r ${ns}>${inlineMath(s, {})}</r>`).length).toBe(0);
      expect(wellFormed(`<r ${ns}>${wordInline(s, {})}</r>`).length).toBe(0);
    }
  });
  test('fractions become stacked fractions', () => {
    expect(toOmml('\\frac{1}{2}')).toMatch(/<m:f>.*<m:num>.*<m:den>/);
    expect(toOmml('\\int_0^1 x\\,dx')).toMatch(/<m:nary>/);
  });
  test('PDF maths: good TeX renders, broken TeX falls back without throwing', () => {
    expect(texSvg('\\frac{1}{2}', { size: 12 }).ok).toBe(true);
    const bad = texSvg('\\frac{1}{', { size: 12 });
    expect(typeof bad.ok).toBe('boolean');
    const m = texSvg('x^2', { size: 12 });
    expect(m.w).toBeGreaterThan(0); expect(m.h).toBeGreaterThan(0);
    expect(/ width="[\d.]+"/.test(m.svg)).toBe(true); // sized in points, so it is drawn exactly as measured
  });
});

describe('term plan import (offline reader)', () => {
  const { parseJson, normalise } = require('../src/services/planImport');
  test('JSON inside other text is found', () => {
    expect(parseJson('Here you go:\n{"weeks":[{"n":1,"topic":"A"}]}\nThanks').weeks.length).toBe(1);
  });
  test('broken JSON gives a clear error', async () => {
    let msg = '';
    try { parseJson('no json here'); } catch (e) { msg = e.message; }
    expect(msg).toMatch(/Could not read a term plan/);
  });
  test('normalise drops empty weeks, cleans kinds and dates, caps sizes', () => {
    const p = normalise({ weeks: [{ n: 1, topic: 'A', assessments: [{ kind: 'weird', title: 'Q', date: '12/11/2026' }] }, { n: 2, topic: '' }, { n: 3, topic: 'C', start: 'bad' }] });
    expect(p.weeks.length).toBe(2);
    expect(p.weeks[0].assessments[0].kind).toBe('quiz');
    expect(p.weeks[0].assessments[0].date).toBeUndefined();
    expect(p.weeks[1].start).toBeUndefined();
  });
});

describe('presentation deck', () => {
  const { parseDeck, buildDeck } = require('../src/services/deck');
  const { SAMPLE_DECK } = require('../src/services/samples');
  test('sample deck parses into every part', () => {
    const d = parseDeck(SAMPLE_DECK('Integration by parts', 'Math 2'));
    expect(d.outcomes.length).toBe(3);
    expect(d.keywords.length).toBeGreaterThan(2);
    expect(d.sections.length).toBe(2);
    expect(d.sections[0].blocks.some((b) => b.kind === 'yourturn')).toBe(true);
    expect(d.worksheet.length).toBe(4);
    expect(d.outcomes.every((o) => /^Understand/.test(o))).toBe(true);
  });
  test('a very long solution spills onto continued slides and every slide is valid XML', async () => {
    const steps = Array.from({ length: 22 }, (_, i) => `Step ${i + 1}: work out part ${i + 1} with $\\frac{${i}}{2}$`).join('\n');
    const text = `# Long\n## Learning outcomes\n- Understand x\n## Section 1: A\n### Example 1\nQuestion: Do it\n${steps}\nAnswer: done\n`;
    const buf = await buildDeck({ topic: 'Long', contentText: text }, { name: 'T' });
    const zip = await require('jszip').loadAsync(buf);
    const slides = Object.keys(zip.files).filter((f) => /slides\/slide\d+\.xml$/.test(f));
    expect(slides.length).toBeGreaterThan(4); // title, outcomes, example + continuations, thank you
    for (const f of slides) {
      const xml = await zip.file(f).async('string');
      expect(wellFormed(xml).length).toBe(0);
      expect(xml.includes('⟦')).toBe(false);
    }
  });
  test('empty presentation text still builds a deck', async () => {
    const buf = await buildDeck({ topic: 'Empty', contentText: '' }, {});
    expect(buf.slice(0, 2).toString()).toBe('PK');
  });
});
