const path = require('path');
const fs = require('fs');
const router = require('express').Router();
const multer = require('multer');
const { body } = require('express-validator');
const { ProblemReport } = require('../models');
const { CATEGORIES } = require('../models/ProblemReport');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const HttpError = require('../utils/httpError');
const { notify } = require('../services/notify');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads', 'problems');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Photo is optional; images only, 5 MB max.
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(file.mimetype.startsWith('image/') ? null : new HttpError(400, 'Photo must be an image'), file.mimetype.startsWith('image/')),
});

router.use(requireAuth);

// FR-09
router.post(
  '/',
  requireRole('teacher'),
  upload.single('photo'),
  body('category').isIn(CATEGORIES),
  body('title').isString().trim().notEmpty(),
  body('description').isString().trim().notEmpty(),
  validate,
  async (req, res, next) => {
    try {
      const report = await ProblemReport.create({
        user: req.user._id,
        school: req.user.school,
        category: req.body.category,
        title: req.body.title,
        description: req.body.description,
        photoPath: req.file ? `problems/${req.file.filename}` : undefined,
      });
      res.status(201).json({ report });
    } catch (e) { next(e); }
  }
);

router.get('/me', requireRole('teacher'), async (req, res, next) => {
  try { res.json({ reports: await ProblemReport.find({ user: req.user._id }).sort('-createdAt') }); } catch (e) { next(e); }
});

// FR-15
router.get('/', requireRole('admin'), async (req, res, next) => {
  try {
    const filter = { school: req.user.school };
    if (req.query.status) filter.status = req.query.status;
    res.json({ reports: await ProblemReport.find(filter).populate('user', 'name').sort('-createdAt') });
  } catch (e) { next(e); }
});

router.patch(
  '/:id',
  requireRole('admin'),
  body('status').isIn(['open', 'in_progress', 'resolved']),
  body('adminNote').optional().isString(),
  validate,
  async (req, res, next) => {
    try {
      const report = await ProblemReport.findOne({ _id: req.params.id, school: req.user.school });
      if (!report) throw new HttpError(404, 'Report not found');
      const before = report.status;
      report.status = req.body.status;
      if (req.body.adminNote !== undefined) report.adminNote = req.body.adminNote;
      report.resolvedAt = req.body.status === 'resolved' ? new Date() : undefined;
      await report.save();
      if (before !== report.status) {
        const word = { open: 'reopened', in_progress: 'being worked on', resolved: 'resolved' }[report.status];
        await notify({ school: report.school, to: report.user, kind: 'problem', link: '/teacher/problems',
          title: `Your report "${report.title}" is ${word}`, body: report.adminNote || '' });
      }
      res.json({ report });
    } catch (e) { next(e); }
  }
);

// Photo download, restricted to the reporter's school admin or the reporter.
router.get('/:id/photo', async (req, res, next) => {
  try {
    const report = await ProblemReport.findById(req.params.id);
    if (!report || !report.photoPath) throw new HttpError(404, 'No photo');
    const own = String(report.user) === String(req.user._id);
    const admin = req.user.role === 'admin' && String(report.school) === String(req.user.school);
    if (!own && !admin) throw new HttpError(403, 'Not allowed');
    res.sendFile(path.join(UPLOAD_DIR, path.basename(report.photoPath)));
  } catch (e) { next(e); }
});

module.exports = router;
