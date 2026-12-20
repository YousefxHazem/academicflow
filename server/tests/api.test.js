const { describe, test, before, after } = require('node:test');
const { expect } = require('./expect');
const request = require('supertest');
const { start, stop } = require('./setup');
let app, models, seedData;

const login = async (email) => {
  const res = await request(app).post('/api/auth/login').send({ email, password: 'Password123!' });
  expect(res.status).toBe(200);
  return `Bearer ${res.body.token}`;
};

let teacher, admin, adminOther, ministry, asu;

before(async () => {
  await start();
  app = require('../src/app');
  models = require('../src/models');
  seedData = require('../src/seedData');
  await seedData.seedDatabase({ log: () => {} });
  asu = seedData.SCHOOLS.find((s) => s.key === 'asu');
  teacher = await login('teacher.asu@academicflow.bh');
  admin = await login('admin.asu@academicflow.bh');
  adminOther = await login('admin.isa@academicflow.bh');
  ministry = await login('ministry@academicflow.bh');
});
after(stop);

describe('auth and RBAC (NFR-02, NFR-03)', () => {
  test('rejects wrong password', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: 'teacher.asu@academicflow.bh', password: 'nope' });
    expect(r.status).toBe(401);
  });
  test('rejects missing token', async () => {
    expect((await request(app).get('/api/leave/me')).status).toBe(401);
  });
  test('password hash never returned', async () => {
    const r = await request(app).get('/api/auth/me').set('Authorization', teacher);
    expect(r.body.user.passwordHash).toBeUndefined();
  });
  test('teacher cannot reach admin or ministry endpoints', async () => {
    expect((await request(app).get('/api/attendance/school').set('Authorization', teacher)).status).toBe(403);
    expect((await request(app).get('/api/analytics/ministry').set('Authorization', teacher)).status).toBe(403);
  });
  test('admin cannot reach ministry endpoints', async () => {
    expect((await request(app).get('/api/analytics/ministry').set('Authorization', admin)).status).toBe(403);
  });
  test('ministry is read-only', async () => {
    expect((await request(app).put('/api/leave/000000000000000000000000').set('Authorization', ministry).send({ decision: 'approved' })).status).toBe(403);
    expect((await request(app).post('/api/resources').set('Authorization', ministry).send({ name: 'x' })).status).toBe(403);
  });
});

describe('GPS attendance (FR-06, FR-07, FR-12, NFR-07)', () => {
  test('rejects clock-in outside the radius', async () => {
    const r = await request(app).post('/api/attendance/clockin').set('Authorization', teacher)
      .send({ lat: asu.gpsLatitude + 0.01, lng: asu.gpsLongitude }); // about 1.1 km away
    expect(r.status).toBe(403);
    expect(r.body.details.distanceMetres).toBeGreaterThan(1000);
  });
  test('accepts clock-in inside the radius, then blocks a second one', async () => {
    const pos = { lat: asu.gpsLatitude + 0.0005, lng: asu.gpsLongitude }; // about 55 m
    const r = await request(app).post('/api/attendance/clockin').set('Authorization', teacher).send(pos);
    expect(r.status).toBe(201);
    expect(r.body.record.gpsVerified).toBe(true);
    expect((await request(app).post('/api/attendance/clockin').set('Authorization', teacher).send(pos)).status).toBe(409);
    const out = await request(app).post('/api/attendance/clockout').set('Authorization', teacher).send(pos);
    expect(out.status).toBe(200);
  });
  test('admin can change radius (FR-13) and it is enforced', async () => {
    await request(app).patch('/api/schools/mine').set('Authorization', admin).send({ gpsRadiusMetres: 20 }).expect(200);
    const other = await login('noor.hasan@asu.academicflow.bh');
    const r = await request(app).post('/api/attendance/clockin').set('Authorization', other).send({ lat: asu.gpsLatitude + 0.0005, lng: asu.gpsLongitude });
    expect(r.status).toBe(403);
    await request(app).patch('/api/schools/mine').set('Authorization', admin).send({ gpsRadiusMetres: 250 }).expect(200);
  });
  test('override needs a reason and is written to the audit trail', async () => {
    const t = await models.User.findOne({ email: 'teacher.asu@academicflow.bh' });
    const date = '2026-01-05';
    expect((await request(app).post('/api/attendance/override').set('Authorization', admin)
      .send({ userId: t._id, date, field: 'status', value: 'present' })).status).toBe(400);
    const r = await request(app).post('/api/attendance/override').set('Authorization', admin)
      .send({ userId: t._id, date, field: 'status', value: 'present', reason: 'GPS failed, confirmed at gate' });
    expect(r.status).toBe(201);
    const audit = await request(app).get('/api/attendance/audit').set('Authorization', admin);
    expect(audit.body.entries.some((e) => e.reason === 'GPS failed, confirmed at gate')).toBe(true);
  });
  test('admin cannot override a teacher from another school', async () => {
    const t = await models.User.findOne({ email: 'teacher.asu@academicflow.bh' });
    const r = await request(app).post('/api/attendance/override').set('Authorization', adminOther)
      .send({ userId: t._id, date: '2026-01-06', field: 'status', value: 'absent', reason: 'Trying cross-school' });
    expect(r.status).toBe(404);
  });
  test('attendance records cannot be deleted, override history is append-only', async () => {
    await expect(models.AttendanceRecord.deleteMany({})).rejects.toThrow(/cannot be deleted/);
    await expect(models.AttendanceRecord.findOneAndDelete({})).rejects.toThrow(/cannot be deleted/);
    const rec = await models.AttendanceRecord.findOne({ 'overrides.0': { $exists: true } });
    rec.overrides.pop();
    await expect(rec.save()).rejects.toThrow(/append-only/);
  });
});

