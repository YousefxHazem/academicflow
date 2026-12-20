// Timetables. The school administrator uploads (from a spreadsheet the browser has already read)
// or edits each teacher's weekly timetable; a teacher can read their own.
const router = require('express').Router();
const { body } = require('express-validator');
const { Timetable, User, Course } = require('../models');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const HttpError = require('../utils/httpError');
const { notify } = require('../services/notify');
const changed = (school, to) => notify({ school, to, kind: 'timetable', link: '/teacher/calendar', title: 'Your timetable was updated', body: 'Open your calendar to see the new lessons.' });

router.use(requireAuth);

const DAYS = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tuesday: 2, wed: 3, wednesday: 3, thu: 4, thursday: 4, 'الأحد': 0, 'الاثنين': 1, 'الإثنين': 1, 'الثلاثاء': 2, 'الأربعاء': 3, 'الخميس': 4 };
const dayOf = (v) => (typeof v === 'number' ? v : DAYS[String(v || '').trim().toLowerCase()] ?? (Number.isInteger(Number(v)) ? Number(v) : undefined));
const clean = (entries) => (entries || []).map((e) => ({
  day: dayOf(e.day), period: Number(e.period), className: e.className ? String(e.className).slice(0, 40) : undefined,
  subject: e.subject ? String(e.subject).slice(0, 80) : undefined, room: e.room ? String(e.room).slice(0, 40) : undefined,
  course: e.course || undefined,
})).filter((e) => Number.isInteger(e.day) && e.day >= 0 && e.day <= 4 && Number.isInteger(e.period) && e.period >= 1 && e.period <= 12);

router.get('/mine', requireRole('teacher'), async (req, res, next) => {
  try { res.json({ timetable: await Timetable.findOne({ teacher: req.user._id }) }); } catch (e) { next(e); }
});

router.get('/', requireRole('admin'), async (req, res, next) => {
  try {
    const [teachers, tts, courses] = await Promise.all([
      User.find({ school: req.user.school, role: 'teacher' }).select('name subject email').sort('name'),
      Timetable.find({ school: req.user.school }).populate('updatedBy', 'name'),
      Course.find({ school: req.user.school }).select('name code classes teacher'),
    ]);
    res.json({ teachers, timetables: tts, courses });
  } catch (e) { next(e); }
});

router.put('/:teacherId', requireRole('admin'), body('entries').isArray({ max: 80 }), validate, async (req, res, next) => {
  try {
    const t = await User.findOne({ _id: req.params.teacherId, school: req.user.school, role: 'teacher' });
    if (!t) throw new HttpError(404, 'Teacher not found');
    const timetable = await Timetable.findOneAndUpdate({ teacher: t._id },
      { school: req.user.school, teacher: t._id, entries: clean(req.body.entries), updatedBy: req.user._id }, { upsert: true, new: true, runValidators: true });
    await changed(req.user.school, t._id);
    res.json({ timetable });
  } catch (e) { next(e); }
});

// Rows from a CSV or Excel file: teacher (email or full name), day, period, class, subject, room.
// Only the teachers named in the file are replaced; everyone else keeps their timetable.
router.post('/import', requireRole('admin'), body('rows').isArray({ min: 1, max: 3000 }), validate, async (req, res, next) => {
  try {
    const teachers = await User.find({ school: req.user.school, role: 'teacher' }).select('name email');
    const norm = (s) => String(s || '').trim().toLowerCase().replace(/^(dr|mr|ms|mrs|prof)\.?\s+/, '').replace(/\s+/g, ' ');
    const find = (v) => teachers.find((t) => t.email.toLowerCase() === String(v || '').trim().toLowerCase() || norm(t.name) === norm(v));
    const groups = new Map(); const problems = [];
    req.body.rows.forEach((r, i) => {
      const t = find(r.teacher);
      if (!t) { problems.push({ row: i + 2, error: `Teacher "${r.teacher || ''}" not found` }); return; }
      const [e] = clean([r]);
      if (!e) { problems.push({ row: i + 2, error: 'Day must be Sunday to Thursday and period a number' }); return; }
      if (!groups.has(String(t._id))) groups.set(String(t._id), []);
      groups.get(String(t._id)).push(e);
    });
    for (const [id, entries] of groups) {
      await Timetable.findOneAndUpdate({ teacher: id }, { school: req.user.school, teacher: id, entries, updatedBy: req.user._id }, { upsert: true, runValidators: true });
    }
    await changed(req.user.school, [...groups.keys()]);
    res.json({ updated: groups.size, lessons: [...groups.values()].reduce((n, l) => n + l.length, 0), problems: problems.slice(0, 50) });
  } catch (e) { next(e); }
});

module.exports = router;
