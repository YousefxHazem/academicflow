// Term planning: "Next up" suggestions and the calendar for teachers, plan progress for admins.
const router = require('express').Router();
const { query } = require('express-validator');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const { suggestionsFor, calendarFor, progressFor, addDays, weekStart, todayIn } = require('../services/planning');
const { School } = require('../models');

router.use(requireAuth);

router.get('/next', requireRole('teacher'), async (req, res, next) => {
  try { res.json(await suggestionsFor(req.user)); } catch (e) { next(e); }
});

router.get('/calendar', requireRole('teacher'),
  query('from').optional().matches(/^\d{4}-\d{2}-\d{2}$/), query('to').optional().matches(/^\d{4}-\d{2}-\d{2}$/), validate,
  async (req, res, next) => {
    try {
      const school = await School.findById(req.user.school);
      const from = req.query.from || weekStart(todayIn(school?.timezone));
      let to = req.query.to || addDays(from, 6);
      if (to < from) to = from;
      if (to > addDays(from, 45)) to = addDays(from, 45); // at most about six weeks per request
      res.json(await calendarFor(req.user, from, to));
    } catch (e) { next(e); }
  });

router.get('/progress', requireRole('admin'), async (req, res, next) => {
  try { res.json(await progressFor(req.user.school)); } catch (e) { next(e); }
});

module.exports = router;
