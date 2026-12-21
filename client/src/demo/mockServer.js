// In-browser mock of the AcademicFlow API, used only for the single-file clickable demo.
// It replays real data captured from the running system and simulates every write.
import F from './fixtures.json';
import { SAMPLE_LESSON, SAMPLE_EXAM, GENERIC } from './samples';

const clone = (x) => JSON.parse(JSON.stringify(x));
const S = {
  users: F.users,
  school: clone(F.school.school),
  teachers: clone(F.teachers),
  attendance: clone(F.attendance),
  leaves: clone(F.leaves),
  problems: clone(F.problems),
  resources: clone(F.resources),
  content: [],
};
const me = () => { try { return S.users[localStorage.getItem('af_token')] || null; } catch { return null; } };
const id = () => Math.random().toString(16).slice(2, 10) + Date.now().toString(16);
const nowISO = () => new Date().toISOString();
const bhDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bahrain' }).format(d);
const bhTime = (d = new Date()) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bahrain', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const R = (status, data) => ({ status, data });
const err = (status, error, details) => R(status, { error, details });
const days = (l) => Math.round((new Date(l.endDate) - new Date(l.startDate)) / 86400000) + 1;
const toRad = (d) => (d * Math.PI) / 180;
const hav = (a, b, c, d) => { const x = Math.sin(toRad(c - a) / 2) ** 2 + Math.cos(toRad(a)) * Math.cos(toRad(c)) * Math.sin(toRad(d - b) / 2) ** 2; return 2 * 6371000 * Math.asin(Math.sqrt(x)); };
const teacherRef = (u) => ({ _id: u._id, name: u.name, email: u.email, subject: u.subject });

// Seed one saved item so the library is not empty.
S.content.push({ _id: id(), contentType: 'lesson_plan', topic: 'Integration by parts', gradeLevel: 'Math 2', syllabusFileName: 'Math2_Syllabus.pdf', syllabusPath: 's1',
  contentText: SAMPLE_LESSON('Integration by parts', 'Math 2'), model: 'claude-haiku-4-5', savedToLibrary: true, createdAt: new Date(Date.now() - 86400000 * 2).toISOString() });

function generateText(type, topic, grade) {
  const t = F.contentTypes.types.find((x) => x.key === type);
  if (type === 'lesson_plan') return SAMPLE_LESSON(topic, grade);
  if (/exam/.test(type)) return SAMPLE_EXAM(topic, grade).replace('# Mock Exam', `# ${t.label}`);
  const secs = {
    worksheet: ['## Instructions', '## Section A: Recall', '## Section B: Application', '## Section C: Challenge', '## Answer key'],
    classwork: ['## Warm-up', '## Guided practice', '## Independent practice', '## Exit ticket', '## Answer key'],
    homework: ['## Instructions', '## Questions', '## Answer key'],
    presentation_outline: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `## Slide ${n}: ${['Title', 'Why it matters', 'Key idea', 'Worked example', 'Common mistakes', 'Practice', 'Real-life link', 'Summary'][n - 1]}`),
  }[type];
  return GENERIC(t.label, topic, grade, secs);
}

