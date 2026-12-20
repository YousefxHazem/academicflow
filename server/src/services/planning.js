// Term planning: week dates around holidays, "Next up" suggestions, the teacher calendar and
// plan progress for administrators. Everything works on school days written as YYYY-MM-DD.
const fs = require('fs');
const path = require('path');
const { Course, Timetable, ContentItem, School, LeaveRequest, User } = require('../models');
const { localParts } = require('../utils/time');

const UPLOADS = path.join(__dirname, '..', '..', 'uploads');
const DAY_MS = 86400000;
const toDate = (d) => new Date(`${d}T12:00:00Z`);
const iso = (dt) => dt.toISOString().slice(0, 10);
const addDays = (d, n) => iso(new Date(toDate(d).getTime() + n * DAY_MS));
const weekday = (d) => toDate(d).getUTCDay(); // 0 Sunday
const weekStart = (d) => addDays(d, -weekday(d)); // Sunday of that week
const between = (d, a, b) => d >= a && d <= b;
const todayIn = (tz) => localParts(new Date(), tz).date;
const isHoliday = (d, holidays = []) => holidays.some((h) => between(d, h.start, h.end || h.start));
const schoolDays = (start, holidays) => [0, 1, 2, 3, 4].map((i) => addDays(start, i)).filter((d) => !isHoliday(d, holidays));

// Fills in start and end dates for weeks that have none, starting from the term start and
// skipping school weeks that are completely inside a holiday.
function assignDates(weeks, { termStart, holidays = [] }) {
  if (!termStart) return weeks;
  let cursor = weekStart(termStart);
  return [...weeks].sort((a, b) => a.n - b.n).map((w) => {
    if (w.start) { cursor = addDays(weekStart(w.start), 7); return { ...w, end: w.end || addDays(weekStart(w.start), 4) }; }
    let guard = 0;
    while (!schoolDays(cursor, holidays).length && guard++ < 10) cursor = addDays(cursor, 7);
    const out = { ...w, start: cursor, end: addDays(cursor, 4) };
    cursor = addDays(cursor, 7);
    return out;
  });
}

const termFor = (school, d) => (school?.terms || []).find((t) => between(d, t.start, t.end)) || (school?.terms || []).find((t) => t.start >= d) || (school?.terms || [])[0];

// ---------- What each week needs ----------
const LABEL = { lesson_plan: 'Lesson plan', presentation: 'Presentation', worksheet: 'Worksheet', classwork: 'Classwork', homework: 'Homework', quiz: 'Quiz', mock_exam: 'Mock exam' };
const lessonsFor = (tt, course) => (tt?.entries || []).filter((e) => (e.course && String(e.course) === String(course._id)) || (e.className && (course.classes || []).includes(e.className)));

function firstLesson(course, week, tt, holidays) {
  const days = schoolDays(week.start, holidays);
  const mine = lessonsFor(tt, course);
  for (const d of days) {
    const ls = mine.filter((e) => e.day === weekday(d)).sort((a, b) => a.period - b.period);
    if (ls.length) return { date: d, period: ls[0].period, className: ls[0].className };
  }
  return { date: days[0] || week.start };
}

// Topics taught since the previous assessment, so a quiz or revision covers the right weeks.
function coveredSince(course, week) {
  const weeks = [...course.weeks].sort((a, b) => a.n - b.n);
  const before = weeks.filter((w) => w.n <= week.n);
  let from = 1;
  for (const w of before) if (w.n < week.n && (w.assessments || []).length) from = w.n + 1;
  const list = before.filter((w) => w.n >= from && w.topic && !w.revision);
  return { from, to: week.n, topics: list.map((w) => w.topic) };
}

