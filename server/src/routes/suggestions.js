// Suggestions for the dashboard of whoever is signed in, and AI advice built from them.
const router = require('express').Router();
const { requireAuth } = require('../middleware/auth');
const S = require('../services/suggestions');

router.use(requireAuth);
const forUser = (req) => (req.user.role === 'admin' ? S.forAdmin(req.user) : req.user.role === 'teacher' ? S.forTeacher(req.user) : S.forMinistry(['university', 'school'].includes(req.query.type) ? req.query.type : undefined));

router.get('/', async (req, res, next) => {
  try { res.json(await forUser(req)); } catch (e) { next(e); }
});
router.post('/advice', async (req, res, next) => {
  try {
    const { suggestions } = await forUser(req);
    res.json(await S.advice(req.user.role, suggestions, req.body?.lang === 'ar' ? 'ar' : 'en'));
  } catch (e) { next(e); }
});

module.exports = router;
