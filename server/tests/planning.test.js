// Planning, timetables, calendar, permissions and validation against a real (in-memory) database.
// Dates are fixed so the results do not depend on the day the tests run.
const { describe, test, before, after } = require('node:test');
const { expect } = require('./expect');
const request = require('supertest');
const { start, stop } = require('./setup');

let app, M, teacher, teacherB, adminA, adminB, ministry, ids = {};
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
  ministry = await login('ministry@academicflow.bh');
  const t = await M.User.findOne({ email: 'teacher.asu@academicflow.bh' });
  ids.teacher = t._id; ids.school = t.school;
  ids.noor = (await M.User.findOne({ email: 'noor.hasan@asu.academicflow.bh' }))._id;
});
after(stop);

describe('permissions and isolation', () => {
  test('each role only reaches its own planning endpoints', async () => {
    expect((await request(app).get('/api/courses').set('Authorization', adminA)).status).toBe(403);
    expect((await request(app).get('/api/courses').set('Authorization', ministry)).status).toBe(403);
    expect((await request(app).get('/api/planning/progress').set('Authorization', teacher)).status).toBe(403);
    expect((await request(app).get('/api/planning/next').set('Authorization', adminA)).status).toBe(403);
    expect((await request(app).get('/api/timetables').set('Authorization', teacher)).status).toBe(403);
    expect((await request(app).patch('/api/schools/mine').set('Authorization', teacher).send({ holidays: [] })).status).toBe(403);
    expect((await request(app).get('/api/courses')).status).toBe(401);
  });
  test('an admin cannot change a timetable in another school', async () => {
    const r = await request(app).put(`/api/timetables/${ids.teacher}`).set('Authorization', adminB).send({ entries: [{ day: 0, period: 1 }] });
    expect(r.status).toBe(404);
  });
  test('a teacher cannot read, change or link another teacher\'s course or material', async () => {
    const c = (await request(app).get('/api/courses').set('Authorization', teacher)).body.courses[0];
    ids.course = c._id;
    expect((await request(app).get(`/api/courses/${c._id}`).set('Authorization', teacherB)).status).toBe(404);
    expect((await request(app).patch(`/api/courses/${c._id}`).set('Authorization', teacherB).send({ name: 'Hacked' })).status).toBe(404);
    const g = await request(app).post('/api/content/generate').set('Authorization', teacherB).field('contentType', 'worksheet').field('topic', 'Mine').field('courseId', c._id).field('week', '10');
    expect(g.status).toBe(404);
    const other = await request(app).post('/api/content/generate').set('Authorization', teacherB).field('contentType', 'worksheet').field('topic', 'Noor worksheet');
    const link = await request(app).post(`/api/courses/${c._id}/weeks/10/lesson-plan`).set('Authorization', teacher).field('contentId', other.body.item._id);
    expect(link.status).toBe(404);
  });
});

describe('validation', () => {
  test('bad school calendar and bell times are refused', async () => {
    expect((await request(app).patch('/api/schools/mine').set('Authorization', adminA).send({ holidays: [{ name: 'X', start: '16/12/2026', end: '2026-12-17' }] })).status).toBe(400);
    expect((await request(app).patch('/api/schools/mine').set('Authorization', adminA).send({ periods: [{ n: 1, start: '7am', end: '08:00' }] })).status).toBe(400);
  });
  test('course and week input is checked', async () => {
    expect((await request(app).post('/api/courses').set('Authorization', teacher).send({ name: 'A' })).status).toBe(400);
    expect((await request(app).post('/api/content/generate').set('Authorization', teacher).field('contentType', 'worksheet').field('topic', 'X').field('courseId', ids.course).field('week', '99')).status).toBe(400);
    expect((await request(app).post(`/api/courses/${ids.course}/import`).set('Authorization', teacher)).status).toBe(400);
    const txt = await request(app).post(`/api/courses/${ids.course}/weeks/1/lesson-plan`).set('Authorization', teacher).attach('file', Buffer.from('hi'), { filename: 'plan.txt', contentType: 'text/plain' });
    expect(txt.status).toBe(400);
    expect((await request(app).post(`/api/courses/${ids.course}/weeks/77/lesson-plan`).set('Authorization', teacher).field('text', 'plan')).status).toBe(404);
  });
  test('timetable rows are cleaned: no Friday, no period 0', async () => {
    const r = await request(app).post('/api/timetables/import').set('Authorization', adminA).send({ rows: [
      { teacher: 'noor.hasan@asu.academicflow.bh', day: 'Friday', period: 1 },
      { teacher: 'noor.hasan@asu.academicflow.bh', day: 'Sunday', period: 0 },
      { teacher: 'Ms. Noor Hasan', day: 'الأحد', period: 2, className: '10A' },
    ] });
    expect(r.body.problems.length).toBe(2);
    const tt = await M.Timetable.findOne({ teacher: ids.noor });
    expect(tt.entries.length).toBe(1);
    expect(tt.entries[0].day).toBe(0); // the Arabic day name was understood
  });
  test('leave: weekends, overlaps and very long periods', async () => {
    expect((await request(app).post('/api/leave').set('Authorization', teacherB).send({ leaveType: 'annual', startDate: '2027-02-05', endDate: '2027-02-06' })).status).toBe(400); // Fri-Sat
    const a = await request(app).post('/api/leave').set('Authorization', teacherB).send({ leaveType: 'annual', startDate: '2027-02-07', endDate: '2027-02-11' });
    expect(a.status).toBe(201);
    expect(a.body.leave.days).toBe(5);
    expect((await request(app).post('/api/leave').set('Authorization', teacherB).send({ leaveType: 'sick', startDate: '2027-02-10', endDate: '2027-02-14' })).status).toBe(409);
    expect((await request(app).post('/api/leave').set('Authorization', teacherB).send({ leaveType: 'annual', startDate: '2027-03-01', endDate: '2027-12-01' })).status).toBe(400);
    const thuSun = await request(app).post('/api/leave').set('Authorization', teacherB).send({ leaveType: 'annual', startDate: '2027-02-18', endDate: '2027-02-21' });
    expect(thuSun.body.leave.days).toBe(2);
  });
});

