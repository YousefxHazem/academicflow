// "Ask AcademicFlow": a teacher asks a question and gets an answer drawn from their own
// term plans and saved materials, with the passages it used (see services/rag).
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const { requireAuth, requireRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const rag = require('../services/rag');

const limiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false });

router.use(requireAuth, requireRole('teacher'));

router.post('/', limiter, body('question').isString().trim().isLength({ min: 3, max: 500 }), validate, async (req, res, next) => {
  try {
    res.json(await rag.ask(req.user._id, req.body.question));
  } catch (e) { next(e); }
});

module.exports = router;
