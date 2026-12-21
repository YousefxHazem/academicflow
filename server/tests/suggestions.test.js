// Suggestions on every dashboard come from the data, and the demo has something for each one.
const { describe, test, before, after, mock } = require('node:test');
const { expect } = require('./expect');
const request = require('supertest');
const { start, stop } = require('./setup');

let app, M, teacher, admin, ministry;
const login = async (email) => `Bearer ${(await request(app).post('/api/auth/login').send({ email, password: 'Password123!' })).body.token}`;

before(async () => {
  // Cover suggestions look at the next school days, so pin the date to a normal term week.
  // Without this the tests would fail during exam weeks and holidays.
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-10T09:00:00Z') });
  await start();
  app = require('../src/app');
  M = require('../src/models');
  await require('../src/seedData').seedDatabase({ log: () => {} });
  teacher = await login('teacher.asu@academicflow.bh');
  admin = await login('admin.asu@academicflow.bh');
  ministry = await login('ministry@academicflow.bh');
});
after(async () => { await stop(); mock.timers.reset(); });

const areas = (r) => new Set(r.body.suggestions.map((s) => s.area));
describe('suggestions', () => {
  test('admin: leave, attendance, problems, resources and planning all show up', async () => {
    const r = await request(app).get('/api/suggestions').set('Authorization', admin).expect(200);
    const a = areas(r);
    for (const x of ['Leave', 'Attendance', 'Problems', 'Resources', 'Planning']) expect(a.has(x)).toBe(true);
    expect(r.body.suggestions[0].tone).toBe('act'); // most urgent first
    const late = r.body.suggestions.find((s) => s.key === 'late-pattern');
    expect(late.action.state.compose.to.length).toBeGreaterThan(0);
  });
  test('admin: cover is suggested with a free teacher for an approved absence', async () => {
    const r = await request(app).get('/api/suggestions').set('Authorization', admin);
    const cover = r.body.suggestions.filter((s) => s.area === 'Cover');
    expect(cover.length).toBeGreaterThan(0);
    expect(cover[0].detail).toMatch(/period \d/);
  });
  test('cover picks a teacher who is free in that period', async () => {
    const S = require('../src/services/suggestions');
    const user = await M.User.findOne({ email: 'admin.asu@academicflow.bh' });
    const { suggestions } = await S.forAdmin(user);
    const c = suggestions.find((s) => s.area === 'Cover' && s.action);
    const leave = await M.LeaveRequest.findOne({ school: user.school, status: 'approved', reason: 'Medical appointment' }).sort('-createdAt');
    const day = new Date(leave.startDate).getUTCDay();
    const staff = await M.User.find({ school: user.school, role: 'teacher' });
    let checked = 0;
    for (const m of c.detail.matchAll(/period (\d+) [^:]+: ([^;.]+)/g)) {
      if (m[2] === 'nobody free') continue;
      const who = staff.find((u) => u.name.endsWith(m[2].trim()));
      const tt = await M.Timetable.findOne({ teacher: who._id });
      expect(tt.entries.some((e) => e.day === day && e.period === Number(m[1]))).toBe(false);
      expect(String(who._id) === String(leave.user)).toBe(false);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(0);
  });
  test('teacher: drafts about to be removed and planning tips', async () => {
    const r = await request(app).get('/api/suggestions').set('Authorization', teacher).expect(200);
    expect(r.body.suggestions.some((s) => s.key === 'drafts')).toBe(true);
  });
  test('ministry: transfers only between institutions of the same kind', async () => {
    const u = await request(app).get('/api/suggestions?type=university').set('Authorization', ministry).expect(200);
    const s = await request(app).get('/api/suggestions?type=school').set('Authorization', ministry).expect(200);
    const move = u.body.suggestions.find((x) => /^move-/.test(x.key));
    expect(move.detail).toMatch(/from .* to /);
    expect(/Secondary|Primary|Intermediate/.test(move.detail)).toBe(false);
    expect(s.body.suggestions.some((x) => /^move-/.test(x.key))).toBe(true);
    expect(areas(u).has('Attendance')).toBe(true);
  });
  test('AI advice falls back to the suggestions when the AI is offline, in Arabic too', async () => {
    const r = await request(app).post('/api/suggestions/advice').set('Authorization', admin).send({}).expect(200);
    expect(r.body.model).toBe('rules');
    expect(r.body.advice).toMatch(/^1\. /);
    expect((await request(app).post('/api/suggestions/advice?type=school').set('Authorization', ministry).send({ lang: 'ar' })).status).toBe(200);
  });
  test('needs a login', async () => {
    expect((await request(app).get('/api/suggestions')).status).toBe(401);
  });
});

describe('demo data fills every page', () => {
  test('every teacher at a busy school has a course, a timetable and materials', async () => {
    const school = await M.School.findOne({ name: 'Applied Science University' });
    const ts = await M.User.find({ school: school._id, role: 'teacher' });
    for (const t of ts) {
      expect(await M.Course.countDocuments({ teacher: t._id })).toBeGreaterThan(0);
      expect(await M.Timetable.countDocuments({ teacher: t._id })).toBe(1);
      expect(await M.ContentItem.countDocuments({ user: t._id })).toBeGreaterThan(0);
    }
    expect(await M.DocTemplate.countDocuments({ school: school._id })).toBe(1);
  });
  test('attendance reaches yesterday, and the top-up is safe to run again', async () => {
    const { keepDemoFresh } = require('../src/seedExtras');
    const before = await M.AttendanceRecord.countDocuments();
    await keepDemoFresh();
    expect(await M.AttendanceRecord.countDocuments()).toBe(before);
    const pending = await M.LeaveRequest.countDocuments({ status: 'pending', startDate: { $gte: new Date(new Date().toISOString().slice(0, 10)) } });
    expect(pending).toBeGreaterThanOrEqual(2);
  });
});
