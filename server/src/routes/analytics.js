const router = require('express').Router();
const { requireAuth, requireRole } = require('../middleware/auth');
const { schoolDashboard, ministryDashboard } = require('../services/analytics');

router.use(requireAuth);

// FR-17
router.get('/school', requireRole('admin'), async (req, res, next) => {
  try { res.json(await schoolDashboard(req.user.school)); } catch (e) { next(e); }
});

// FR-18, FR-19, FR-20
router.get('/ministry', requireRole('ministry'), async (req, res, next) => {
  const type = ['university', 'school'].includes(req.query.type) ? req.query.type : undefined;
  try { res.json(await ministryDashboard(type)); } catch (e) { next(e); }
});

module.exports = router;
