// Reads a scheme of work, unit descriptor or term plan (PDF, or text taken from a Word file) and
// turns it into weeks the teacher can check before saving. Uses Claude or Gemini when a key is set;
// offline it reads simple "Week 3: topic" lines from text, or returns a clearly marked sample.
const claude = require('./claude');

const PROMPT = (text, hint) => `You are helping a teacher set up a term plan in a school planning app.
${text ? `Here is the text of the teacher's document:\n--- DOCUMENT ---\n${text.slice(0, 60000)}\n--- END ---` : 'The teacher\'s document is attached as a PDF.'}
${hint ? `Notes from the teacher: ${hint}\n` : ''}
Read it and return ONLY a JSON object (no Markdown, no commentary) in exactly this shape:
{
  "course": { "code": "<course code or empty>", "name": "<course name>", "gradeLevel": "<grade, year or level or empty>" },
  "weeks": [
    { "n": 1, "start": "<YYYY-MM-DD if the document gives the week's date, otherwise null>", "topic": "<topic taught that week>",
      "outcomes": ["<learning outcome or assessment criterion for that week, with its code if given>"],
      "assessments": [{ "kind": "quiz | test | exam | assignment | project", "title": "<for example Quiz 2>", "date": "<YYYY-MM-DD or null>" }],
      "revision": false }
  ],
  "summary": "<two or three sentences describing the course and its main learning outcomes>"
}
Rules:
- One entry per teaching week, in order. Keep the week numbers used in the document.
- Copy topics and outcomes from the document; do not invent topics that are not there.
- Mark weeks that are only revision with "revision": true.
- Use an empty list when a week has no outcomes or assessments.`;

// Pulls the first JSON object out of the model's answer.
function parseJson(text) {
  const s = String(text || '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw Object.assign(new Error('Could not read a term plan from this file. Try a clearer copy, or add the weeks by hand.'), { status: 422 });
  try { return JSON.parse(s.slice(a, b + 1)); } catch {
    throw Object.assign(new Error('Could not read a term plan from this file. Try a clearer copy, or add the weeks by hand.'), { status: 422 });
  }
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
function normalise(plan) {
  const weeks = (Array.isArray(plan.weeks) ? plan.weeks : []).map((w, i) => ({
    n: Number(w.n) || i + 1,
    start: DAY.test(w.start || '') ? w.start : undefined,
    topic: String(w.topic || '').slice(0, 300),
    outcomes: (Array.isArray(w.outcomes) ? w.outcomes : []).map((o) => String(o).slice(0, 400)).filter(Boolean).slice(0, 8),
    assessments: (Array.isArray(w.assessments) ? w.assessments : []).map((a) => ({
      kind: ['quiz', 'test', 'exam', 'assignment', 'project'].includes(a.kind) ? a.kind : 'quiz',
      title: String(a.title || '').slice(0, 120), date: DAY.test(a.date || '') ? a.date : undefined,
    })).slice(0, 4),
    revision: Boolean(w.revision),
  })).filter((w) => w.topic || w.assessments.length).slice(0, 52);
  return { course: plan.course || {}, weeks, summary: String(plan.summary || '').slice(0, 2000) };
}

// Offline: "Week 3 - Compound interest" style lines.
function readLines(text) {
  const weeks = [];
  for (const raw of String(text).split(/\n/)) {
    const m = /^\s*(?:w(?:ee)?k|week)\s*(\d{1,2})\s*[:.)\-–\t ]+\s*(.{3,})$/i.exec(raw.trim());
    if (!m) continue;
    const topic = m[2].replace(/\s{2,}/g, ' ').trim();
    const assess = /(quiz|test|exam)\s*\d*/i.exec(topic);
    weeks.push({ n: Number(m[1]), topic, outcomes: [], assessments: assess ? [{ kind: assess[1].toLowerCase(), title: assess[0] }] : [], revision: /revision/i.test(topic) });
  }
  return weeks;
}

const SAMPLE = {
  course: { code: '', name: '', gradeLevel: '' },
  weeks: [
    ['Fractions, decimals and percentages', ['1.1 Convert between fractions, decimals and percentages']],
    ['Simple interest', ['1.2 Calculate simple interest']],
    ['Compound interest', ['1.2 Calculate compound interest'], [{ kind: 'quiz', title: 'Quiz 1' }]],
    ['Percentage change', ['1.2 Calculate percentage increase and decrease']],
    ['Direct and inverse proportion', ['1.3 Use direct and inverse variation'], [{ kind: 'test', title: 'Test 1' }]],
    ['Combined events', ['2.1 Find probabilities of combined events']],
    ['Two-way tables', ['2.2 Use two-way tables']],
    ['Venn diagrams', ['2.2 Use Venn diagrams'], [{ kind: 'quiz', title: 'Quiz 2' }]],
  ].map(([topic, outcomes, assessments = []], i) => ({ n: i + 1, topic, outcomes, assessments, revision: false })),
  summary: 'Sample plan shown because AcademicFlow is in offline mode. Add a Claude key to read your own file.',
};

async function readPlan({ text, pdf, fileName, hint }) {
  const answer = await claude.complete(PROMPT(text, hint), pdf ? [{ buffer: pdf, title: fileName || 'Term plan' }] : null);
  if (answer) return { ...normalise(parseJson(answer)), source: 'ai' };
  const weeks = text ? readLines(text) : [];
  if (weeks.length) return { course: {}, weeks, summary: '', source: 'offline-lines' };
  return { ...normalise(SAMPLE), source: 'offline-sample' };
}

module.exports = { readPlan, parseJson, normalise };
