// Demo data: 4 universities and 3 schools in Bahrain, 1 ministry user, 1 admin per institution,
// teachers, 3 weeks of attendance, leave requests, problem reports and resources.
// University coordinates are the published campus points (Wikipedia geodata, checked October 2026);
// University of Bahrain (Sakhir) is approximate. School coordinates are demo values.
// Admins can set an exact gate point in Settings.
const { School, User, AttendanceRecord, LeaveRequest, ProblemReport, Resource, ContentItem, Course, Timetable } = require('./models');
const { localParts } = require('./utils/time');

const PASSWORD = 'Password123!';

const SCHOOLS = [
  { key: 'asu', name: 'Applied Science University', type: 'university', location: 'Al Eker, Bahrain', gpsLatitude: 26.143282, gpsLongitude: 50.614942, gpsRadiusMetres: 250 },
  { key: 'uob', name: 'University of Bahrain (demo)', type: 'university', location: 'Sakhir', gpsLatitude: 26.0515, gpsLongitude: 50.5106, gpsRadiusMetres: 400 },
  { key: 'poly', name: 'Bahrain Polytechnic (demo)', type: 'university', location: 'Isa Town', gpsLatitude: 26.16500, gpsLongitude: 50.54556, gpsRadiusMetres: 300 },
  { key: 'ahlia', name: 'Ahlia University (demo)', type: 'university', location: 'Manama', gpsLatitude: 26.2359, gpsLongitude: 50.5930, gpsRadiusMetres: 250 },
  { key: 'isa', name: 'Isa Town Secondary School (demo)', type: 'school', location: 'Isa Town', gpsLatitude: 26.1736, gpsLongitude: 50.5478, gpsRadiusMetres: 150 },
  { key: 'hamad', name: 'Hamad Town Primary School (demo)', type: 'school', location: 'Hamad Town', gpsLatitude: 26.1153, gpsLongitude: 50.5069, gpsRadiusMetres: 150 },
  { key: 'muharraq', name: 'Muharraq Intermediate School (demo)', type: 'school', location: 'Muharraq', gpsLatitude: 26.2572, gpsLongitude: 50.6119, gpsRadiusMetres: 120 },
];

const TEACHERS = {
  asu: [['Dr. Sara Al-Mahmood', 'Mathematics 2'], ['Dr. Ahmed Janahi', 'Computer Science'], ['Ms. Noor Hasan', 'English'], ['Mr. Khalid Buali', 'Statistics'], ['Dr. Fatima Salman', 'Physics']],
  uob: [['Dr. Hamad Al-Khalifa', 'Engineering Mathematics'], ['Dr. Mona Al-Sayed', 'Information Systems'], ['Dr. Yaser Al-Aali', 'Physics'], ['Ms. Rana Abdulla', 'English'], ['Dr. Isa Matar', 'Computer Engineering'], ['Dr. Aysha Murad', 'Statistics']],
  poly: [['Mr. Faisal Al-Jowder', 'ICT'], ['Ms. Sarah Bucheeri', 'Business'], ['Mr. Mahmood Hubail', 'Engineering Technology'], ['Ms. Latifa Kanoo', 'English']],
  ahlia: [['Dr. Nabeel Shams', 'Computer Science'], ['Dr. Hanan Al-Asfoor', 'Accounting'], ['Ms. Shaikha Rashid', 'English'], ['Dr. Jaffar Ebrahim', 'Mathematics'], ['Dr. Muna Al-Zayani', 'Law']],
  isa: [['Mr. Ali Radhi', 'Mathematics'], ['Ms. Maryam Isa', 'Arabic'], ['Mr. Yusuf Kamal', 'Physics'], ['Ms. Huda Aman', 'Chemistry'], ['Mr. Hasan Faraj', 'IT'], ['Ms. Zainab Ali', 'English']],
  hamad: [['Ms. Layla Saeed', 'Mathematics'], ['Ms. Amal Nasser', 'Science'], ['Mr. Jassim Omar', 'Arabic'], ['Ms. Reem Adel', 'English']],
  muharraq: [['Mr. Omar Sultan', 'Mathematics'], ['Ms. Dana Khalifa', 'Science'], ['Mr. Salman Rashid', 'Social Studies'], ['Ms. Hessa Yaqoob', 'English'], ['Mr. Adel Mansoor', 'ICT']],
};

