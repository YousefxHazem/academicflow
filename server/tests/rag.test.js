// Ask AcademicFlow (RAG): passages, embeddings, search and the answer with sources.
const { describe, test, before, after, mock } = require('node:test');
const { expect } = require('./expect');
const request = require('supertest');
const { start, stop } = require('./setup');
const { chunkText, keywordScores, PROMPT } = require('../src/services/rag');
const embedder = require('../src/services/rag/embedder');

let app, M, teacher, admin, hasModel;
const login = async (email) => `Bearer ${(await request(app).post('/api/auth/login').send({ email, password: 'Password123!' })).body.token}`;

before(async () => {
  await start();
  app = require('../src/app');
  M = require('../src/models');
  await require('../src/seedData').seedDatabase({ log: () => {} });
  teacher = await login('teacher.asu@academicflow.bh');
  admin = await login('admin.asu@academicflow.bh');
  hasModel = await embedder.available();
});
after(stop);

describe('passages', () => {
  test('long text is split into overlapping passages of about 900 characters', () => {
    const text = `# Lesson\n\n## Main\n\n${'Integration by parts uses u and dv. '.repeat(80)}\n\n## Plenary\n\nExit ticket.`;
    const parts = chunkText(text);
    expect(parts.length).toBeGreaterThan(2);
    for (const p of parts) expect(p.length).toBeLessThan(1300);
    expect(parts[1].startsWith('Main')).toBe(true); // keeps the heading it sits under
    expect(parts.at(-1)).toMatch(/Exit ticket/);
  });
  test('short text stays one passage, empty text gives none', () => {
    expect(chunkText('One short note.').join('|')).toBe('One short note.');
    expect(chunkText('').length).toBe(0);
  });
  test('keyword score favours passages with the rare words of the question', () => {
    const s = keywordScores('LO2 probability', [{ title: 'a', text: 'LO2 probability with tree diagrams' }, { title: 'b', text: 'pie charts and scatter diagrams' }]);
    expect(s[0]).toBeGreaterThan(s[1]);
    expect(s[1]).toBe(0);
  });
});

describe('embeddings', () => {
  test('similar meanings are closer than different ones', async (t) => {
    if (!hasModel) return t.skip('embedding model could not be downloaded here');
    const [a, b, c] = await embedder.embed(['How do I integrate a product of two functions?', 'integration by parts', 'photosynthesis in green plants']);
    expect(a.length).toBe(256);
    expect(embedder.cosine(a, b)).toBeGreaterThan(embedder.cosine(a, c));
    expect(Math.abs(embedder.cosine(a, a) - 1)).toBeLessThan(1e-5); // unit length
  });
});

describe('POST /api/ask', () => {
  test('only teachers can ask, and the question is checked', async () => {
    await request(app).post('/api/ask').send({ question: 'anything' }).expect(401);
    await request(app).post('/api/ask').set('Authorization', admin).send({ question: 'anything' }).expect(403);
    await request(app).post('/api/ask').set('Authorization', teacher).send({ question: 'x' }).expect(400);
  });
  test('without a key it returns the best passages from the teacher\'s own term plan', async () => {
    const r = await request(app).post('/api/ask').set('Authorization', teacher).send({ question: 'When is the integration by parts week?' }).expect(200);
    expect(r.body.mode).toBe('passages');
    expect(r.body.method).toBe(hasModel ? 'vector' : 'keyword');
    expect(r.body.sources.length).toBeGreaterThan(0);
    expect(r.body.sources.length).toBeLessThan(9);
    const top = r.body.sources.slice(0, 3).map((s) => s.text).join(' ');
    expect(top).toMatch(/integration by parts/i);
    expect(r.body.sources[0].link).toMatch(/^\/teacher\/(courses|library)\//);
    const chunks = await M.Chunk.countDocuments();
    expect(chunks).toBeGreaterThan(10);
  });
  test('passages are only re-made when a source changes', async () => {
    const before = await M.Chunk.findOne().sort({ createdAt: 1 }).lean();
    await request(app).post('/api/ask').set('Authorization', teacher).send({ question: 'revision weeks' }).expect(200);
    expect(Boolean(await M.Chunk.exists({ _id: before._id }))).toBe(true);
  });
  test('a teacher never sees another teacher\'s passages', async () => {
    const me = await M.User.findOne({ email: 'teacher.asu@academicflow.bh' });
    const r = await request(app).post('/api/ask').set('Authorization', teacher).send({ question: 'probability tree diagrams LO2' }).expect(200);
    const mine = new Set((await M.Chunk.find({ user: me._id }).distinct('source')).map(String));
    for (const s of r.body.sources) expect(mine.has(s.link.split('/').pop())).toBe(true);
  });
  test('a question about dates always includes the course test schedule', async () => {
    const r = await request(app).post('/api/ask').set('Authorization', teacher).send({ question: 'When is the next quiz?' }).expect(200);
    const sched = r.body.sources.find((s) => /Dates of tests, quizzes and exams/.test(s.text));
    expect(Boolean(sched)).toBe(true);
    expect(sched.text).toMatch(/Covers: /);
  });
  test('a question unrelated to the materials finds nothing', async () => {
    const r = await request(app).post('/api/ask').set('Authorization', teacher).send({ question: 'zebra xylophone quasar' }).expect(200);
    expect(r.body.mode).toBe('empty');
  });
  test('with a key, Claude answers from the numbered passages only', async () => {
    const claude = require('../src/services/claude');
    let sent = '';
    mock.method(claude, 'isLive', () => true);
    mock.method(claude, 'complete', async (prompt) => { sent = prompt; return 'Integration by parts is taught in week 9 [1].'; });
    const r = await request(app).post('/api/ask').set('Authorization', teacher).send({ question: 'When do I teach integration by parts?' }).expect(200);
    mock.restoreAll();
    expect(r.body.mode).toBe('ai');
    expect(r.body.answer).toMatch(/\[1\]/);
    expect(sent).toMatch(/ONLY the numbered passages/);
    expect(sent).toMatch(/\[1\] /);
    expect(sent).toMatch(/Question: When do I teach integration by parts\?/);
  });
  test('the prompt tells the model today\'s date and to admit missing answers', () => {
    const p = PROMPT('q?', [{ title: 'T', text: 'x' }], '2026-12-21');
    expect(p).toMatch(/Today is 2026-12-21/);
    expect(p).toMatch(/don't contain the answer/);
  });
});
