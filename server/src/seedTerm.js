// Demo data for a whole term at Applied Science University: every teacher has a term plan, and each
// one is at a different point (ahead, on track, behind), so the administrator's plan progress has
// something real to show. Added once; a database already in use keeps everything it has.
const { User, Course, Timetable, ContentItem } = require('./models');
const { weeksFrom, lp } = require('./seedPlanning');
const { itemsForWeek, todayIn } = require('./services/planning');
const { SAMPLE_DECK, SAMPLE_LESSON, GENERIC } = require('./services/samples');

const W = (t, o, a = [], r = false) => [t, [o], a, r];
const R = (t, a = []) => [t, [], a, true];
const Q = (n) => [{ kind: 'quiz', title: `Quiz ${n}` }];
const TEST = [{ kind: 'test', title: 'Test 1' }];
const FINAL = [R('Revision for the final exam'), R('Final exam', [{ kind: 'exam', title: 'Final exam' }])];

const SUBJECTS = {
  'ahmed.janahi': { code: 'CSC 215', name: 'Programming 2', classes: ['Section 1', 'Section 2'], level: 'Year 2', weeks: [
    W('Review of programming basics', 'Understand variables, selection and loops'), W('Functions and parameters', 'Understand how to write and call functions'),
    W('Arrays', 'Understand one-dimensional arrays'), W('Two-dimensional arrays', 'Understand tables of data', Q(1)),
    W('Strings', 'Understand string methods'), W('Classes and objects', 'Understand how to define a class'),
    W('Constructors', 'Understand how objects are created'), R('Revision for Test 1', TEST),
    W('Encapsulation', 'Understand private fields with getters and setters'), W('Inheritance', 'Understand subclasses and super', Q(2)),
    W('Polymorphism', 'Understand overriding methods'), W('Interfaces', 'Understand abstract types'),
    W('Exceptions', 'Understand try, catch and finally'), W('Files', 'Understand reading and writing text files', Q(3)),
    R('Revision'), ...FINAL] },
  'noor.hasan': { code: 'ENG 102', name: 'Academic Writing', classes: ['Section 4'], level: 'Year 1', weeks: [
    W('The academic paragraph', 'Understand topic sentences and support'), W('Paraphrasing', 'Understand how to paraphrase without copying'),
    W('Summarising', 'Understand how to summarise a source'), W('Comparison essays', 'Understand compare and contrast structure', Q(1)),
    W('Cause and effect essays', 'Understand cause and effect language'), W('Using sources', 'Understand in-text citations'),
    W('Referencing in APA', 'Understand a reference list'), R('Revision for Test 1', TEST),
    W('Argument essays', 'Understand claims, reasons and evidence'), W('Counter-arguments', 'Understand how to answer the other side', Q(2)),
    W('Introductions and conclusions', 'Understand how to open and close an essay'), W('Editing and proofreading', 'Understand common grammar errors'),
    W('Research reports', 'Understand the parts of a short report'), W('Presenting findings', 'Understand how to present a report', Q(3)),
    R('Revision'), ...FINAL] },
  'khalid.buali': { code: 'STAT 201', name: 'Statistics', classes: ['Section 1'], level: 'Year 2', weeks: [
    W('Types of data', 'Understand qualitative and quantitative data'), W('Displaying data', 'Understand histograms and box plots'),
    W('Measures of centre', 'Understand mean, median and mode'), W('Measures of spread', 'Understand variance and standard deviation', Q(1)),
    W('Probability', 'Understand basic probability rules'), W('Conditional probability', 'Understand dependent events'),
    W('Discrete distributions', 'Understand expected value'), R('Revision for Test 1', TEST),
    W('The binomial distribution', 'Understand binomial probabilities'), W('The normal distribution', 'Understand z-scores', Q(2)),
    W('Sampling', 'Understand sampling methods'), W('Confidence intervals', 'Understand an interval for a mean'),
    W('Hypothesis testing', 'Understand null and alternative hypotheses'), W('Correlation and regression', 'Understand a line of best fit', Q(3)),
    R('Revision'), ...FINAL] },
  'fatima.salman': { code: 'PHYS 101', name: 'Physics 1', classes: ['Section 2', 'Section 5'], level: 'Foundation year', weeks: [
    W('Units and measurement', 'Understand SI units and uncertainty'), W('Motion in a straight line', 'Understand displacement, velocity and acceleration'),
    W('Equations of motion', 'Understand the SUVAT equations'), W('Vectors and projectiles', 'Understand motion in two dimensions', Q(1)),
    W("Newton's laws", 'Understand force and acceleration'), W('Friction and circular motion', 'Understand centripetal force'),
    W('Work and energy', 'Understand kinetic and potential energy'), R('Revision for Test 1', TEST),
    W('Power and efficiency', 'Understand the rate of doing work'), W('Momentum', 'Understand conservation of momentum', Q(2)),
    W('Collisions', 'Understand elastic and inelastic collisions'), W('Rotational motion', 'Understand torque'),
    W('Oscillations', 'Understand simple harmonic motion'), W('Waves', 'Understand wave speed, frequency and wavelength', Q(3)),
    R('Revision'), ...FINAL] },
};
// Weeks made so far, relative to the current week: negative is behind, positive is ahead.
const PACE = { 'ahmed.janahi': -3, 'noor.hasan': 2, 'khalid.buali': 0, 'fatima.salman': 1, sara: -1 };