// working = usable units, required = what the school needs. Balance = working - required.
const RESOURCES = {
  asu: [['Projectors', 'physical', 'AV', 40, 42, 38, 4], ['Laptops', 'physical', 'IT', 60, 75, 70, 5], ['Lab microscopes', 'physical', 'Science', 20, 20, 17, 3], ['LMS licences', 'digital', 'Software', 300, 320, 320, 0]],
  uob: [['Projectors', 'physical', 'AV', 90, 96, 88, 8], ['Laptops', 'physical', 'IT', 120, 110, 101, 9], ['Lab microscopes', 'physical', 'Science', 45, 52, 50, 2], ['LMS licences', 'digital', 'Software', 900, 900, 900, 0]],
  poly: [['Projectors', 'physical', 'AV', 50, 44, 41, 3], ['Laptops', 'physical', 'IT', 80, 96, 92, 4], ['Lab microscopes', 'physical', 'Science', 10, 8, 7, 1], ['LMS licences', 'digital', 'Software', 400, 380, 380, 0]],
  ahlia: [['Projectors', 'physical', 'AV', 35, 40, 39, 1], ['Laptops', 'physical', 'IT', 50, 44, 40, 4], ['Lab microscopes', 'physical', 'Science', 8, 6, 5, 1], ['LMS licences', 'digital', 'Software', 250, 260, 260, 0]],
  isa: [['Projectors', 'physical', 'AV', 30, 28, 22, 6], ['Laptops', 'physical', 'IT', 40, 30, 26, 4], ['Lab microscopes', 'physical', 'Science', 15, 22, 21, 1], ['Whiteboards', 'physical', 'Classroom', 35, 38, 38, 0]],
  hamad: [['Projectors', 'physical', 'AV', 20, 26, 25, 1], ['Laptops', 'physical', 'IT', 25, 18, 15, 3], ['Whiteboards', 'physical', 'Classroom', 25, 20, 18, 2], ['Reading tablets', 'physical', 'IT', 40, 50, 49, 1]],
  muharraq: [['Projectors', 'physical', 'AV', 25, 20, 16, 4], ['Laptops', 'physical', 'IT', 30, 36, 35, 1], ['Lab microscopes', 'physical', 'Science', 12, 8, 6, 2], ['Reading tablets', 'physical', 'IT', 30, 22, 20, 2]],
};

const PROBLEMS = [
  ['maintenance', 'Air conditioner not cooling in room 12', 'The AC in room 12 has not been cooling since Sunday. Classes are uncomfortable after 10am.'],
  ['safety', 'Loose handrail on stairwell B', 'The handrail between the first and second floor is loose.'],
  ['it', 'Projector in lab 2 shows no signal', 'HDMI connection works on laptop but projector shows no signal.'],
  ['student_behaviour', 'Repeated disruption in Grade 10B', 'Two students repeatedly disrupt lessons. Requesting support from the social worker.'],
  ['hr', 'Timetable clash on Wednesdays', 'I am scheduled for two classes at the same time in period 3 on Wednesdays.'],
  ['maintenance', 'Water leak in staff toilet', 'Leak under the sink in the ground floor staff toilet.'],
];

const LEAVES = [['annual', 'Family travel'], ['sick', 'Medical appointment'], ['emergency', 'Family emergency'], ['study', 'Exam for my master\'s degree'], ['bereavement', 'Death in the family']];

// Deterministic pseudo-random so the demo looks the same every time.
let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

