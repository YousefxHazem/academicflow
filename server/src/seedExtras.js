// Extra demo data so every page, dashboard and suggestion has something real to show, and a
// top-up that runs on every start so the demo never looks empty, even weeks after it was loaded:
// attendance is filled in up to today, upcoming leave is kept in the future, and so on.
const fs = require('fs');
const path = require('path');
const { School, User, Course, Timetable, ContentItem, LeaveRequest, ProblemReport, AttendanceRecord, DocTemplate } = require('./models');
const { assignDates, todayIn, addDays, weekday, UPLOADS } = require('./services/planning');
const { localParts } = require('./utils/time');
const { TERM, HOLIDAYS } = require('./seedPlanning');

let seed = 99;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const DAY = 86400000;
const isSchoolDay = (d, holidays) => weekday(d) <= 4 && !holidays.some((h) => d >= h.start && d <= (h.end || h.start));

// A generic 14-week plan built from the teacher's subject.
const UNITS = ['Introduction and key ideas', 'Core concepts', 'Worked problems', 'Applications', 'Practice and review', 'Data and evidence', 'Case studies', 'Revision', 'Deeper topics', 'Projects', 'Connections', 'Problem solving', 'Exam practice', 'Final review'];
function planFor(subject, lessonPlansUpTo) {
  const raw = UNITS.map((u, i) => ({ n: i + 1, topic: `${subject}: ${u.toLowerCase()}`, outcomes: [`Understand ${u.toLowerCase()} in ${subject.toLowerCase()}`],
    assessments: i === 4 ? [{ kind: 'quiz', title: 'Quiz 1' }] : i === 7 ? [{ kind: 'test', title: 'Midterm test' }] : i === 10 ? [{ kind: 'quiz', title: 'Quiz 2' }] : [], revision: i === 7 }));
  return assignDates(raw, { termStart: TERM.start, holidays: HOLIDAYS }).map((w) => {
    w.assessments = w.assessments.map((a) => ({ ...a, date: addDays(w.start, 3) }));
    if (w.n <= lessonPlansUpTo && !w.revision) w.lessonPlan = { source: 'written', text: `Lesson plan, week ${w.n}: ${w.topic}\n- Starter (5 min)\n- Explanation with examples (15 min)\n- Pair work (15 min)\n- Independent practice (20 min)\n- Exit ticket (5 min)`, updatedAt: new Date(), why: 'only' };
    return w;
  });
}
const SAMPLE = {
  worksheet: (t) => `# Worksheet: ${t}\n\n## Section A\n1. Question: Explain the main idea of ${t} in your own words. [2 marks]\n2. Question: Give one real-life example from Bahrain. [2 marks]\n\n## Answer key\n1. Step 1: Define the idea. Answer: a clear definition. [M1]\n2. Answer: any sensible local example. [A1]`,
  quiz: (t) => `# Quiz: ${t}\n\n1. Question: Choose the correct statement about ${t}. [1 mark]\n2. Question: Solve a short problem on ${t}. [2 marks]\n\n## Answer key\n1. Answer: B [B1]\n2. Step 1: Set up. Answer: correct value. [M1 A1]`,
  homework: (t) => `# Homework: ${t}\n\n1. Question: Complete three practice questions on ${t}. [6 marks]\n\n## Answer key\n1. Answer: see worked solutions. [6]`,
  lesson_plan: (t) => `# Lesson plan: ${t}\n\n## Learning outcomes\n- Understand ${t}\n\n## Timings\n- Starter (5 min)\n- Explanation (15 min)\n- Practice (20 min)\n- Exit ticket (5 min)`,
  classwork: (t) => `# Classwork: ${t}\n\n1. Question: Work in pairs on ${t}. [4 marks]\n\n## Answer key\n1. Answer: as discussed in class. [4]`,
  mock_exam: (t) => `# Mock exam: ${t}\n\n## Section A\n1. Question: Short answer on ${t}. [3 marks]\n\n## Section B\n2. Question: Longer problem on ${t}. [7 marks]\n\n## Mark scheme\n1. Answer: key point. [B3]\n2. Step 1: Method. Answer: final result. [M3 A4]`,
};

