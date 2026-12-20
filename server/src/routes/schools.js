const router = require('express').Router();
const { body } = require('express-validator');
const { School } = require('../models');
const { STANDARD_LEAVE_TYPES } = require('../models/LeaveRequest');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const HttpError = require('../utils/httpError');

router.use(requireAuth);

router.get('/mine', requireRole('teacher', 'admin'), async (req, res, next) => {
  try {
    const school = await School.findById(req.user.school);
    res.json({ school, standardLeaveTypes: STANDARD_LEAVE_TYPES });
  } catch (e) { next(e); }
});

// FR-13: admin configures the GPS tolerance radius (and gate location) for their school.
router.patch(
  '/mine',
  requireRole('admin'),
  body('gpsRadiusMetres').optional().isInt({ min: 10, max: 5000 }),
  body('gpsLatitude').optional().isFloat({ min: -90, max: 90 }),
  body('gpsLongitude').optional().isFloat({ min: -180, max: 180 }),
  body('dayStartTime').optional().matches(/^\d{2}:\d{2}$/),
  body('customLeaveTypes').optional().isArray(),
  body(['terms', 'holidays']).optional().isArray({ max: 60 }),
  body(['terms.*.start', 'terms.*.end', 'holidays.*.start', 'holidays.*.end']).optional().matches(/^\d{4}-\d{2}-\d{2}$/),
  body(['periods', 'thursdayPeriods']).optional().isArray({ max: 12 }),
  body(['periods.*.start', 'periods.*.end', 'thursdayPeriods.*.start', 'thursdayPeriods.*.end']).optional().matches(/^\d{2}:\d{2}$/),
  validate,
  async (req, res, next) => {
    try {
      const allowed = ['gpsRadiusMetres', 'gpsLatitude', 'gpsLongitude', 'dayStartTime', 'customLeaveTypes', 'location', 'terms', 'holidays', 'periods', 'thursdayPeriods'];
      const school = await School.findById(req.user.school);
      if (!school) throw new HttpError(404, 'School not found');
      for (const k of allowed) if (req.body[k] !== undefined) school[k] = req.body[k];
      await school.save();
      res.json({ school });
    } catch (e) { next(e); }
  }
);

router.get('/', requireRole('ministry'), async (_req, res, next) => {
  try { res.json({ schools: await School.find().sort('name') }); } catch (e) { next(e); }
});

module.exports = router;
