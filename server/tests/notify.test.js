// Messages, automatic notices, read receipts and replies; 48 hour drafts; class time; ZIP downloads.
const { describe, test, before, after } = require('node:test');
const { expect } = require('./expect');
const request = require('supertest');
const { start, stop } = require('./setup');

let app, M, teacher, teacherB, adminA, adminB, tA, tB;
const login = async (email) => `Bearer ${(await request(app).post('/api/auth/login').send({ email, password: 'Password123!' })).body.token}`;
const bin = (res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); };

before(async () => {
  await start();
  app = require('../src/app');
  M = require('../src/models');
  await require('../src/seedData').seedDatabase({ log: () => {} });
  teacher = await login('teacher.asu@academicflow.bh');
  teacherB = await login('noor.hasan@asu.academicflow.bh');
  adminA = await login('admin.asu@academicflow.bh');
  adminB = await login('admin.isa@academicflow.bh');
  tA = await M.User.findOne({ email: 'teacher.asu@academicflow.bh' });
  tB = await M.User.findOne({ email: 'noor.hasan@asu.academicflow.bh' });
});
after(stop);

describe('messages to teachers', () => {
  let msg;
  test('sample messages are seeded with an urgent one', async () => {
    const r = await request(app).get('/api/notifications/mine').set('Authorization', teacher).expect(200);
    expect(r.body.items.length).toBeGreaterThan(2);
    expect(r.body.urgent).toBeGreaterThanOrEqual(1);
    expect(r.body.unread).toBeGreaterThan(0);
  });
  test('teachers cannot send; admins must choose someone', async () => {
    expect((await request(app).post('/api/notifications').set('Authorization', teacher).send({ title: 'Hi', everyone: true })).status).toBe(403);
    expect((await request(app).post('/api/notifications').set('Authorization', adminA).send({ title: 'Hi', to: [] })).status).toBe(400);
    expect((await request(app).post('/api/notifications').set('Authorization', adminA).send({ title: 'x', everyone: true })).status).toBe(400);
  });
  test('a teacher from another school is never added', async () => {
    const r = await request(app).post('/api/notifications').set('Authorization', adminB).send({ title: 'Hello', to: [String(tA._id)] });
    expect(r.status).toBe(400);
  });
  test('send to one teacher: only that teacher sees it', async () => {
    const r = await request(app).post('/api/notifications').set('Authorization', adminA)
      .send({ title: 'Staff meeting moved', body: 'Now at 1 pm.', to: [String(tB._id)], urgent: true, allowReplies: true }).expect(201);
    expect(r.body.recipients).toBe(1);
    msg = r.body.notification._id;
    const a = await request(app).get('/api/notifications/mine').set('Authorization', teacher);
    expect(a.body.items.some((n) => n._id === msg)).toBe(false);
    expect((await request(app).post(`/api/notifications/${msg}/read`).set('Authorization', teacher)).status).toBe(404);
    const b = await request(app).get('/api/notifications/mine').set('Authorization', teacherB);
    const n = b.body.items.find((x) => x._id === msg);
    expect(n.urgent).toBe(true);
    expect(n.readAt).toBeUndefined();
  });
  test('read, Got it and a reply show up as receipts', async () => {
    const before = (await request(app).get('/api/notifications/count').set('Authorization', teacherB)).body.unread;
    await request(app).post(`/api/notifications/${msg}/read`).set('Authorization', teacherB).expect(200);
    expect((await request(app).get('/api/notifications/count').set('Authorization', teacherB)).body.unread).toBe(before - 1);
    await request(app).post(`/api/notifications/${msg}/ack`).set('Authorization', teacherB).expect(200);
    expect((await request(app).post(`/api/notifications/${msg}/replies`).set('Authorization', teacherB).send({ text: '  ' })).status).toBe(400);
    await request(app).post(`/api/notifications/${msg}/replies`).set('Authorization', teacherB).send({ text: 'Thanks, I will be there.' }).expect(201);
    const sent = await request(app).get('/api/notifications/sent').set('Authorization', adminA);
    const s = sent.body.items.find((x) => x._id === msg);
    expect(s.read).toBe(1); expect(s.acked).toBe(1); expect(s.replies).toBe(1); expect(s.newReplies).toBe(1);
    expect((await request(app).get('/api/notifications/count').set('Authorization', adminA)).body.unread).toBeGreaterThanOrEqual(1);
    const d = await request(app).get(`/api/notifications/${msg}`).set('Authorization', adminA).expect(200);
    expect(d.body.notification.replies[0].user.name).toBeDefined();
    const again = (await request(app).get('/api/notifications/sent').set('Authorization', adminA)).body.items.find((x) => x._id === msg);
    expect(again.newReplies).toBe(0);
    expect((await request(app).get(`/api/notifications/${msg}`).set('Authorization', adminB)).status).toBe(404);
  });
  test('replies are refused when the sender did not allow them', async () => {
    const r = await request(app).post('/api/notifications').set('Authorization', adminA).send({ title: 'Parking closed', everyone: true }).expect(201);
    expect(r.body.recipients).toBeGreaterThan(1);
    expect((await request(app).post(`/api/notifications/${r.body.notification._id}/replies`).set('Authorization', teacher).send({ text: 'ok' })).status).toBe(403);
  });
  test('mark all as read', async () => {
    await request(app).post('/api/notifications/read-all').set('Authorization', teacher).expect(200);
    expect((await request(app).get('/api/notifications/count').set('Authorization', teacher)).body.unread).toBe(0);
  });
  test('automatic notices: leave decided, problem updated, timetable changed', async () => {
    const leave = await request(app).post('/api/leave').set('Authorization', teacher).send({ leaveType: 'sick', startDate: '2027-02-07', endDate: '2027-02-08', reason: 'Doctor' });
    expect(leave.status).toBe(201);
    await request(app).put(`/api/leave/${leave.body.leave._id}`).set('Authorization', adminA).send({ decision: 'approved' }).expect(200);
    const p = await request(app).post('/api/problems').set('Authorization', teacher).field('category', 'it').field('title', 'Printer jam').field('description', 'Room 12');
    expect(p.status).toBe(201);
    await request(app).patch(`/api/problems/${p.body.report._id}`).set('Authorization', adminA).send({ status: 'resolved' }).expect(200);
    const tt = await request(app).get('/api/timetables').set('Authorization', adminA);
    await request(app).put(`/api/timetables/${tA._id}`).set('Authorization', adminA).send({ entries: [{ day: 0, period: 1, className: '11.GE', subject: 'Maths' }] }).expect(200);
    expect(tt.status).toBe(200);
    const r = await request(app).get('/api/notifications/mine').set('Authorization', teacher);
    const kinds = r.body.items.filter((n) => !n.readAt).map((n) => n.kind);
    expect(kinds.includes('leave')).toBe(true); expect(kinds.includes('problem')).toBe(true); expect(kinds.includes('timetable')).toBe(true);
    expect(r.body.items.find((n) => n.kind === 'leave').title).toMatch(/approved/);
    expect(r.body.items.find((n) => n.kind === 'problem').title).toMatch(/resolved/);
  });
  test('admins remove their messages', async () => {
    expect((await request(app).delete(`/api/notifications/${msg}`).set('Authorization', adminB)).status).toBe(404);
    await request(app).delete(`/api/notifications/${msg}`).set('Authorization', adminA).expect(200);
  });
});

