// Demo planning data: school calendar and bell times, a timetable for every teacher, and full term
// plans (with lesson plans) for the demo teachers. Each school gets it once only, so a database
// that is already in use (local mode) gains the demo plans without losing anything.
const { School, User, Course, Timetable, ContentItem } = require('./models');
const { assignDates } = require('./services/planning');
const { SAMPLE_DECK } = require('./services/samples');

const TERM = { name: 'Term 1', start: '2026-09-06', end: '2027-01-14' };
const HOLIDAYS = [
  { name: 'Bahrain National Day', start: '2026-12-16', end: '2026-12-17' },
  { name: 'Winter break (demo dates)', start: '2026-12-20', end: '2026-12-31' },
];
const PERIODS = [['07:15', '08:00'], ['08:00', '08:45'], ['08:45', '09:30'], ['09:50', '10:35'], ['10:35', '11:20'], ['11:20', '12:05'], ['12:05', '12:50'], ['13:05', '13:50']].map(([start, end], i) => ({ n: i + 1, start, end }));
const THURSDAY = [['07:00', '07:40'], ['07:40', '08:20'], ['08:20', '09:00'], ['09:25', '10:05'], ['10:05', '10:45'], ['10:45', '11:25'], ['11:25', '12:05'], ['12:20', '13:00']].map(([start, end], i) => ({ n: i + 1, start, end }));

const lp = (topic, n) => `Lesson plan, week ${n}: ${topic}
Session 1 (2 periods)
- Starter (5 min): short puzzle linked to ${topic.toLowerCase()}, students work in pairs.
- Teacher explanation (15 min): key idea with two worked examples on the board.
- Pair work (20 min): Your Turn questions, then check answers together.
- Worksheet part A (25 min): individual practice, teacher supports weaker students.
- Exit ticket (5 min): one question on a mini whiteboard.
Session 2 (2 periods)
- Recap (5 min), worked example 3 (harder case), worksheet parts B and C, Kahoot check, summary.`;