async function wordTemplate(schoolName) {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, Header, Footer, AlignmentType } = require('docx');
  return Packer.toBuffer(new Document({ styles: { default: { document: { run: { font: 'Arial', size: 22 } } } }, sections: [{
    headers: { default: new Header({ children: [
      new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: '{{school}}', bold: true, size: 28, color: '1F3A93' })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: '{{type}} · {{class}} · {{date}}', size: 18, color: '555555' })] }) ] }) },
    footers: { default: new Footer({ children: [new Paragraph({ children: [new TextRun({ text: `Prepared by {{teacher}} · ${schoolName.replace(' (demo)', '')} official form`, size: 16, color: '777777' })] })] }) },
    children: [
      new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun('{{title}}')] }),
      new Paragraph({ children: [new TextRun({ text: 'Teacher: {{teacher}}     Week: {{week}}', size: 20 })] }),
      new Paragraph('{{content}}'),
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('Head of department check')] }),
      new Paragraph('Signature: ____________________     Date: ____________'),
    ] }] }));
}

// Once per school: courses and materials for every teacher, drafts, Word templates and the
// situations the suggestions look for.
async function ensureRichDemo({ log = () => {} } = {}) {
  const { readTemplate } = require('./services/doc/wordTemplate');
  const schools = await School.find({ demoPlanningAdded: true, demoRichAdded: { $ne: true } });
  for (const school of schools) {
    school.demoRichAdded = true; await school.save();
    const teachers = await User.find({ school: school._id, role: 'teacher' }).sort('createdAt');
    const today = todayIn(school.timezone);
    // Some institutions use AcademicFlow less, so the ministry sees who could use training.
    const light = /muharraq|ahlia/i.test(school.name);
    for (const [i, t] of teachers.entries()) {
      if (i === 0) continue; // the demo teacher already has full courses
      if (light && i > 1) continue;
      if (await Course.exists({ teacher: t._id })) continue;
      const weeks = planFor(t.subject || 'General studies', i % 3 === 1 ? 7 : 11); // some are behind
      const c = await Course.create({ teacher: t._id, school: school._id, code: `${(t.subject || 'GEN').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase()}${100 + i * 11}`, name: t.subject || 'General studies',
        classes: school.type === 'university' ? [`Section ${i}`] : [`${10 + (i % 3)}.${['A', 'B', 'C'][i % 3]}`], gradeLevel: school.type === 'university' ? 'Year 2' : `Grade ${10 + (i % 3)}`, weeks });
      const tt = await Timetable.findOne({ teacher: t._id });
      if (tt) { tt.entries.forEach((e) => { e.course = c._id; e.className = c.classes[0]; }); await tt.save(); }
      const cur = weeks.filter((w) => w.start <= today).map((w) => w.n);
      const upTo = cur.length ? Math.max(...cur) - (i % 3 === 1 ? 2 : 0) : 0;
      for (const w of weeks.filter((x) => x.n <= upTo)) {
        for (const type of ['presentation', 'worksheet'].slice(0, w.n % 2 ? 2 : 1)) {
          await ContentItem.create({ user: t._id, school: school._id, contentType: type, topic: w.topic, gradeLevel: c.gradeLevel, course: c._id, week: w.n, savedToLibrary: true, model: 'offline-sample',
            contentText: type === 'presentation' ? require('./services/samples').SAMPLE_DECK(w.topic, c.name) : SAMPLE.worksheet(w.topic), createdAt: new Date(`${w.start}T08:00:00Z`) });
        }
      }
    }
    // The demo teacher: a fuller library and two unsaved drafts, one about to be removed.
    const demo = teachers[0];
    const dc = demo && (await Course.findOne({ teacher: demo._id }).sort('createdAt'));
    if (demo && dc) {
      const past = dc.weeks.filter((w) => w.start && w.start < today && !w.revision).sort((a, b) => b.n - a.n).slice(0, 4);
      const kinds = ['quiz', 'homework', 'lesson_plan', 'classwork', 'mock_exam'];
      for (const [k, w] of past.entries()) {
        for (const type of kinds.slice(k, k + 2)) {
          if (await ContentItem.exists({ user: demo._id, course: dc._id, week: w.n, contentType: type })) continue;
          await ContentItem.create({ user: demo._id, school: school._id, contentType: type, topic: w.topic, gradeLevel: dc.classes[0], course: dc._id, week: w.n, savedToLibrary: true, model: 'offline-sample', contentText: SAMPLE[type](w.topic), createdAt: new Date(`${w.start}T09:00:00Z`) });
        }
      }
      const next = dc.weeks.find((w) => w.start > today) || dc.weeks[dc.weeks.length - 1];
      await ContentItem.create({ user: demo._id, school: school._id, contentType: 'homework', topic: next.topic, gradeLevel: dc.classes[0], savedToLibrary: false, model: 'offline-sample', contentText: SAMPLE.homework(next.topic), expiresAt: new Date(Date.now() + 5 * 3600000) });
      await ContentItem.create({ user: demo._id, school: school._id, contentType: 'classwork', topic: next.topic, gradeLevel: dc.classes[0], savedToLibrary: false, model: 'offline-sample', contentText: SAMPLE.classwork(next.topic), expiresAt: new Date(Date.now() + 40 * 3600000) });
    }
    // A school-wide Word template, so the templates page and Word downloads can be shown.
    if (!(await DocTemplate.exists({ school: school._id }))) {
      const buf = await wordTemplate(school.name);
      const dir = path.join(UPLOADS, 'templates', String(school._id));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'school-demo.docx'), buf);
      const admin = await User.findOne({ school: school._id, role: 'admin' });
      await DocTemplate.create({ school: school._id, addedBy: admin?._id, name: `${school.name.replace(' (demo)', '')} worksheet form`, types: ['worksheet', 'homework', 'classwork', 'quiz'],
        fileName: 'School worksheet form.docx', filePath: `templates/${school._id}/school-demo.docx`, ...(await readTemplate(buf)) });
    }
    // Situations the suggestions look for: one teacher often late, an old pending request, an old open report.
    if (teachers[1]) {
      const recs = await AttendanceRecord.find({ user: teachers[1]._id, date: { $gte: addDays(today, -14) } }).sort('-date').limit(4);
      for (const r of recs) { if (r.status === 'present') await AttendanceRecord.collection.updateOne({ _id: r._id }, { $set: { status: 'late', clockIn: new Date(r.clockIn.getTime() + 40 * 60000) } }); }
    }
    const pend = await LeaveRequest.findOne({ school: school._id, status: 'pending' }).sort('createdAt');
    if (pend) await LeaveRequest.collection.updateOne({ _id: pend._id }, { $set: { createdAt: new Date(Date.now() - 4 * DAY) } });
    const open = await ProblemReport.findOne({ school: school._id, status: { $ne: 'resolved' } }).sort('createdAt');
    if (open) await ProblemReport.collection.updateOne({ _id: open._id }, { $set: { createdAt: new Date(Date.now() - 10 * DAY) } });
    log(`More demo data added for ${school.name}`);
  }
}

