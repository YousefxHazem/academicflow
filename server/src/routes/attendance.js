const router = require('express').Router();
const { body } = require('express-validator');
const { AttendanceRecord, School, User } = require('../models');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const { haversineMetres } = require('../utils/haversine');
const { localParts } = require('../utils/time');
const HttpError = require('../utils/httpError');

router.use(requireAuth);

async function checkLocation(user, lat, lng) {
  const school = await School.findById(user.school);
  if (!school) throw new HttpError(400, 'Your account is not linked to a school');
  const distance = haversineMetres(lat, lng, school.gpsLatitude, school.gpsLongitude);
  // FR-07: reject if outside the configured tolerance radius (decided on the server, not the client)
  if (distance > school.gpsRadiusMetres) {
    throw new HttpError(403, `You are ${Math.round(distance)} m from the school gate. Clock-in is allowed within ${school.gpsRadiusMetres} m.`, {
      distanceMetres: Math.round(distance), radiusMetres: school.gpsRadiusMetres,
    });
  }
  return { school, distance: Math.round(distance) };
}

const gpsRules = [body('lat').isFloat({ min: -90, max: 90 }), body('lng').isFloat({ min: -180, max: 180 }), validate];

// FR-06, FR-07
router.post('/clockin', requireRole('teacher'), gpsRules, async (req, res, next) => {
  try {
    const { school, distance } = await checkLocation(req.user, Number(req.body.lat), Number(req.body.lng));
    const now = new Date();
    const { date, time } = localParts(now, school.timezone);
    const existing = await AttendanceRecord.findOne({ user: req.user._id, date });
    if (existing && existing.clockIn) throw new HttpError(409, 'You have already clocked in today');
    const record = existing || new AttendanceRecord({ user: req.user._id, school: school._id, date });
    record.clockIn = now;
    record.clockInDistanceMetres = distance;
    record.gpsVerified = true;
    record.status = time > school.dayStartTime ? 'late' : 'present';
    await record.save();
    res.status(201).json({ record, message: `Clock-in confirmed at ${time}` });
  } catch (e) { next(e); }
});

router.post('/clockout', requireRole('teacher'), gpsRules, async (req, res, next) => {
  try {
    const { school, distance } = await checkLocation(req.user, Number(req.body.lat), Number(req.body.lng));
    const now = new Date();
    const { date, time } = localParts(now, school.timezone);
    const record = await AttendanceRecord.findOne({ user: req.user._id, date });
    if (!record || !record.clockIn) throw new HttpError(400, 'You have not clocked in today');
    if (record.clockOut) throw new HttpError(409, 'You have already clocked out today');
    record.clockOut = now;
    record.clockOutDistanceMetres = distance;
    await record.save();
    res.json({ record, message: `Clock-out confirmed at ${time}` });
  } catch (e) { next(e); }
});

// FR-10
router.get('/me', requireRole('teacher'), async (req, res, next) => {
  try {
    const records = await AttendanceRecord.find({ user: req.user._id }).sort('-date').limit(60);
    res.json({ records });
  } catch (e) { next(e); }
});

// FR-11
router.get('/school', requireRole('admin'), async (req, res, next) => {
  try {
    const filter = { school: req.user.school };
    if (req.query.date) filter.date = req.query.date;
    const records = await AttendanceRecord.find(filter).populate('user', 'name email subject').populate('overrides.by', 'name').sort('-date').limit(500);
    res.json({ records });
  } catch (e) { next(e); }
});

// FR-12: manual override with reason; appended to the non-deletable audit trail.
router.post(
  '/override',
  requireRole('admin'),
  body('userId').isMongoId(),
  body('date').matches(/^\d{4}-\d{2}-\d{2}$/),
  body('field').isIn(['clockIn', 'clockOut', 'status']),
  body('value').exists(),
  body('reason').isString().trim().isLength({ min: 5 }).withMessage('A reason of at least 5 characters is required'),
  validate,
  async (req, res, next) => {
    try {
      const { userId, date, field, value, reason } = req.body;
      const teacher = await User.findOne({ _id: userId, school: req.user.school, role: 'teacher' });
      if (!teacher) throw new HttpError(404, 'Teacher not found in your school');

      let newValue = value;
      if (field === 'status') {
        if (!['present', 'late', 'absent', 'on_leave'].includes(value)) throw new HttpError(400, 'Invalid status');
      } else {
        newValue = new Date(value);
        if (Number.isNaN(newValue.getTime())) throw new HttpError(400, 'Invalid time');
      }

      let record = await AttendanceRecord.findOne({ user: userId, date });
      if (!record) record = new AttendanceRecord({ user: userId, school: req.user.school, date, gpsVerified: false });
      const oldValue = record[field] ?? null;
      record[field] = newValue;
      record.overrides.push({ by: req.user._id, reason, field, oldValue, newValue });
      await record.save();
      res.status(201).json({ record });
    } catch (e) { next(e); }
  }
);

// Audit trail view (read-only)
router.get('/audit', requireRole('admin'), async (req, res, next) => {
  try {
    const records = await AttendanceRecord.find({ school: req.user.school, 'overrides.0': { $exists: true } })
      .populate('user', 'name').populate('overrides.by', 'name').lean();
    const entries = records.flatMap((r) => r.overrides.map((o) => ({
      recordId: r._id, teacher: r.user?.name, date: r.date, ...o, by: o.by?.name,
    }))).sort((a, b) => new Date(b.at) - new Date(a.at));
    res.json({ entries });
  } catch (e) { next(e); }
});

module.exports = router;