describe('leave workflow (FR-08, FR-14)', () => {
  let leaveId;
  test('teacher submits leave', async () => {
    const r = await request(app).post('/api/leave').set('Authorization', teacher)
      .send({ leaveType: 'annual', startDate: '2027-06-01', endDate: '2027-06-03', reason: 'Travel' });
    expect(r.status).toBe(201);
    expect(r.body.leave.status).toBe('pending');
    leaveId = r.body.leave._id;
  });
  test('custom leave type set by admin is accepted', async () => {
    const r = await request(app).post('/api/leave').set('Authorization', teacher)
      .send({ leaveType: 'conference', startDate: '2027-06-08', endDate: '2027-06-09' });
    expect(r.status).toBe(201);
  });
  test('end before start is rejected', async () => {
    const r = await request(app).post('/api/leave').set('Authorization', teacher)
      .send({ leaveType: 'annual', startDate: '2026-11-05', endDate: '2026-11-01' });
    expect(r.status).toBe(400);
  });
  test('other school admin cannot decide it', async () => {
    expect((await request(app).put(`/api/leave/${leaveId}`).set('Authorization', adminOther).send({ decision: 'approved' })).status).toBe(404);
  });
  test('own admin approves; second decision blocked', async () => {
    const r = await request(app).put(`/api/leave/${leaveId}`).set('Authorization', admin).send({ decision: 'approved' });
    expect(r.status).toBe(200);
    expect(r.body.leave.reviewedBy).toBeDefined();
    expect((await request(app).put(`/api/leave/${leaveId}`).set('Authorization', admin).send({ decision: 'rejected' })).status).toBe(409);
  });
});

