const router = require('express').Router();
const { body } = require('express-validator');
const { LeaveRequest, School } = require('../models');
const { STANDARD_LEAVE_TYPES, schoolDays } = require('../models/LeaveRequest');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const HttpError = require('../utils/httpError');
const { notify } = require('../services/notify');

router.use(requireAuth);

router.get('/types', requireRole('teacher', 'admin'), async (req, res, next) => {
  try {
    const school = await School.findById(req.user.school);
    res.json({ types: [...STANDARD_LEAVE_TYPES, ...((school && school.customLeaveTypes) || [])] });
  } catch (e) { next(e); }
});

// FR-08: leave can be requested from anywhere (no GPS check).
router.post(
  '/',
  requireRole('teacher'),
  body('leaveType').isString().trim().notEmpty(),
  body('startDate').isISO8601(),
  body('endDate').isISO8601(),
  body('reason').optional().isString().isLength({ max: 1000 }),
  validate,
  async (req, res, next) => {
    try {
      const { leaveType, startDate, endDate, reason } = req.body;
      const school = await School.findById(req.user.school);
      const allowed = [...STANDARD_LEAVE_TYPES, ...((school && school.customLeaveTypes) || [])];
      if (!allowed.includes(leaveType)) throw new HttpError(400, 'Unknown leave type');
      if (new Date(endDate) < new Date(startDate)) throw new HttpError(400, 'End date is before start date');
      if ((new Date(endDate) - new Date(startDate)) / 86400000 > 180) throw new HttpError(400, 'A leave request can be at most 180 days');
      if (!schoolDays(new Date(startDate), new Date(endDate))) throw new HttpError(400, 'These dates are all on the weekend');
      // One request per period: no overlap with a request that is waiting or already approved.
      const clash = await LeaveRequest.findOne({ user: req.user._id, status: { $in: ['pending', 'approved'] }, startDate: { $lte: new Date(endDate) }, endDate: { $gte: new Date(startDate) } });
      if (clash) throw new HttpError(409, 'You already have a leave request for some of these days');
      const leave = await LeaveRequest.create({ user: req.user._id, school: req.user.school, leaveType, startDate, endDate, reason });
      res.status(201).json({ leave, message: 'Leave request submitted, awaiting approval' });
    } catch (e) { next(e); }
  }
);

router.get('/me', requireRole('teacher'), async (req, res, next) => {
  try {
    res.json({ leaves: await LeaveRequest.find({ user: req.user._id }).sort('-createdAt') });
  } catch (e) { next(e); }
});

router.get('/', requireRole('admin'), async (req, res, next) => {
  try {
    const filter = { school: req.user.school };
    if (req.query.status) filter.status = req.query.status;
    const leaves = await LeaveRequest.find(filter).populate('user', 'name subject').populate('reviewedBy', 'name').sort('-createdAt');
    res.json({ leaves });
  } catch (e) { next(e); }
});

// FR-14
router.put(
  '/:id',
  requireRole('admin'),
  body('decision').isIn(['approved', 'rejected']),
  body('note').optional().isString(),
  validate,
  async (req, res, next) => {
    try {
      const leave = await LeaveRequest.findOne({ _id: req.params.id, school: req.user.school });
      if (!leave) throw new HttpError(404, 'Leave request not found');
      if (leave.status !== 'pending') throw new HttpError(409, 'This request has already been decided');
      leave.status = req.body.decision;
      leave.reviewedBy = req.user._id;
      leave.reviewedAt = new Date();
      leave.reviewNote = req.body.note;
      await leave.save();
      const d = (x) => new Date(x).toISOString().slice(0, 10);
      await notify({ school: leave.school, to: leave.user, kind: 'leave', link: '/teacher/leave',
        title: `Your ${leave.leaveType} leave was ${leave.status}`,
        body: `${d(leave.startDate)} to ${d(leave.endDate)}${leave.reviewNote ? `. Note: ${leave.reviewNote}` : ''}` });
      res.json({ leave });
    } catch (e) { next(e); }
  }
);

module.exports = router;