function itemsForWeek(course, week, made) {
  const has = (type, test = () => true) => made.find((c) => String(c.course) === String(course._id) && c.week === week.n && c.contentType === type && test(c));
  const items = [];
  const topic = week.topic || course.name;
  for (const type of course.needs || []) {
    if (week.revision && type !== 'presentation') continue;
    if (type === 'lesson_plan') {
      const c = has('lesson_plan');
      items.push({ key: 'lesson_plan', type, label: LABEL[type], topic, ready: Boolean(week.lessonPlan), contentId: week.lessonPlan?.contentId || c?._id, upload: true });
    } else {
      // A revision week before an assessment is covered by its own "Revision for ..." item below.
      if (week.revision && type === 'presentation' && (week.assessments || []).length) continue;
      const c = has(type, week.revision ? () => true : (x) => !/^revision/i.test(x.topic));
      items.push({ key: type, type, label: LABEL[type] || type, topic, ready: Boolean(c), contentId: c?._id });
    }
  }
  for (const a of week.assessments || []) {
    const cov = coveredSince(course, week);
    const scope = cov.topics.length ? ` It covers weeks ${cov.from} to ${cov.to}: ${cov.topics.join('; ')}.` : '';
    const title = a.title || (a.kind === 'test' ? 'Test' : 'Quiz');
    const rev = has('presentation', (x) => /^revision/i.test(x.topic));
    items.push({ key: `rev-${title}`, type: 'presentation', label: `Revision for ${title}`, topic: `Revision: ${title}`, ready: Boolean(rev), contentId: rev?._id,
      extraInstructions: `This is a revision lesson before ${title}.${scope} Go over the main ideas of every topic with one worked example each, then practice questions in the same style as the ${a.kind}.` });
    if (a.kind === 'quiz' || a.kind === 'test') {
      const q = has('quiz');
      items.push({ key: `quiz-${title}`, type: 'quiz', label: title, topic: cov.topics.join(', ') || topic, ready: Boolean(q), contentId: q?._id,
        extraInstructions: `This is ${title}.${scope}${a.kind === 'test' ? ' Make it a test of about 30 marks.' : ''}` });
    } else if (a.kind === 'exam') {
      const q = has('mock_exam');
      items.push({ key: `exam-${title}`, type: 'mock_exam', label: `Practice paper for ${title}`, topic: cov.topics.join(', ') || topic, ready: Boolean(q), contentId: q?._id, extraInstructions: `Practice paper before ${title}.${scope}` });
    }
  }
  return items;
}

function suggestionFor(course, week, made, tt, holidays) {
  const due = firstLesson(course, week, tt, holidays);
  const items = itemsForWeek(course, week, made);
  return {
    courseId: course._id, course: course.name, code: course.code, classes: course.classes, gradeLevel: course.gradeLevel,
    week: week.n, start: week.start, end: week.end, topic: week.topic, revision: week.revision,
    outcomes: week.outcomes, assessments: week.assessments, hasLessonPlan: Boolean(week.lessonPlan),
    due: due.date, duePeriod: due.period, dueClass: due.className, items,
    ready: items.filter((i) => i.ready).length, total: items.length,
  };
}

// Upcoming weeks for every course of a teacher, earliest first.
async function suggestionsFor(user, { weeksAhead = 3 } = {}) {
  const school = await School.findById(user.school);
  const today = todayIn(school?.timezone);
  const [courses, tt] = await Promise.all([Course.find({ teacher: user._id }), Timetable.findOne({ teacher: user._id })]);
  const made = await ContentItem.find({ user: user._id, course: { $in: courses.map((c) => c._id) } }).select('contentType topic course week savedToLibrary createdAt');
  const holidays = school?.holidays || [];
  const out = [];
  for (const course of courses) {
    const weeks = [...course.weeks].filter((w) => w.start && w.end >= today && (w.topic || (w.assessments || []).length)).sort((a, b) => a.n - b.n).slice(0, weeksAhead);
    for (const w of weeks) {
      if (!schoolDays(w.start, holidays).length) continue;
      out.push({ ...suggestionFor(course, w, made, tt, holidays), current: between(today, w.start, w.end) });
    }
  }
  out.sort((a, b) => a.due.localeCompare(b.due) || a.course.localeCompare(b.course));
  return { today, suggestions: out, next: out.filter((s) => s.ready < s.total).slice(0, 3) };
}

// ---------- Calendar ----------
const periodTimes = (school, d) => {
  const thu = weekday(d) === 4 && (school?.thursdayPeriods || []).length ? school.thursdayPeriods : school?.periods || [];
  return Object.fromEntries(thu.map((p) => [p.n, p]));
};