describe('problem reports (FR-09, FR-15)', () => {
  test('teacher reports with optional photo, admin resolves', async () => {
    const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
    const r = await request(app).post('/api/problems').set('Authorization', teacher)
      .field('category', 'maintenance').field('title', 'Broken chair').field('description', 'Room 4 chair broken')
      .attach('photo', png, { filename: 'chair.png', contentType: 'image/png' });
    expect(r.status).toBe(201);
    expect(r.body.report.photoPath).toMatch(/problems\//);
    const upd = await request(app).patch(`/api/problems/${r.body.report._id}`).set('Authorization', admin).send({ status: 'resolved' });
    expect(upd.body.report.resolvedAt).toBeDefined();
  });
});

describe('AI content generation (FR-01 to FR-05)', () => {
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
  let itemId;
  test('rejects non-PDF syllabus', async () => {
    const r = await request(app).post('/api/content/generate').set('Authorization', teacher)
      .field('contentType', 'worksheet').field('topic', 'Integration')
      .attach('syllabus', Buffer.from('hello'), { filename: 'a.txt', contentType: 'text/plain' });
    expect(r.status).toBe(400);
  });
  test('generates and stores content (JSON)', async () => {
    const r = await request(app).post('/api/content/generate').set('Authorization', teacher)
      .field('contentType', 'mock_exam').field('topic', 'Integration by parts').field('gradeLevel', 'Math 2')
      .attach('syllabus', pdf, { filename: 'math2.pdf', contentType: 'application/pdf' });
    expect(r.status).toBe(201);
    expect(r.body.item.contentText).toMatch(/Mark scheme/);
    itemId = r.body.item._id;
  });
  test('streams content over SSE and reuses saved syllabus', async () => {
    const syl = await request(app).get('/api/content/syllabi').set('Authorization', teacher);
    expect(syl.body.syllabi.length).toBe(1);
    const r = await request(app).post('/api/content/generate').set('Authorization', teacher).set('Accept', 'text/event-stream')
      .field('contentType', 'presentation_outline').field('topic', 'Limits').field('syllabusId', syl.body.syllabi[0].id);
    expect(r.status).toBe(200);
    expect(r.text).toMatch(/event: chunk/);
    expect(r.text).toMatch(/event: done/);
  });
  test('save to library and export PDF + PPTX', async () => {
    await request(app).patch(`/api/content/${itemId}`).set('Authorization', teacher).send({ savedToLibrary: true }).expect(200);
    const lib = await request(app).get('/api/content?saved=true').set('Authorization', teacher);
    expect(lib.body.items.some((i) => i._id === itemId)).toBe(true);
    const p = await request(app).get(`/api/content/${itemId}/export?format=pdf`).set('Authorization', teacher).buffer(true);
    expect(p.status).toBe(200);
    expect(p.headers['content-type']).toBe('application/pdf');
    const x = await request(app).get(`/api/content/${itemId}/export?format=pptx`).set('Authorization', teacher)
      .buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    expect(x.status).toBe(200);
    expect(x.body.slice(0, 2).toString()).toBe('PK'); // zip container
  });
  test('presentation builds a full slide deck with equations and click animations', async () => {
    const g = await request(app).post('/api/content/generate').set('Authorization', teacher)
      .field('contentType', 'presentation').field('topic', 'Integration by parts').field('gradeLevel', 'Math 2');
    expect(g.status).toBe(201);
    const x = await request(app).get(`/api/content/${g.body.item._id}/export?format=pptx`).set('Authorization', teacher)
      .buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    expect(x.status).toBe(200);
    expect(x.headers['content-disposition']).toMatch(/Presentation - Integration by parts\.pptx/);
    expect(/_/.test(x.headers['content-disposition'])).toBe(false);
    const zip = await require('jszip').loadAsync(x.body);
    const slides = Object.keys(zip.files).filter((f) => /slides\/slide\d+\.xml$/.test(f));
    expect(slides.length).toBeGreaterThan(12);
    const all = (await Promise.all(slides.map((f) => zip.file(f).async('string')))).join('');
    expect(all).toMatch(/<m:f>/); // stacked fraction
    expect(all).toMatch(/<p:timing>/); // click animations
    expect(all).toMatch(/Press space to show the answer/);
    expect(all.includes('⟦')).toBe(false); // every equation placeholder was replaced
    expect(Object.keys(zip.files).some((f) => /media\/.*\.png$/.test(f))).toBe(true); // pair-work picture
  });
  test('Word and student-copy downloads, slides PDF and deck JSON', async () => {
    const bin = (res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); };
    const w = await request(app).get(`/api/content/${itemId}/export?format=docx`).set('Authorization', teacher).buffer(true).parse(bin);
    expect(w.status).toBe(200);
    const zip = await require('jszip').loadAsync(w.body);
    const xml = await zip.file('word/document.xml').async('string');
    expect(xml).toMatch(/Times New Roman/);
    expect(xml).toMatch(/<m:oMath/); // real Word equations
    expect(xml.includes('—')).toBe(false); // no em dashes
    const st = await request(app).get(`/api/content/${itemId}/export?format=pdf&answers=false`).set('Authorization', teacher).buffer(true).parse(bin);
    expect(st.status).toBe(200);
    expect(st.headers['content-disposition']).toMatch(/student copy/);
    const g = await request(app).post('/api/content/generate').set('Authorization', teacher).field('contentType', 'presentation').field('topic', 'Integration by parts');
    const sp = await request(app).get(`/api/content/${g.body.item._id}/export?format=pdf`).set('Authorization', teacher).buffer(true).parse(bin);
    expect(sp.body.slice(0, 4).toString()).toBe('%PDF');
    const dk = await request(app).get(`/api/content/${g.body.item._id}/deck`).set('Authorization', teacher);
    expect(dk.body.deck.sections.length).toBeGreaterThan(0);
  });
  test('another teacher cannot read it', async () => {
    const other = await login('noor.hasan@asu.academicflow.bh');
    expect((await request(app).get(`/api/content/${itemId}`).set('Authorization', other)).status).toBe(404);
  });
});

