// School admins manage the teacher accounts of their own school.
const router = require('express').Router();
const { body } = require('express-validator');
const { User } = require('../models');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth, requireRole('admin'));

router.get('/', async (req, res, next) => {
  try {
    const users = await User.find({ school: req.user.school, role: 'teacher' }).sort('name');
    res.json({ users });
  } catch (e) { next(e); }
});

router.post(
  '/',
  body('name').isString().trim().notEmpty(),
  body('email').isEmail(),
  body('password').isLength({ min: 8 }),
  body('subject').optional().isString(),
  validate,
  async (req, res, next) => {
    try {
      const user = await User.create({
        name: req.body.name,
        email: req.body.email,
        subject: req.body.subject,
        role: 'teacher',
        school: req.user.school,
        passwordHash: await User.hashPassword(req.body.password),
      });
      res.status(201).json({ user });
    } catch (e) { next(e); }
  }
);

module.exports = router;