// Every start: keep the demo current.
async function keepDemoFresh({ log = () => {} } = {}) {
  const schools = await School.find({ demoPlanningAdded: true });
  let added = 0;
  for (const school of schools) {
    const tz = school.timezone;
    const today = todayIn(tz);
    const holidays = school.holidays || [];
    const teachers = await User.find({ school: school._id, role: 'teacher' }).sort('createdAt');
    if (!teachers.length) continue;
    const reliability = { 'Muharraq': 0.84, 'Polytechnic': 0.88, 'Isa Town': 0.9, 'University of Bahrain': 0.91 };
    const rel = Object.entries(reliability).find(([k]) => school.name.includes(k))?.[1] || 0.94;
    // 1. Attendance for every school day of the last three weeks that has no records yet.
    const have = new Set(await AttendanceRecord.distinct('date', { school: school._id, date: { $gte: addDays(today, -21) } }));
    const rows = [];
    for (let d = addDays(today, -21); d < today; d = addDays(d, 1)) {
      if (!isSchoolDay(d, holidays) || have.has(d)) continue;
      for (const t of teachers) {
        const r = rnd();
        if (r > rel) continue;
        const late = r > rel - 0.08;
        const h = late ? 7 : 6, m = late ? 35 + Math.floor(rnd() * 20) : 30 + Math.floor(rnd() * 25);
        rows.push({ user: t._id, school: school._id, date: d, clockIn: new Date(`${d}T0${h}:${String(m).padStart(2, '0')}:00+03:00`), clockOut: new Date(`${d}T13:${String(10 + Math.floor(rnd() * 45)).padStart(2, '0')}:00+03:00`),
          gpsVerified: true, clockInDistanceMetres: Math.floor(rnd() * school.gpsRadiusMetres * 0.8), status: late ? 'late' : 'present', overrides: [] });
      }
    }
    // Today, after the school day starts: most staff are already in, except the demo teacher, who clocks in during the demo.
    const now = localParts(new Date(), tz);
    if (isSchoolDay(today, holidays) && now.time >= (school.dayStartTime || '07:30') && !(await AttendanceRecord.exists({ school: school._id, date: today, user: { $ne: teachers[0]._id } }))) {
      for (const t of teachers.slice(1)) {
        if (rnd() > rel) continue;
        const late = rnd() > 0.85;
        rows.push({ user: t._id, school: school._id, date: today, clockIn: new Date(`${today}T0${late ? 7 : 6}:${late ? 41 : 48}:00+03:00`), gpsVerified: true, clockInDistanceMetres: 40, status: late ? 'late' : 'present', overrides: [] });
      }
    }
    if (rows.length) { await AttendanceRecord.insertMany(rows); added += rows.length; }

    // 2. Leave: at least two requests waiting in the future, and one approved absence soon (so cover can be planned).
    const ahead = await LeaveRequest.find({ school: school._id, status: 'pending', startDate: { $gte: new Date(`${today}T00:00:00Z`) } });
    const free = (t) => LeaveRequest.exists({ user: t._id, status: { $ne: 'rejected' }, endDate: { $gte: new Date(`${today}T00:00:00Z`) } });
    const TYPES = [['annual', 'Family travel'], ['study', 'Exam for my master\'s degree'], ['sick', 'Medical appointment']];
    let k = ahead.length;
    for (const t of teachers.slice(1)) {
      if (k >= 2) break;
      if (await free(t)) continue;
      const start = addDays(today, 3 + k * 4);
      const [type, reason] = TYPES[k % TYPES.length];
      await LeaveRequest.create({ user: t._id, school: school._id, leaveType: type, startDate: new Date(`${start}T00:00:00Z`), endDate: new Date(`${addDays(start, 1)}T00:00:00Z`), reason, status: 'pending' });
      k += 1;
    }
    const soon = await LeaveRequest.exists({ school: school._id, status: 'approved', startDate: { $lte: new Date(`${addDays(today, 6)}T00:00:00Z`) }, endDate: { $gte: new Date(`${today}T00:00:00Z`) } });
    if (!soon) {
      let d = addDays(today, 1);
      while (!isSchoolDay(d, holidays)) d = addDays(d, 1);
      for (const t of teachers.slice(1)) {
        if (await free(t)) continue;
        const tt = await Timetable.findOne({ teacher: t._id });
        if (!(tt?.entries || []).some((e) => e.day === weekday(d))) continue; // someone with lessons that day, so cover is needed
        const admin = await User.findOne({ school: school._id, role: 'admin' });
        await LeaveRequest.create({ user: t._id, school: school._id, leaveType: 'sick', startDate: new Date(`${d}T00:00:00Z`), endDate: new Date(`${d}T00:00:00Z`), reason: 'Medical appointment', status: 'approved', reviewedBy: admin?._id, reviewedAt: new Date() });
        break;
      }
    }
  }
  if (added) log(`Demo attendance brought up to date (${added} records)`);
}

module.exports = { ensureRichDemo, keepDemoFresh };