// [topic, outcomes, assessments, revision]
const UNI = [
  ['Review of differentiation', ['Understand the main rules of differentiation']],
  ['Antiderivatives', ['Understand integration as the reverse of differentiation']],
  ['Rules for indefinite integrals', ['Understand the power, sum and constant rules for integrals']],
  ['Integration by substitution', ['Understand how to choose a substitution u']],
  ['Definite integrals', ['Understand how to evaluate a definite integral'], [{ kind: 'quiz', title: 'Quiz 1' }]],
  ['The fundamental theorem of calculus', ['Understand the link between derivatives and integrals']],
  ['Area between curves', ['Understand how to find the area between two curves']],
  ['Revision for Test 1', [], [{ kind: 'test', title: 'Test 1' }], true],
  ['Integration by parts', ['Understand the integration by parts formula', 'Understand how to choose u and dv with LIATE']],
  ['Integration by parts with limits', ['Understand how to use integration by parts for definite integrals'], [{ kind: 'quiz', title: 'Quiz 2' }]],
  ['Partial fractions', ['Understand how to split a fraction into partial fractions']],
  ['Trigonometric integrals', ['Understand integrals of powers of sin and cos']],
  ['Volumes of revolution', ['Understand how to find a volume of revolution']],
  ['Improper integrals', ['Understand integrals with infinite limits'], [{ kind: 'quiz', title: 'Quiz 3' }]],
  ['Revision', [], [], true],
  ['Revision for the final exam', [], [], true],
  ['Final exam', [], [{ kind: 'exam', title: 'Final exam' }], true],
];
const PRECALC = [
  ['Functions and graphs', ['Understand domain and range']], ['Linear functions', ['Understand gradient and intercept']],
  ['Quadratic functions', ['Understand the graph of a quadratic']], ['Polynomials', ['Understand polynomial division']],
  ['Rational functions', ['Understand asymptotes'], [{ kind: 'quiz', title: 'Quiz 1' }]], ['Exponential functions', ['Understand growth and decay']],
  ['Logarithms', ['Understand the laws of logarithms']], ['Revision for Test 1', [], [{ kind: 'test', title: 'Test 1' }], true],
  ['Trigonometric ratios', ['Understand sin, cos and tan in right triangles']], ['The unit circle', ['Understand angles in radians'], [{ kind: 'quiz', title: 'Quiz 2' }]],
  ['Trigonometric graphs', ['Understand amplitude and period']], ['Trigonometric identities', ['Understand the main identities']],
  ['Sequences and series', ['Understand arithmetic and geometric sequences']], ['Limits (introduction)', ['Understand the idea of a limit'], [{ kind: 'quiz', title: 'Quiz 3' }]],
  ['Revision', [], [], true], ['Revision for the final exam', [], [], true], ['Final exam', [], [{ kind: 'exam', title: 'Final exam' }], true],
];
const SCHOOL_MATHS = [
  ['Fractions, decimals and percentages', ['1.1 Understand how to convert between fractions, decimals and percentages']],
  ['Simple interest', ['1.2 Understand how to calculate simple interest']],
  ['Compound interest', ['1.2 Understand how to calculate compound interest'], [{ kind: 'quiz', title: 'Quiz 1' }]],
  ['Percentage change', ['1.2 Understand percentage increase and decrease']],
  ['Direct and inverse proportion', ['1.3 Understand direct and inverse proportion'], [{ kind: 'test', title: 'Test 1' }]],
  ['Combined events', ['2.1 Understand probabilities of combined events']],
  ['Two-way tables', ['2.2 Understand how to use two-way tables']],
  ['Venn diagrams', ['2.2 Understand how to use Venn diagrams'], [{ kind: 'quiz', title: 'Quiz 2' }]],
  ['Tree diagrams', ['2.2 Understand how to use tree diagrams']],
  ['Pie charts', ['3.1 Understand how to construct pie charts'], [{ kind: 'quiz', title: 'Quiz 3' }]],
  ['Scatter diagrams and line of best fit', ['3.1 Understand scatter diagrams and correlation']],
  ['Grouped data and the modal group', ['3.2 Understand grouped frequency tables']],
  ['Mean of grouped data', ['3.2 Understand how to estimate the mean of grouped data'], [{ kind: 'test', title: 'Test 2' }]],
  ['Distance-time graphs', ['4.1 Understand distance-time graphs']],
  ['Velocity-time graphs', ['4.2 Understand velocity-time graphs'], [{ kind: 'quiz', title: 'Quiz 4' }]],
  ['Revision for the final exam', [], [], true],
  ['Final exam', [], [{ kind: 'exam', title: 'Final exam' }], true],
];

function weeksFrom(list, withPlansUpTo) {
  const raw = list.map(([topic, outcomes, assessments = [], revision = false], i) => ({ n: i + 1, topic, outcomes, assessments, revision }));
  return assignDates(raw, { termStart: TERM.start, holidays: HOLIDAYS }).map((w) => {
    // Assessments fall on the Thursday of their week.
    w.assessments = w.assessments.map((a) => ({ ...a, date: new Date(new Date(`${w.start}T12:00:00Z`).getTime() + 4 * 86400000).toISOString().slice(0, 10) }));
    if (w.n <= withPlansUpTo && !w.revision) w.lessonPlan = { source: 'written', text: lp(w.topic, w.n), updatedAt: new Date() };
    return w;
  });
}

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