describe('analytics (FR-17 to FR-20)', () => {
  test('school dashboard', async () => {
    const r = await request(app).get('/api/analytics/school').set('Authorization', admin);
    expect(r.status).toBe(200);
    expect(r.body.attendanceTrend.length).toBeGreaterThan(5);
    expect(r.body.avgAttendanceRate).toBeGreaterThan(50);
  });
  test('ministry dashboard with gaps, surpluses and transfers', async () => {
    const r = await request(app).get('/api/analytics/ministry').set('Authorization', ministry);
    expect(r.status).toBe(200);
    expect(r.body.schools.length).toBe(7);
    const laptops = r.body.resourceBalance.find((g) => g.name === 'Laptops');
    expect(laptops.totalGap).toBeGreaterThan(0);
    expect(laptops.totalSurplus).toBeGreaterThan(0);
    expect(r.body.suggestedTransfers.some((t) => t.resource === 'Laptops')).toBe(true);
  });
  test('ministry compares universities only with universities', async () => {
    const r = await request(app).get('/api/analytics/ministry?type=university').set('Authorization', ministry);
    expect(r.status).toBe(200);
    expect(r.body.schools.length).toBe(4);
    expect(r.body.schools.every((s) => s.type === 'university')).toBe(true);
    const names = r.body.suggestedTransfers.flatMap((t) => [t.from, t.to]);
    expect(names.some((n) => /School/.test(n))).toBe(false);
    const s = await request(app).get('/api/analytics/ministry?type=school').set('Authorization', ministry);
    expect(s.body.schools.every((x) => x.type === 'school')).toBe(true);
  });
});

describe('term planning, timetables and calendar', () => {
  test('demo teacher has courses with dated weeks and lesson plans', async () => {
    const r = await request(app).get('/api/courses').set('Authorization', teacher);
    expect(r.status).toBe(200);
    expect(r.body.courses.length).toBe(2);
    const c = await request(app).get(`/api/courses/${r.body.courses[0]._id}`).set('Authorization', teacher);
    expect(c.body.course.weeks.length).toBeGreaterThan(10);
    expect(/^\d{4}-\d{2}-\d{2}$/.test(c.body.course.weeks[0].start)).toBe(true);
    expect(c.body.course.weeks.some((w) => w.lessonPlan)).toBe(true);
  });
  test('week dates skip a school week that is all holiday', async () => {
    const { assignDates } = require('../src/services/planning');
    const w = assignDates([{ n: 1 }, { n: 2 }, { n: 3 }], { termStart: '2026-12-13', holidays: [{ start: '2026-12-20', end: '2026-12-31' }] });
    expect(w.map((x) => x.start).join()).toBe('2026-12-13,2027-01-03,2027-01-10');
  });
  test('next-up suggestions and calendar respond', async () => {
    const n = await request(app).get('/api/planning/next').set('Authorization', teacher);
    expect(n.status).toBe(200);
    expect(Array.isArray(n.body.suggestions)).toBe(true);
    const cal = await request(app).get('/api/planning/calendar?from=2026-11-08&to=2026-11-14').set('Authorization', teacher);
    expect(cal.status).toBe(200);
    expect(cal.body.events.some((e) => e.kind === 'lesson')).toBe(true);
  });
  test('teacher creates a course, imports a plan from text and saves it', async () => {
    const c = await request(app).post('/api/courses').set('Authorization', teacher).send({ name: 'Statistics', classes: ['S1'] });
    expect(c.status).toBe(201);
    const id = c.body.course._id;
    const imp = await request(app).post(`/api/courses/${id}/import`).set('Authorization', teacher).field('text', 'Week 1: Mean\nWeek 2: Median and Quiz 1');
    expect(imp.body.plan.weeks.length).toBe(2);
    expect(imp.body.plan.weeks[1].assessments[0].kind).toBe('quiz');
    const s = await request(app).patch(`/api/courses/${id}`).set('Authorization', teacher).send({ weeks: imp.body.plan.weeks });
    expect(s.body.course.weeks[0].start).toBeDefined();
    const lp = await request(app).post(`/api/courses/${id}/weeks/1/lesson-plan`).set('Authorization', teacher).field('text', 'Starter, examples, worksheet');
    expect(lp.body.course.weeks[0].lessonPlan.source).toBe('written');
    const other = await login('noor.hasan@asu.academicflow.bh');
    expect((await request(app).get(`/api/courses/${id}`).set('Authorization', other)).status).toBe(404);
  });
  test('only admins change timetables; import reports unknown teachers', async () => {
    expect((await request(app).post('/api/timetables/import').set('Authorization', teacher).send({ rows: [{}] })).status).toBe(403);
    const r = await request(app).post('/api/timetables/import').set('Authorization', admin)
      .send({ rows: [{ teacher: 'noor.hasan@asu.academicflow.bh', day: 'Sunday', period: 2, className: '10A' }, { teacher: 'Nobody Here', day: 'Mon', period: 1 }] });
    expect(r.body.updated).toBe(1);
    expect(r.body.problems.length).toBe(1);
    const p = await request(app).get('/api/planning/progress').set('Authorization', admin);
    expect(p.body.teachers.length).toBeGreaterThan(3);
  });
});