async function seedDatabase({ log = console.log } = {}) {
  await Promise.all([School, User, LeaveRequest, ProblemReport, Resource, ContentItem, Course, Timetable].map((M) => M.deleteMany({})));
  // Attendance deletes are blocked in the app; the seed drops the collection directly.
  await AttendanceRecord.collection.deleteMany({});

  const passwordHash = await User.hashPassword(PASSWORD);
  await User.create({ name: 'Ministry of Education Analyst', email: 'ministry@academicflow.bh', role: 'ministry', passwordHash });

  const today = new Date();
  for (const s of SCHOOLS) {
    const school = await School.create({ ...s, customLeaveTypes: s.type === 'university' ? ['conference'] : [] });
    const admin = await User.create({ name: `${s.name.split(' (')[0]} Admin`, email: `admin.${s.key}@academicflow.bh`, role: 'admin', school: school._id, passwordHash });

    const teachers = [];
    for (const [i, [name, subject]] of TEACHERS[s.key].entries()) {
      const email = i === 0 ? `teacher.${s.key}@academicflow.bh` : `${name.toLowerCase().replace(/^(dr|mr|ms)\.\s*/, '').replace(/[^a-z]+/g, '.')}@${s.key}.academicflow.bh`;
      teachers.push(await User.create({ name, subject, email, role: 'teacher', school: school._id, passwordHash }));
    }

    // Attendance: last 21 days, working days only (Sun to Thu), not including today.
    const reliability = { asu: 0.95, uob: 0.91, poly: 0.88, ahlia: 0.93, isa: 0.9, hamad: 0.93, muharraq: 0.84 }[s.key];
    const records = [];
    for (let d = 21; d >= 1; d--) {
      const day = new Date(today.getTime() - d * 86400000);
      const { date } = localParts(day, school.timezone);
      const wd = new Date(`${date}T12:00:00Z`).getUTCDay();
      if (wd === 5 || wd === 6) continue;
      for (const t of teachers) {
        const r = rnd();
        if (r > reliability) continue; // absent, no record
        const late = r > reliability - 0.08;
        const inH = late ? 7 : 6, inM = late ? 35 + Math.floor(rnd() * 30) : 30 + Math.floor(rnd() * 25);
        const clockIn = new Date(`${date}T${String(inH).padStart(2, '0')}:${String(inM % 60).padStart(2, '0')}:00+03:00`);
        const clockOut = new Date(`${date}T13:${String(Math.floor(rnd() * 50) + 10)}:00+03:00`);
        records.push({ user: t._id, school: school._id, date, clockIn, clockOut, gpsVerified: true,
          clockInDistanceMetres: Math.floor(rnd() * s.gpsRadiusMetres * 0.8), status: late ? 'late' : 'present', overrides: [] });
      }
    }
    // One audited override, so the audit trail is not empty in the demo.
    if (records.length) {
      const r = records[records.length - 1];
      r.overrides.push({ by: admin._id, at: new Date(), reason: 'GPS failed on teacher phone; confirmed present at the gate by the duty supervisor', field: 'status', oldValue: 'late', newValue: 'present' });
      r.status = 'present';
    }
    await AttendanceRecord.insertMany(records);

    // Leave requests
    for (let i = 0; i < Math.min(teachers.length, 4); i++) {
      const [type, reason] = LEAVES[(i + s.key.length) % LEAVES.length];
      const start = new Date(today.getTime() + (i - 1) * 3 * 86400000);
      const end = new Date(start.getTime() + (1 + (i % 3)) * 86400000);
      const status = i === 0 ? 'approved' : i === 3 ? 'rejected' : 'pending';
      await LeaveRequest.create({ user: teachers[i]._id, school: school._id, leaveType: type, startDate: start, endDate: end, reason, status,
        ...(status !== 'pending' ? { reviewedBy: admin._id, reviewedAt: new Date(), reviewNote: status === 'rejected' ? 'Exam week, please choose other dates' : undefined } : {}) });
    }

    // Problem reports
    const nProblems = { asu: 3, uob: 5, poly: 4, ahlia: 2, isa: 5, hamad: 2, muharraq: 6 }[s.key];
    for (let i = 0; i < nProblems; i++) {
      const [category, title, description] = PROBLEMS[(i + s.key.length) % PROBLEMS.length];
      const status = i % 3 === 0 ? 'resolved' : i % 3 === 1 ? 'in_progress' : 'open';
      await ProblemReport.create({ user: teachers[i % teachers.length]._id, school: school._id, category, title, description, status, resolvedAt: status === 'resolved' ? new Date() : undefined });
    }

    // Resources
    for (const [name, kind, category, requiredQty, totalQty, workingQty, faultyQty] of RESOURCES[s.key]) {
      await Resource.create({ school: school._id, name, kind, category, requiredQty, totalQty, workingQty, faultyQty });
    }
    log(`Seeded ${s.name}: ${teachers.length} teachers, ${records.length} attendance records`);
  }

  await require('./seedPlanning').ensurePlanningDemo({ log });
  await require('./seedTerm').ensureTermDemo({ log });
  await require('./seedNotices').ensureNoticesDemo({ log });
  await require('./seedExtras').ensureRichDemo({ log });
  await require('./seedExtras').keepDemoFresh({ log });
  await require('./seedTerm').keepTermFresh({ log });
  await require('./savedAi').applyToLibrary({ log });

  log('\nDemo logins (password for all: Password123!)');
  log('  Ministry:  ministry@academicflow.bh');
  log('  Admin:     admin.asu@academicflow.bh   (also admin.uob / admin.poly / admin.ahlia / admin.isa / admin.hamad / admin.muharraq)');
  log('  Teacher:   teacher.asu@academicflow.bh (also teacher.isa / teacher.hamad / teacher.muharraq)');
}

module.exports = { seedDatabase, PASSWORD, SCHOOLS };