async function ensurePlanningDemo({ log = () => {} } = {}) {
  const schools = await School.find();
  for (const school of schools) {
    if (school.demoPlanningAdded) continue;
    if (!(school.terms || []).length) school.terms = [TERM];
    if (!(school.holidays || []).length) school.holidays = HOLIDAYS;
    if (!(school.periods || []).length) school.periods = PERIODS;
    if (!(school.thursdayPeriods || []).length) school.thursdayPeriods = THURSDAY;
    school.demoPlanningAdded = true;
    await school.save();

    const teachers = await User.find({ school: school._id, role: 'teacher' }).sort('createdAt');
    const uni = school.type === 'university';
    for (const [ti, t] of teachers.entries()) {
      const demo = ti === 0 && /^teacher\./.test(t.email);
      let courses = [];
      if (demo && !(await Course.exists({ teacher: t._id }))) {
        if (uni) {
          courses.push(await Course.create({ teacher: t._id, school: school._id, code: 'MATH 202', name: t.subject || 'Mathematics 2', classes: ['Section 1', 'Section 2'], gradeLevel: 'Year 2', weeks: weeksFrom(UNI, 9),
            specText: 'MATH 202 covers integration: antiderivatives, substitution, definite integrals, integration by parts, partial fractions, trigonometric integrals, volumes and improper integrals. Students should show every step of working.' }));
          courses.push(await Course.create({ teacher: t._id, school: school._id, code: 'MATH 101', name: 'Pre-calculus', classes: ['Section 3'], gradeLevel: 'Foundation year', weeks: weeksFrom(PRECALC, 10) }));
        } else {
          courses.push(await Course.create({ teacher: t._id, school: school._id, code: 'APM201', name: 'General Mathematics 3', classes: ['11.GE', '11.GM1'], gradeLevel: 'Grade 11', weeks: weeksFrom(SCHOOL_MATHS, 9),
            specText: 'Unit outcomes: LO1 ratio, proportion and financial maths; LO2 probability with two-way tables, Venn and tree diagrams; LO3 pie charts, scatter diagrams and grouped data; LO4 distance-time and velocity-time graphs.' }));
        }
        // Week 9 materials are already made, so "Next up" points at week 10.
        const c0 = courses[0], w9 = c0.weeks.find((w) => w.n === 9);
        for (const type of ['presentation', 'worksheet']) {
          await ContentItem.create({ user: t._id, school: school._id, contentType: type, topic: w9.topic, gradeLevel: c0.classes[0], course: c0._id, week: 9, savedToLibrary: true, model: 'offline-sample',
            contentText: type === 'presentation' ? SAMPLE_DECK(w9.topic, c0.name) : `# Worksheet: ${w9.topic}\n\n1. Practice question one\n2. Practice question two` });
        }
      }
      if (await Timetable.exists({ teacher: t._id })) continue;
      const entries = [];
      if (courses.length) {
        // A realistic week for the demo teacher.
        const [a, b] = courses;
        const slots = uni
          ? [[0, 1, a, 0], [0, 2, a, 0], [1, 4, b || a, b ? 0 : 1], [2, 1, a, 1], [2, 2, a, 1], [3, 5, b || a, b ? 0 : 1], [4, 2, a, 0]]
          : [[0, 3, a, 0], [0, 4, a, 0], [1, 5, a, 0], [1, 6, a, 0], [4, 1, a, 0], [2, 1, a, 1], [2, 2, a, 1], [3, 5, a, 1], [3, 6, a, 1], [4, 7, a, 1]];
        for (const [day, period, c, k] of slots) entries.push({ day, period, className: c.classes[k] || c.classes[0], subject: c.code ? `${c.code} ${c.name}` : c.name, room: uni ? (c === courses[1] ? 'B-105' : ['A-214', 'A-118'][k] || 'A-214') : `Room ${k ? 14 : 12}`, course: c._id });
      } else {
        const n = 6 + Math.floor(rnd() * 5);
        const used = new Set();
        for (let i = 0; i < n; i++) {
          const day = Math.floor(rnd() * 5), period = 1 + Math.floor(rnd() * 7);
          if (used.has(`${day}-${period}`)) continue;
          used.add(`${day}-${period}`);
          entries.push({ day, period, className: uni ? `Section ${1 + Math.floor(rnd() * 4)}` : `${10 + Math.floor(rnd() * 3)}.${['GE', 'GM1', 'S1', 'C2'][Math.floor(rnd() * 4)]}`, subject: t.subject, room: uni ? `B-${100 + Math.floor(rnd() * 40)}` : `Room ${1 + Math.floor(rnd() * 30)}` });
        }
      }
      await Timetable.create({ school: school._id, teacher: t._id, entries });
    }
    log(`Planning demo added for ${school.name}`);
  }
}

module.exports = { ensurePlanningDemo, weeksFrom, lp, TERM, HOLIDAYS, PERIODS, THURSDAY };