async function calendarFor(user, from, to) {
  const school = await School.findById(user.school);
  const holidays = school?.holidays || [];
  const [courses, tt, leaves] = await Promise.all([
    Course.find({ teacher: user._id }), Timetable.findOne({ teacher: user._id }),
    LeaveRequest.find({ user: user._id, status: { $ne: 'rejected' }, endDate: { $gte: toDate(from) }, startDate: { $lte: toDate(to) } }),
  ]);
  const ev = [];
  for (const h of holidays) if (h.end >= from && h.start <= to) ev.push({ kind: 'holiday', date: h.start, end: h.end || h.start, title: h.name });
  for (const t of school?.terms || []) {
    if (between(t.start, from, to)) ev.push({ kind: 'term', date: t.start, title: `${t.name} starts` });
    if (between(t.end, from, to)) ev.push({ kind: 'term', date: t.end, title: `${t.name} ends` });
  }
  for (const l of leaves) ev.push({ kind: 'leave', date: iso(l.startDate), end: iso(l.endDate), title: `${l.leaveType.charAt(0).toUpperCase()}${l.leaveType.slice(1).replace(/_/g, ' ')} leave`, status: l.status });
  const courseOf = (e) => courses.find((c) => (e.course && String(e.course) === String(c._id)) || (c.classes || []).includes(e.className));
  for (const c of courses) {
    for (const w of c.weeks) {
      for (const a of w.assessments || []) {
        const d = a.date || (w.start ? addDays(w.start, 4) : null);
        if (d && between(d, from, to)) ev.push({ kind: 'assessment', date: d, title: a.title || a.kind, course: c.name, courseId: c._id, week: w.n });
      }
      if (w.start && w.start >= from && w.start <= to && w.topic) ev.push({ kind: 'week', date: w.start, title: `Week ${w.n}: ${w.topic}`, course: c.name, courseId: c._id, week: w.n });
    }
  }
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (weekday(d) > 4 || isHoliday(d, holidays)) continue;
    const inTerm = !(school?.terms || []).length || (school.terms || []).some((t) => between(d, t.start, t.end));
    if (!inTerm) continue;
    const times = periodTimes(school, d);
    for (const e of (tt?.entries || []).filter((x) => x.day === weekday(d))) {
      const c = courseOf(e);
      ev.push({ kind: 'lesson', date: d, period: e.period, start: times[e.period]?.start, endTime: times[e.period]?.end, title: e.subject || c?.name || e.className, className: e.className, room: e.room, course: c?.name, courseId: c?._id });
    }
  }
  ev.sort((a, b) => a.date.localeCompare(b.date) || (a.period || 0) - (b.period || 0));
  return { from, to, events: ev, periods: school?.periods || [], thursdayPeriods: school?.thursdayPeriods || [] };
}