const text = (type, topic, grade) => (type === 'presentation' ? SAMPLE_DECK(topic, grade)
  : type === 'lesson_plan' ? SAMPLE_LESSON(topic, grade)
  : GENERIC(type === 'quiz' ? 'Quiz' : type === 'mock_exam' ? 'Mock exam' : 'Worksheet', topic, grade, ['Section A', 'Section B']));

// Writes the lesson plans and materials of every week up to "upTo", dated as if made before each week.
async function fillCourse(course, teacher, upTo) {
  const docs = [];
  for (const w of course.weeks) {
    if (w.n > upTo) continue;
    if (!w.revision && !w.lessonPlan) w.lessonPlan = { source: 'written', text: lp(w.topic, w.n), updatedAt: new Date() };
    const made = await ContentItem.find({ course: course._id, week: w.n }).select('contentType topic course week');
    const when = new Date(new Date(`${w.start}T08:00:00Z`).getTime() - 3 * 86400000);
    for (const it of itemsForWeek(course, w, made)) {
      if (it.ready || it.type === 'lesson_plan') continue;
      docs.push({ user: teacher._id, school: teacher.school, contentType: it.type, topic: it.topic, gradeLevel: course.classes[0], course: course._id, week: w.n,
        savedToLibrary: true, model: 'offline-sample', contentText: text(it.type, it.topic, course.name), createdAt: when, updatedAt: when });
    }
  }
  course.markModified('weeks'); await course.save();
  if (docs.length) await ContentItem.collection.insertMany(docs);
  return docs.length;
}

function currentWeek(course, today) {
  const ws = [...course.weeks].filter((w) => w.start).sort((a, b) => a.n - b.n);
  const cur = ws.find((w) => w.start <= today && today <= w.end) || ws.find((w) => w.start > today) || ws[ws.length - 1];
  return cur ? cur.n : 1;
}

async function ensureTermDemo({ log = () => {} } = {}) {
  const admin = await User.findOne({ email: 'admin.asu@academicflow.bh' });
  if (!admin) return;
  const teachers = await User.find({ school: admin.school, role: 'teacher' });
  const ahmed = teachers.find((t) => t.email.startsWith('ahmed.janahi@'));
  if (!ahmed || (await Course.exists({ teacher: ahmed._id }))) return;
  for (const t of teachers) {
    const key = t.email.split('@')[0];
    const s = SUBJECTS[key];
    if (!s) continue;
    const c = await Course.create({ teacher: t._id, school: t.school, code: s.code, name: s.name, classes: s.classes, gradeLevel: s.level, weeks: weeksFrom(s.weeks, 0) });
    // A real weekly timetable for this course instead of random periods.
    const slots = [[0, 3, 0], [0, 4, 0], [1, 2, 1], [2, 5, 0], [3, 1, 1], [3, 2, 1], [4, 6, 0]];
    const entries = slots.map(([day, period, k]) => ({ day, period, className: s.classes[k] || s.classes[0], subject: `${s.code} ${s.name}`, room: `C-${200 + period * 3}`, course: c._id }));
    await Timetable.deleteMany({ teacher: t._id });
    await Timetable.create({ school: t.school, teacher: t._id, entries });
  }
  log('Whole-term demo plans added for Applied Science University');
}

// Every start: keep each demo teacher at the same point of the plan (ahead, on track or behind),
// so the demo looks the same whatever the date. Only missing material is added, nothing is removed.
async function keepTermFresh({ log = () => {} } = {}) {
  const admin = await User.findOne({ email: 'admin.asu@academicflow.bh' });
  if (!admin) return;
  const today = todayIn('Asia/Bahrain');
  let n = 0;
  for (const t of await User.find({ school: admin.school, role: 'teacher' })) {
    const key = t.email === 'teacher.asu@academicflow.bh' ? 'sara' : t.email.split('@')[0];
    if (!(key in PACE)) continue;
    for (const c of await Course.find({ teacher: t._id })) n += await fillCourse(c, t, currentWeek(c, today) + PACE[key]);
  }
  if (n) log(`Term plans brought up to date (${n} materials)`);
}

module.exports = { ensureTermDemo, keepTermFresh };