function handle(method, path, body) {
  const [p, qs] = path.split('?');
  const q = Object.fromEntries(new URLSearchParams(qs || ''));
  const u = me();
  const m = (re) => re.exec(p);
  let x;

  if (method === 'POST' && p === '/auth/login') {
    const user = Object.values(S.users).find((v) => v.email === (body.email || '').toLowerCase());
    if (!user || body.password !== 'Password123!') return err(401, 'Incorrect email or password');
    return R(200, { token: user.role, user });
  }
  if (!u) return err(401, 'Missing token');
  if (p === '/auth/me') return R(200, { user: u });

  // ---------- content ----------
  if (p === '/content/types') return R(200, { ...F.contentTypes, live: true });
  if (p === '/content/syllabi') {
    const seen = {};
    S.content.forEach((c) => { if (c.syllabusPath && !seen[c.syllabusPath]) seen[c.syllabusPath] = { id: c.syllabusPath, fileName: c.syllabusFileName, lastUsed: c.createdAt }; });
    return R(200, { syllabi: Object.values(seen) });
  }
  if (method === 'GET' && p === '/content') return R(200, { items: S.content.filter((c) => q.saved !== 'true' || c.savedToLibrary).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
  if ((x = m(/^\/content\/([^/]+)\/export$/))) {
    const c = S.content.find((i) => i._id === x[1]);
    return R(200, { __file: c.contentText, name: `${c.topic.replace(/\W+/g, '_')}.md` });
  }
  if ((x = m(/^\/content\/([^/]+)$/))) {
    const i = S.content.findIndex((c) => c._id === x[1]);
    if (i < 0) return err(404, 'Content not found');
    if (method === 'PATCH') Object.assign(S.content[i], body);
    if (method === 'DELETE') { S.content.splice(i, 1); return R(204, null); }
    return R(200, { item: S.content[i] });
  }

  // ---------- attendance ----------
  if (p === '/attendance/me') return R(200, { records: S.attendance.filter((r) => r.user._id === u._id).sort((a, b) => b.date.localeCompare(a.date)) });
  if ((x = m(/^\/attendance\/(clockin|clockout)$/))) {
    const d = hav(body.lat, body.lng, S.school.gpsLatitude, S.school.gpsLongitude);
    if (d > S.school.gpsRadiusMetres) return err(403, `You are ${Math.round(d)} m from the school gate. Clock-in is allowed within ${S.school.gpsRadiusMetres} m.`);
    const date = bhDate();
    let r = S.attendance.find((a) => a.user._id === u._id && a.date === date);
    if (x[1] === 'clockin') {
      if (r?.clockIn) return err(409, 'You have already clocked in today');
      if (!r) { r = { _id: id(), user: teacherRef(u), date, overrides: [] }; S.attendance.push(r); }
      Object.assign(r, { clockIn: nowISO(), clockInDistanceMetres: Math.round(d), gpsVerified: true, status: bhTime() > S.school.dayStartTime ? 'late' : 'present' });
      return R(201, { record: r, message: `Clock-in confirmed at ${bhTime()}` });
    }
    if (!r?.clockIn) return err(400, 'You have not clocked in today');
    if (r.clockOut) return err(409, 'You have already clocked out today');
    Object.assign(r, { clockOut: nowISO(), clockOutDistanceMetres: Math.round(d) });
    return R(200, { record: r, message: `Clock-out confirmed at ${bhTime()}` });
  }
  if (p === '/attendance/school') return R(200, { records: S.attendance.filter((r) => !q.date || r.date === q.date) });
  if (p === '/attendance/override') {
    if (!body.reason || body.reason.trim().length < 5) return err(400, 'Validation failed', [{ msg: 'A reason of at least 5 characters is required' }]);
    const t = S.teachers.find((v) => v._id === body.userId);
    let r = S.attendance.find((a) => a.user._id === body.userId && a.date === body.date);
    if (!r) { r = { _id: id(), user: teacherRef(t), date: body.date, gpsVerified: false, status: 'present', overrides: [] }; S.attendance.push(r); }
    const oldValue = r[body.field] ?? null;
    r[body.field] = body.value;
    r.overrides.push({ _id: id(), by: { _id: u._id, name: u.name }, at: nowISO(), reason: body.reason, field: body.field, oldValue, newValue: body.value });
    return R(201, { record: r });
  }
  if (p === '/attendance/audit') {
    const entries = S.attendance.flatMap((r) => r.overrides.map((o) => ({ ...o, recordId: r._id, teacher: r.user.name, date: r.date, by: o.by?.name || 'Admin' })));
    return R(200, { entries: entries.sort((a, b) => b.at.localeCompare(a.at)) });
  }

  // ---------- leave ----------
  if (p === '/leave/types') return R(200, { types: F.leaveTypes });
  if (p === '/leave/me') return R(200, { leaves: S.leaves.filter((l) => l.user._id === u._id) });
  if (method === 'POST' && p === '/leave') {
    if (new Date(body.endDate) < new Date(body.startDate)) return err(400, 'End date is before start date');
    const l = { _id: id(), user: teacherRef(u), leaveType: body.leaveType, startDate: body.startDate, endDate: body.endDate, reason: body.reason, status: 'pending', createdAt: nowISO() };
    l.days = days(l);
    S.leaves.unshift(l);
    return R(201, { leave: l, message: 'Leave request submitted, awaiting approval' });
  }
  if (method === 'GET' && p === '/leave') return R(200, { leaves: S.leaves.filter((l) => !q.status || l.status === q.status) });
  if ((x = m(/^\/leave\/([^/]+)$/)) && method === 'PUT') {
    const l = S.leaves.find((v) => v._id === x[1]);
    if (l.status !== 'pending') return err(409, 'This request has already been decided');
    Object.assign(l, { status: body.decision, reviewNote: body.note, reviewedBy: { _id: u._id, name: u.name }, reviewedAt: nowISO() });
    return R(200, { leave: l });
  }

  // ---------- ask (keyword search only in the static demo; the real server also uses embeddings and Claude) ----------
  if (method === 'POST' && p === '/ask') {
    const words = String(body.question || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);
    const hits = S.content.filter((c) => c.savedToLibrary !== false)
      .map((c) => ({ c, score: words.filter((w) => `${c.topic} ${c.contentText || ''}`.toLowerCase().includes(w)).length / (words.length || 1) }))
      .filter((h) => h.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);
    return R(200, { answer: null, mode: hits.length ? 'passages' : 'empty', method: 'keyword',
      sources: hits.map((h, i) => ({ n: i + 1, title: h.c.topic, kind: 'library', link: `/teacher/library/${h.c._id}`, text: (h.c.contentText || '').slice(0, 400), score: h.score })) });
  }

  // ---------- problems ----------
  if (p === '/problems/me') return R(200, { reports: S.problems.filter((r) => r.user._id === u._id) });
  if (method === 'POST' && p === '/problems') {
    const r = { _id: id(), user: { _id: u._id, name: u.name }, category: body.category, title: body.title, description: body.description, status: 'open', createdAt: nowISO() };
    S.problems.unshift(r);
    return R(201, { report: r });
  }
  if (method === 'GET' && p === '/problems') return R(200, { reports: S.problems.filter((r) => !q.status || r.status === q.status) });
  if ((x = m(/^\/problems\/([^/]+)$/)) && method === 'PATCH') {
    const r = S.problems.find((v) => v._id === x[1]);
    Object.assign(r, body, { resolvedAt: body.status === 'resolved' ? nowISO() : undefined });
    return R(200, { report: r });
  }

  // ---------- resources, users, school ----------
  const withBal = (r) => ({ ...r, balance: r.workingQty - r.requiredQty });
  if (method === 'GET' && p === '/resources') return R(200, { resources: S.resources.map(withBal) });
  if (method === 'POST' && p === '/resources') { const r = withBal({ _id: id(), ...body }); S.resources.push(r); return R(201, { resource: r }); }
  if ((x = m(/^\/resources\/([^/]+)$/))) {
    const i = S.resources.findIndex((r) => r._id === x[1]);
    if (method === 'DELETE') { S.resources.splice(i, 1); return R(204, null); }
    if (body.workingQty + body.faultyQty > body.totalQty) return err(400, 'working + faulty cannot exceed total');
    S.resources[i] = withBal({ ...S.resources[i], ...body });
    return R(200, { resource: S.resources[i] });
  }
  if (method === 'GET' && p === '/users') return R(200, { users: S.teachers });
  if (method === 'POST' && p === '/users') { const t = { _id: id(), name: body.name, email: body.email, subject: body.subject, role: 'teacher' }; S.teachers.push(t); return R(201, { user: t }); }
  if (p === '/schools/mine') {
    if (method === 'PATCH') Object.assign(S.school, body);
    return R(200, { school: S.school, standardLeaveTypes: F.school.standardLeaveTypes });
  }

  // ---------- analytics (snapshot of the real system) ----------
  if (p === '/analytics/school') return R(200, F.schoolAnalytics);
  if (p === '/analytics/ministry') return R(200, F.ministryAnalytics);
  return err(404, 'Not found');
}

function sseResponse(item) {
  const enc = new TextEncoder();
  const chunks = item.contentText.match(/[\s\S]{1,40}/g);
  const stream = new ReadableStream({
    async start(ctrl) {
      await new Promise((r) => setTimeout(r, 600));
      for (const c of chunks) {
        ctrl.enqueue(enc.encode(`event: chunk\ndata: ${JSON.stringify({ text: c })}\n\n`));
        await new Promise((r) => setTimeout(r, 18));
      }
      ctrl.enqueue(enc.encode(`event: done\ndata: ${JSON.stringify({ item })}\n\n`));
      ctrl.close();
    },
  });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

export function installMockApi() {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, opts = {}) => {
    if (typeof url !== 'string' || !url.startsWith('/api')) return realFetch(url, opts);
    const path = url.slice(4);
    const method = (opts.method || 'GET').toUpperCase();
    let body = {};
    if (opts.body instanceof FormData) {
      body = Object.fromEntries([...opts.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : v.name]));
    } else if (opts.body) body = JSON.parse(opts.body);
    await new Promise((r) => setTimeout(r, 120)); // feel like a network call

    if (method === 'POST' && path === '/content/generate') {
      if (!me()) return new Response(JSON.stringify({ error: 'Missing token' }), { status: 401 });
      const prev = S.content.find((c) => c.syllabusPath === body.syllabusId);
      const item = { _id: id(), contentType: body.contentType, topic: body.topic, gradeLevel: body.gradeLevel,
        syllabusFileName: body.syllabus || prev?.syllabusFileName, syllabusPath: body.syllabus ? id() : prev?.syllabusPath,
        contentText: generateText(body.contentType, body.topic, body.gradeLevel), model: 'claude-haiku-4-5 (demo sample)', savedToLibrary: false, createdAt: nowISO() };
      S.content.push(item);
      return sseResponse(item);
    }

    const { status, data } = handle(method, path, body);
    if (data && data.__file) {
      return new Response(new Blob([data.__file], { type: 'text/markdown' }), { status: 200, headers: { 'Content-Disposition': `attachment; filename="${data.name}"` } });
    }
    return new Response(status === 204 ? null : JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  };
}