// ---------- Admin: plan progress for every teacher ----------
async function progressFor(schoolId) {
  const school = await School.findById(schoolId);
  const today = todayIn(school?.timezone);
  const holidays = school?.holidays || [];
  const teachers = await User.find({ school: schoolId, role: 'teacher' }).select('name subject email').sort('name');
  const courses = await Course.find({ school: schoolId });
  const tts = await Timetable.find({ school: schoolId });
  const made = await ContentItem.find({ school: schoolId, course: { $ne: null } }).select('user contentType topic course week');
  return {
    today,
    teachers: teachers.map((t) => {
      const mine = courses.filter((c) => String(c.teacher) === String(t._id));
      const tt = tts.find((x) => String(x.teacher) === String(t._id));
      return {
        id: t._id, name: t.name, subject: t.subject, email: t.email,
        lessonsPerWeek: tt?.entries.length || 0,
        courses: mine.map((c) => {
          const weeks = [...c.weeks].filter((w) => w.start).sort((a, b) => a.n - b.n);
          const cur = weeks.find((w) => between(today, w.start, w.end)) || weeks.find((w) => w.start > today);
          const nxt = cur && weeks.find((w) => w.n > cur.n);
          const status = (w) => (w ? suggestionFor(c, w, made.filter((m) => String(m.user) === String(t._id)), tt, holidays) : null);
          const s1 = status(cur), s2 = status(nxt);
          // Whole term: every material the plan needs, and the part due by the end of this week.
          const mineMade = made.filter((m) => String(m.user) === String(t._id));
          const term = { ready: 0, total: 0, dueReady: 0, dueTotal: 0, weeksDone: 0, weeksBehind: 0 };
          for (const w of weeks) {
            const its = itemsForWeek(c, w, mineMade);
            const r = its.filter((i) => i.ready).length;
            term.ready += r; term.total += its.length;
            if (its.length && r === its.length) term.weeksDone += 1;
            if (cur && w.n <= cur.n) { term.dueReady += r; term.dueTotal += its.length; if (r < its.length) term.weeksBehind += 1; }
          }
          return {
            id: c._id, name: c.name, code: c.code, classes: c.classes, weeks: c.weeks.length,
            planned: c.weeks.filter((w) => w.topic).length, lessonPlans: c.weeks.filter((w) => w.lessonPlan).length,
            current: s1 && { n: s1.week, topic: s1.topic, ready: s1.ready, total: s1.total },
            next: s2 && { n: s2.week, topic: s2.topic, ready: s2.ready, total: s2.total },
            term, termWeeks: weeks.length,
          };
        }),
      };
    }),
  };
}

// ---------- Context for writing material for a week ----------
const clip = (s, n) => (s && s.length > n ? `${s.slice(0, n)}\n[...shortened...]` : s || '');
function readUpload(rel) {
  if (!rel) return null;
  const full = path.join(UPLOADS, rel);
  if (!full.startsWith(UPLOADS) || !fs.existsSync(full)) return null;
  return fs.readFileSync(full);
}

function contextFor(course, n) {
  const w = course.weeks.find((x) => x.n === Number(n));
  if (!w) return { context: '', pdfs: [] };
  const lines = [`This material is for week ${w.n} of the course "${course.name}"${course.code ? ` (${course.code})` : ''}${(course.classes || []).length ? `, classes ${course.classes.join(', ')}` : ''}.`];
  if (w.topic) lines.push(`Topic of the week: ${w.topic}`);
  if ((w.outcomes || []).length) lines.push(`Learning outcomes for this week:\n${w.outcomes.map((o) => `- ${o}`).join('\n')}`);
  if ((w.assessments || []).length) lines.push(`Assessments this week: ${w.assessments.map((a) => `${a.title || a.kind}${a.date ? ` on ${a.date}` : ''}`).join(', ')}`);
  if (w.notes) lines.push(`Teacher's notes for the week: ${w.notes}`);
  const pdfs = [];
  if (w.lessonPlan) {
    if (w.lessonPlan.text) lines.push(`The teacher's lesson plan for this week is below. Follow its activities, examples, order and timings.\n--- LESSON PLAN ---\n${clip(w.lessonPlan.text, 12000)}\n--- END OF LESSON PLAN ---`);
    else if (/pdf/i.test(w.lessonPlan.mime || w.lessonPlan.fileName || '')) {
      const b = readUpload(w.lessonPlan.filePath);
      if (b) { pdfs.push({ buffer: b, title: `Lesson plan week ${w.n}` }); lines.push('The teacher\'s lesson plan for this week is attached as a PDF. Follow its activities, examples, order and timings.'); }
    }
  }
  if (course.specText) lines.push(`Course specification (follow its outcomes and level):\n${clip(course.specText, 6000)}`);
  else if (course.specPath) {
    const b = readUpload(course.specPath);
    if (b) { pdfs.push({ buffer: b, title: 'Course specification' }); lines.push('The course specification is attached as a PDF. Follow its outcomes and level.'); }
  }
  return { context: lines.join('\n\n'), pdfs, week: w };
}

module.exports = { itemsForWeek, assignDates, suggestionsFor, calendarFor, progressFor, contextFor, addDays, weekStart, weekday, todayIn, schoolDays, termFor, UPLOADS };