describe('planning logic with fixed dates', () => {
  const plan = require('../src/services/planning');
  // A small, fully controlled course: weeks 1 to 3, a quiz in week 2, lessons Sunday P2 and Thursday P1.
  before(async () => {
    const school = await M.School.findById(ids.school);
    school.terms = [{ name: 'T', start: '2027-02-07', end: '2027-03-25' }];
    school.holidays = [{ name: 'Day off', start: '2027-02-14', end: '2027-02-14' }];
    school.periods = [{ n: 1, start: '07:15', end: '08:00' }, { n: 2, start: '08:00', end: '08:45' }];
    school.thursdayPeriods = [{ n: 1, start: '07:00', end: '07:40' }, { n: 2, start: '07:40', end: '08:20' }];
    await school.save();
    const c = await M.Course.create({ teacher: ids.teacher, school: ids.school, name: 'Logic', code: 'L1', classes: ['9A'], needs: ['lesson_plan', 'presentation', 'worksheet'],
      weeks: plan.assignDates([{ n: 1, topic: 'Alpha', outcomes: [] }, { n: 2, topic: 'Beta', outcomes: [], assessments: [{ kind: 'quiz', title: 'Quiz 1', date: '2027-02-18' }] }, { n: 3, topic: 'Gamma', outcomes: [] }], { termStart: '2027-02-07', holidays: school.holidays }) });
    ids.logic = c;
    await M.Timetable.findOneAndUpdate({ teacher: ids.teacher }, { $push: { entries: { $each: [{ day: 0, period: 2, className: '9A' }, { day: 4, period: 1, className: '9A' }] } } });
  });

  test('assessment weeks need a revision deck and the quiz itself', async () => {
    const r = await request(app).get('/api/planning/next').set('Authorization', teacher);
    const w2 = r.body.suggestions.find((s) => s.course === 'Logic' && s.week === 2);
    // The demo courses are in Term 1 (2026); the Logic weeks are in 2027, so they are upcoming.
    expect(Boolean(w2)).toBe(true);
    expect(w2.items.map((i) => i.label).join('|')).toBe('Lesson plan|Presentation|Worksheet|Revision for Quiz 1|Quiz 1');
    expect(w2.items.find((i) => i.type === 'quiz').extraInstructions).toMatch(/weeks 1 to 2: Alpha; Beta/);
  });
  test('first lesson skips the holiday and uses the timetable', async () => {
    const r = await request(app).get('/api/planning/next').set('Authorization', teacher);
    const w2 = r.body.suggestions.find((s) => s.course === 'Logic' && s.week === 2);
    // Week 2 starts Sunday 14 Feb, which is a holiday, so the first lesson is Thursday 18 Feb, period 1.
    expect(w2.due).toBe('2027-02-18');
    expect(w2.duePeriod).toBe(1);
  });
  test('making the quiz for the week marks it ready', async () => {
    const g = await request(app).post('/api/content/generate').set('Authorization', teacher).field('contentType', 'quiz').field('topic', 'Beta').field('courseId', String(ids.logic._id)).field('week', '2');
    expect(g.status).toBe(201);
    expect(g.body.item.week).toBe(2);
    const r = await request(app).get('/api/planning/next').set('Authorization', teacher);
    const w2 = r.body.suggestions.find((s) => s.course === 'Logic' && s.week === 2);
    expect(w2.items.find((i) => i.type === 'quiz').ready).toBe(true);
    expect(w2.items.find((i) => i.key.startsWith('rev-')).ready).toBe(false); // the revision deck is still missing
  });
  test('a lesson plan made with AI is linked to the week and counts as ready', async () => {
    const g = await request(app).post('/api/content/generate').set('Authorization', teacher).field('contentType', 'lesson_plan').field('topic', 'Beta').field('courseId', String(ids.logic._id)).field('week', '2');
    const l = await request(app).post(`/api/courses/${ids.logic._id}/weeks/2/lesson-plan`).set('Authorization', teacher).field('contentId', g.body.item._id);
    expect(l.status).toBe(200);
    const w = l.body.course.weeks.find((x) => x.n === 2);
    expect(w.lessonPlan.source).toBe('made');
  });
  test('the week context sent to the AI contains the outcomes, assessments and lesson plan', async () => {
    const c = await M.Course.findById(ids.logic._id);
    const ctx = plan.contextFor(c, 2);
    expect(ctx.context).toMatch(/week 2 of the course "Logic"/);
    expect(ctx.context).toMatch(/Quiz 1/);
    expect(ctx.context).toMatch(/LESSON PLAN/);
  });
  test('saving weeks keeps lesson plans; recalculating dates follows the calendar', async () => {
    const c = (await request(app).get(`/api/courses/${ids.logic._id}`).set('Authorization', teacher)).body.course;
    const weeks = c.weeks.map((w) => ({ ...w, start: '2027-05-02' }));
    const r = await request(app).patch(`/api/courses/${ids.logic._id}`).set('Authorization', teacher).send({ weeks, redate: true });
    expect(r.body.course.weeks.find((w) => w.n === 2).lessonPlan.source).toBe('made');
    expect(r.body.course.weeks[0].start).toBe('2027-02-07');
  });
  test('calendar: no lessons on a holiday or outside the term; Thursday uses Thursday times', async () => {
    const r = await request(app).get('/api/planning/calendar?from=2027-02-14&to=2027-02-20').set('Authorization', teacher);
    const lessons = r.body.events.filter((e) => e.kind === 'lesson');
    expect(lessons.some((e) => e.date === '2027-02-14')).toBe(false);
    const thu = lessons.find((e) => e.date === '2027-02-18' && e.className === '9A');
    expect(thu.start).toBe('07:00');
    expect(r.body.events.some((e) => e.kind === 'holiday')).toBe(true);
    expect(r.body.events.some((e) => e.kind === 'assessment' && e.title === 'Quiz 1')).toBe(true);
    const out = await request(app).get('/api/planning/calendar?from=2027-04-04&to=2027-04-08').set('Authorization', teacher);
    expect(out.body.events.filter((e) => e.kind === 'lesson').length).toBe(0);
  });
  test('calendar range is capped and bad dates are refused', async () => {
    expect((await request(app).get('/api/planning/calendar?from=2027-02-01&to=2027-02-xx').set('Authorization', teacher)).status).toBe(400);
    const r = await request(app).get('/api/planning/calendar?from=2027-01-01&to=2028-01-01').set('Authorization', teacher);
    expect(r.body.to).toBe('2027-02-15');
  });
  test('admin progress shows each teacher and their courses', async () => {
    const r = await request(app).get('/api/planning/progress').set('Authorization', adminA);
    const sara = r.body.teachers.find((x) => x.name.includes('Sara'));
    expect(sara.courses.some((c) => c.name === 'Logic')).toBe(true);
    expect(sara.lessonsPerWeek).toBeGreaterThan(0);
  });
  test('deleting a course keeps its materials but unlinks them', async () => {
    const before = await M.ContentItem.countDocuments({ course: ids.logic._id });
    expect(before).toBeGreaterThan(0);
    expect((await request(app).delete(`/api/courses/${ids.logic._id}`).set('Authorization', teacher)).status).toBe(200);
    expect(await M.ContentItem.countDocuments({ course: ids.logic._id })).toBe(0);
    expect(await M.ContentItem.countDocuments({ topic: 'Beta', user: ids.teacher })).toBeGreaterThan(0);
  });
});

describe('every material type downloads in every format', () => {
  const TYPES = ['lesson_plan', 'worksheet', 'classwork', 'homework', 'quiz', 'mock_exam', 'midterm_exam', 'final_exam', 'presentation'];
  for (const type of TYPES) {
    test(type, async () => {
      const g = await request(app).post('/api/content/generate').set('Authorization', teacher).field('contentType', type).field('topic', 'Integration by parts').field('gradeLevel', 'Math 2');
      expect(g.status).toBe(201);
      expect(g.body.item.contentText.includes('—')).toBe(false);
      const id = g.body.item._id;
      for (const q of ['pdf', 'pdf&answers=false', 'docx', 'docx&answers=false', ...(type === 'presentation' ? ['pptx'] : [])]) {
        const r = await request(app).get(`/api/content/${id}/export?format=${q}`).set('Authorization', teacher).buffer(true).parse(bin);
        expect(r.status).toBe(200);
        expect(r.body.length).toBeGreaterThan(3000);
        expect(/_/.test(r.headers['content-disposition'].split(';')[1])).toBe(false);
      }
    });
  }
});
