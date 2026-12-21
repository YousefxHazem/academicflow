// "Ask AcademicFlow": retrieval augmented generation (RAG) over a teacher's own materials.
//  1. Split each library item and term plan into short passages (chunks).
//  2. Turn every passage into an embedding vector and store it in MongoDB with the passage.
//  3. For a question, embed the question and rank passages by cosine similarity,
//     mixed with a keyword score so exact terms like "LO2" or "Week 7" still count.
//  4. Send only the best passages to Claude, which answers from them and cites each one as [1], [2]...
// Passages are re-indexed only when their source changes. With no API key the best passages are
// still returned, so the search works offline.
const Chunk = require('../../models/Chunk');
const { Course, ContentItem } = require('../../models');
const { TEMPLATES } = require('../templates');
const claude = require('../claude');
const { embed, cosine, basicTokens } = require('./embedder');

const WHEN = /\b(when|date|dates|deadline|test|tests|quiz|quizzes|exam|exams|assessment|assessments|midterm|final)\b/i;
const MIN_SIM = 0.35; // below this a passage is not about the question
const TARGET = 900; // characters per passage
const OVERLAP = 150;

// Splits text into passages of about TARGET characters on paragraph and sentence boundaries.
// Each passage after the first starts with the end of the one before (overlap), so an idea cut
// in two is still found, and keeps the heading it sits under.
function chunkText(text, { target = TARGET, overlap = OVERLAP } = {}) {
  const paras = String(text || '').replace(/\r/g, '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const pieces = []; // [heading, text]
  let heading = '';
  for (const p of paras) {
    const h = p.match(/^#{1,4}\s+(.+)$/);
    if (h && !p.includes('\n')) { heading = h[1].trim(); pieces.push([heading, p]); continue; }
    if (p.length <= target) { pieces.push([heading, p]); continue; }
    let rest = p;
    while (rest.length > target) {
      let cut = Math.max(rest.lastIndexOf('. ', target), rest.lastIndexOf('\n', target));
      if (cut < target / 3) cut = rest.lastIndexOf(' ', target);
      if (cut <= 0) cut = target;
      pieces.push([heading, rest.slice(0, cut + 1).trim()]);
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) pieces.push([heading, rest]);
  }
  const out = [];
  let cur = '';
  for (const [hd, piece] of pieces) {
    if (cur && cur.length + piece.length + 2 > target) {
      out.push(cur.trim());
      let tail = cur.slice(-overlap);
      tail = tail.slice(tail.indexOf(' ') + 1);
      cur = `${hd && !piece.startsWith('#') ? `${hd}\n` : ''}...${tail}\n\n`;
    }
    cur += `${piece}\n\n`;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// Everything a teacher can ask about: saved library items and their term plans.
async function sourcesFor(userId) {
  const items = await ContentItem.find({ user: userId, savedToLibrary: true }).select('contentType topic gradeLevel contentText updatedAt').lean();
  const courses = await Course.find({ teacher: userId }).lean();
  const out = items.map((it) => ({
    kind: 'library', source: it._id, version: String(new Date(it.updatedAt).getTime()),
    title: `${TEMPLATES[it.contentType]?.label || it.contentType}: ${it.topic}`,
    link: `/teacher/library/${it._id}`, parts: [{ text: it.contentText }],
  }));
  for (const c of courses) {
    const name = `${c.code ? `${c.code} ` : ''}${c.name}`;
    const parts = [];
    if (c.specText) parts.push({ text: `## Course description\n\n${c.specText}` });
    // One short passage with every test, quiz and exam and its date, so questions like
    // "When is the next test?" find the whole schedule in one place, with the topics each one covers.
    let from = 1;
    const tests = [];
    for (const w of c.weeks || []) {
      for (const a of w.assessments || []) {
        const topics = (c.weeks || []).filter((x) => x.n >= from && x.n <= w.n && !x.revision && x.topic).map((x) => x.topic);
        tests.push(`- ${a.title || a.kind}: week ${w.n}${a.date ? `, ${a.date}` : w.start ? `, week of ${w.start}` : ''}${topics.length ? `. Covers: ${topics.join('; ')}` : ''}`);
      }
      if ((w.assessments || []).length) from = w.n + 1;
    }
    if (tests.length) parts.push({ text: `## Dates of tests, quizzes and exams\n\n${tests.join('\n')}`, schedule: true });
    for (const w of c.weeks || []) {
      const lines = [`## Week ${w.n}${w.topic ? `: ${w.topic}` : ''}${w.revision ? ' (revision)' : ''}`];
      if (w.start) lines.push(`Starts ${w.start}${w.end ? `, ends ${w.end}` : ''}.`);
      if (w.outcomes?.length) lines.push(`Learning outcomes: ${w.outcomes.join('; ')}`);
      if (w.assessments?.length) lines.push(`Assessments: ${w.assessments.map((a) => `${a.title || a.kind}${a.date ? ` on ${a.date}` : ''}`).join('; ')}`);
      if (w.notes) lines.push(`Notes: ${w.notes}`);
      if (w.lessonPlan?.text) lines.push(`Lesson plan:\n${w.lessonPlan.text}`);
      parts.push({ text: lines.join('\n'), week: w.n });
    }
    out.push({ kind: 'course', source: c._id, version: String(new Date(c.updatedAt).getTime()), title: `Term plan: ${name}`, link: `/teacher/courses/${c._id}`, parts });
  }
  return out;
}

// Brings the teacher's passages up to date. Returns how many sources were (re)indexed.
async function refreshIndex(userId) {
  const sources = await sourcesFor(userId);
  const have = await Chunk.aggregate([{ $match: { user: userId } }, { $group: { _id: '$source', v: { $first: '$sourceVersion' }, vec: { $max: { $size: { $ifNull: ['$embedding', []] } } } } }]);
  const known = new Map(have.map((h) => [String(h._id), h]));
  const live = new Set(sources.map((s) => String(s.source)));
  const gone = [...known.keys()].filter((id) => !live.has(id));
  if (gone.length) await Chunk.deleteMany({ user: userId, source: { $in: gone } });

  const probe = await embed(['probe']);
  const wantVectors = Boolean(probe);
  let n = 0;
  for (const s of sources) {
    const k = known.get(String(s.source));
    if (k && k.v === s.version && (k.vec > 0) === wantVectors) continue;
    const pieces = s.parts.flatMap((p) => chunkText(p.text).map((text) => ({ text, week: p.week, schedule: p.schedule })));
    const vecs = await embed(pieces.map((p) => `${s.title}\n${p.text}`));
    await Chunk.deleteMany({ user: userId, source: s.source });
    if (pieces.length) {
      await Chunk.insertMany(pieces.map((p, i) => ({
        user: userId, kind: s.kind, source: s.source, sourceVersion: s.version, title: s.title, link: s.link,
        week: p.week, schedule: Boolean(p.schedule), text: p.text, embedding: vecs ? Array.from(vecs[i]) : undefined,
      })));
    }
    n += 1;
  }
  return n;
}

// Keyword score in the style of BM25: rare words that appear in a passage count for more.
const STOP = new Set('the a an and or of to in on for is are was were be by with as at from this that it its what which who how when where do does did can i my me we our you your about week'.split(' '));
const terms = (t) => basicTokens(t).filter((w) => w.length > 1 && !STOP.has(w));
function keywordScores(question, chunks) {
  const q = [...new Set(terms(question))];
  if (!q.length) return chunks.map(() => 0);
  const docs = chunks.map((c) => terms(`${c.title} ${c.text}`));
  const avg = docs.reduce((s, d) => s + d.length, 0) / (docs.length || 1);
  const df = new Map(q.map((w) => [w, docs.filter((d) => d.includes(w)).length]));
  return docs.map((d) => q.reduce((s, w) => {
    const f = d.filter((x) => x === w).length;
    if (!f) return s;
    const idf = Math.log(1 + (docs.length - df.get(w) + 0.5) / (df.get(w) + 0.5));
    return s + idf * ((f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (d.length / avg))));
  }, 0));
}

// The k passages that best match the question.
async function search(userId, question, { k = 8 } = {}) {
  await refreshIndex(userId);
  const chunks = await Chunk.find({ user: userId }).lean();
  if (!chunks.length) return { results: [], method: 'none' };
  const kw = keywordScores(question, chunks);
  const kwMax = Math.max(...kw, 0) || 1;
  const [qv] = (await embed([question])) || [];
  const scored = chunks.map((c, i) => {
    c.kw = kw[i];
    const sim = qv && c.embedding?.length ? cosine(qv, c.embedding) : 0;
    const key = kw[i] / kwMax;
    return { ...c, sim, score: qv ? 0.6 * sim + 0.4 * key : key };
  })
    // Drop passages that only look a little alike and share no words with the question.
    .filter((c) => (qv ? c.sim >= MIN_SIM || c.kw > 0 : c.score > 0))
    .sort((a, b) => b.score - a.score);

  // Keep the list varied: at most 3 passages from one source.
  const per = new Map(), seen = new Set(), results = [];
  for (const c of scored) {
    const id = String(c.source);
    if ((per.get(id) || 0) >= 3 || seen.has(c.text)) continue;
    seen.add(c.text);
    per.set(id, (per.get(id) || 0) + 1);
    results.push(c);
    if (results.length === k) break;
  }
  // Questions about dates and assessments always get each course's test schedule (query routing),
  // because a short list of dates is hard to find by meaning alone.
  if (WHEN.test(question)) {
    const schedules = scored.length ? chunks.filter((c) => c.schedule) : [];
    for (const sc of schedules.slice(0, 3)) {
      if (results.some((r) => String(r._id) === String(sc._id))) continue;
      const hit = scored.find((c) => String(c._id) === String(sc._id)) || { ...sc, sim: 0, score: 0 };
      if (results.length >= k) results.pop();
      results.unshift(hit);
    }
  }
  return { results, method: qv ? 'vector' : 'keyword' };
}

const PROMPT = (question, passages, today = new Date().toISOString().slice(0, 10)) => `You are AcademicFlow's assistant for a school teacher. Today is ${today}. Answer the teacher's question using ONLY the numbered passages below, which come from the teacher's own term plans and saved teaching materials.

Rules:
- Cite every fact with the number of the passage it came from, like [1] or [2][4].
- If the passages don't contain the answer, say so plainly in one sentence and suggest what the teacher could add. Do not use outside knowledge to fill gaps.
- Be brief and practical: a short paragraph or a few bullet points.
- Write in the same language as the question.

${passages.map((p, i) => `[${i + 1}] ${p.title}${p.week ? ` (week ${p.week})` : ''}\n${p.text}`).join('\n\n')}

Question: ${question}`;

async function ask(userId, question) {
  const { results, method } = await search(userId, question);
  const sources = results.map((r, i) => ({
    n: i + 1, title: r.title, kind: r.kind, link: r.link, week: r.week,
    text: r.text, score: Number(r.score.toFixed(3)),
  }));
  if (!results.length) {
    return { answer: null, mode: 'empty', method, sources };
  }
  let answer = null;
  if (claude.isLive()) answer = (await claude.complete(PROMPT(question, results), [], { maxTokens: 900 }))?.trim() || null;
  return { answer, mode: answer ? 'ai' : 'passages', method, sources };
}

module.exports = { chunkText, refreshIndex, search, ask, keywordScores, PROMPT };
