const router = require('express').Router();
const { body } = require('express-validator');
const rateLimit = require('express-rate-limit');
const { User } = require('../models');
const validate = require('../middleware/validate');
const { requireAuth, signToken } = require('../middleware/auth');
const HttpError = require('../utils/httpError');

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

router.post(
  '/login',
  loginLimiter,
  body('email').isEmail(),
  body('password').isString().notEmpty(),
  validate,
  async (req, res, next) => {
    try {
      const user = await User.findOne({ email: req.body.email.toLowerCase() }).select('+passwordHash').populate('school', 'name');
      if (!user || !(await user.checkPassword(req.body.password))) throw new HttpError(401, 'Incorrect email or password');
      res.json({ token: signToken(user), user: user.toJSON() });
    } catch (e) { next(e); }
  }
);

router.get('/me', requireAuth, async (req, res) => {
  await req.user.populate('school');
  res.json({ user: req.user });
});

module.exports = router;