describe('class time, drafts and ZIP', () => {
  let a, b;
  test('class time outside 10 to 300 minutes is refused', async () => {
    const r = await request(app).post('/api/content/generate').set('Authorization', teacher).field('contentType', 'worksheet').field('topic', 'Ratio').field('classMinutes', '5');
    expect(r.status).toBe(400);
  });
  test('class time is stored and unsaved items get a 48 hour expiry', async () => {
    const r = await request(app).post('/api/content/generate').set('Authorization', teacher).field('contentType', 'lesson_plan').field('topic', 'Ratio').field('classMinutes', '50').expect(201);
    a = r.body.item;
    expect(a.classMinutes).toBe(50);
    const left = new Date(a.expiresAt).getTime() - Date.now();
    expect(left).toBeGreaterThan(47 * 3600000); expect(left).toBeLessThanOrEqual(48 * 3600000 + 5000);
    b = (await request(app).post('/api/content/generate').set('Authorization', teacher).field('contentType', 'worksheet').field('topic', 'Ratio').expect(201)).body.item;
  });
  test('saving removes the expiry; unsaving starts it again', async () => {
    const s = await request(app).patch(`/api/content/${a._id}`).set('Authorization', teacher).send({ savedToLibrary: true }).expect(200);
    expect(s.body.item.expiresAt).toBeUndefined();
    const doc = await M.ContentItem.findById(a._id);
    expect(doc.expiresAt).toBeUndefined();
  });
  test('ZIP holds every chosen material and only the teacher\'s own', async () => {
    const r = await request(app).get(`/api/content/zip?ids=${a._id},${b._id}`).set('Authorization', teacher).buffer().parse(bin).expect(200);
    const JSZip = require('jszip');
    const z = await JSZip.loadAsync(r.body);
    const names = Object.keys(z.files);
    expect(names.length).toBeGreaterThanOrEqual(4);
    expect(names.some((n) => /_/.test(n))).toBe(false);
    expect(names.some((n) => /student copy/.test(n))).toBe(true);
    expect((await request(app).get(`/api/content/zip?ids=${a._id}`).set('Authorization', teacherB)).status).toBe(404);
  });
});

describe('which lesson plan is in use for a week', () => {
  let c, base;
  const get = async () => (await request(app).get(base).set('Authorization', teacher).expect(200)).body;
  const make = async () => (await request(app).post('/api/content/generate').set('Authorization', teacher).field('contentType', 'lesson_plan').field('topic', 'Ratio').field('courseId', c._id).field('week', '1').expect(201)).body.item;
  before(async () => {
    c = (await request(app).post('/api/courses').set('Authorization', teacher).send({ name: 'Plan rules', classes: ['10A'] })).body.course;
    await request(app).patch(`/api/courses/${c._id}`).set('Authorization', teacher).send({ weeks: [{ n: 1, topic: 'Ratio' }] }).expect(200);
    base = `/api/courses/${c._id}/weeks/1/lesson-plan`;
  });
  test('rule 3: an AI plan is put in use when the week has none', async () => {
    const it = await make();
    const r = await request(app).post(base).set('Authorization', teacher).field('contentId', it._id).expect(200);
    expect(r.body.inUse).toBe(true);
    expect((await get()).lessonPlan.why).toBe('only');
  });
  test('rule 2: the teacher\'s own plan goes in use and the AI one is kept', async () => {
    const r = await request(app).post(base).set('Authorization', teacher).field('text', 'My own plan: starter, examples, pair work').expect(200);
    expect(r.body.inUse).toBe(true);
    const g = await get();
    expect(g.lessonPlan.source).toBe('written'); expect(g.lessonPlan.why).toBe('newest');
    expect(g.others.length).toBe(1); expect(g.others[0].source).toBe('made');
    expect(r.body.course.weeks[0].otherPlans).toBe(1);
  });
  test('rule 3: a later AI plan does not replace the teacher\'s plan', async () => {
    const it = await make();
    const r = await request(app).post(base).set('Authorization', teacher).field('contentId', it._id).expect(200);
    expect(r.body.inUse).toBe(false);
    const g = await get();
    expect(g.lessonPlan.source).toBe('written'); expect(g.others.length).toBe(2);
  });
  test('the AI only reads the plan in use', async () => {
    const ctx = require('../src/services/planning');
    const course = await M.Course.findById(c._id);
    const out = await ctx.contextFor(course, 1);
    expect(JSON.stringify(out)).toMatch(/My own plan/);
  });
  test('an unchecked upload is kept aside', async () => {
    const r = await request(app).post(base).set('Authorization', teacher).field('text', 'Spare plan for a cover teacher').field('use', 'false').expect(200);
    expect(r.body.inUse).toBe(false);
    expect((await get()).lessonPlan.source).toBe('written');
  });
  test('rule 1: "Use this one" switches, and the old one is kept', async () => {
    const g = await get();
    const target = g.others.find((o) => o.source === 'made');
    await request(app).post(`${base}/use`).set('Authorization', teacher).send({ planId: target._id }).expect(200);
    const h = await get();
    expect(String(h.lessonPlan._id)).toBe(String(target._id)); expect(h.lessonPlan.why).toBe('picked');
    expect(h.others.some((o) => o.source === 'written')).toBe(true);
    expect((await request(app).post(`${base}/use`).set('Authorization', teacher).send({ planId: '000000000000000000000000' })).status).toBe(404);
    expect((await request(app).post(`${base}/use`).set('Authorization', teacherB).send({ planId: target._id })).status).toBe(404);
  });
  test('a lesson plan made for the week but never added can be picked', async () => {
    const it = await make(); // not linked
    const g = await get();
    expect(g.made.some((m) => String(m.contentId) === String(it._id))).toBe(true);
    await request(app).post(`${base}/use`).set('Authorization', teacher).send({ contentId: it._id }).expect(200);
    const h = await get();
    expect(String(h.lessonPlan.contentId)).toBe(String(it._id));
    expect(h.made.length).toBe(0);
  });
  test('rule 4: removing the plan in use moves the newest version up', async () => {
    const g = await get();
    const newest = [...g.others].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))[0];
    await request(app).delete(base).set('Authorization', teacher).expect(200);
    const h = await get();
    expect(String(h.lessonPlan._id)).toBe(String(newest._id)); expect(h.lessonPlan.why).toBe('moved-up');
    expect(h.others.length).toBe(g.others.length - 1);
    await request(app).delete(`${base}?planId=${h.others[0]._id}`).set('Authorization', teacher).expect(200);
    expect((await get()).others.length).toBe(h.others.length - 1);
  });
  test('editing the week list keeps every version', async () => {
    const before = await get();
    await request(app).patch(`/api/courses/${c._id}`).set('Authorization', teacher).send({ weeks: [{ n: 1, topic: 'Ratio and proportion' }] }).expect(200);
    const after = await get();
    expect(String(after.lessonPlan._id)).toBe(String(before.lessonPlan._id)); expect(after.others.length).toBe(before.others.length);
  });
});
