// Messages and notices. Administrators write to all teachers or chosen ones, see who has read them
// and who pressed "Got it", and read short replies. Teachers see their inbox and answer.
const router = require('express').Router();
const { body } = require('express-validator');
const { Notification, User } = require('../models');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const HttpError = require('../utils/httpError');

router.use(requireAuth);
const me = (n, uid) => n.recipients.find((r) => String(r.user) === String(uid));

// Teacher inbox (newest first) with this teacher's own state.
const forTeacher = (n, uid) => {
  const r = me(n, uid) || {};
  return {
    _id: n._id, kind: n.kind, title: n.title, body: n.body, urgent: n.urgent, allowReplies: n.allowReplies, link: n.link,
    from: n.from ? { name: n.from.name } : null, createdAt: n.createdAt,
    readAt: r.readAt, ackAt: r.ackAt,
    replies: n.replies.filter((x) => String(x.user) === String(uid)).map((x) => ({ text: x.text, at: x.at })),
  };
};

router.get('/mine', requireRole('teacher'), async (req, res, next) => {
  try {
    const list = await Notification.find({ 'recipients.user': req.user._id }).populate('from', 'name').sort('-createdAt').limit(100);
    const items = list.map((n) => forTeacher(n, req.user._id));
    res.json({ items, unread: items.filter((x) => !x.readAt).length, urgent: items.filter((x) => x.urgent && !x.ackAt).length });
  } catch (e) { next(e); }
});

router.get('/count', async (req, res, next) => {
  try {
    if (req.user.role === 'teacher') {
      const unread = await Notification.countDocuments({ recipients: { $elemMatch: { user: req.user._id, readAt: null } } });
      return res.json({ unread });
    }
    if (req.user.role === 'admin') {
      const list = await Notification.find({ school: req.user.school, from: req.user._id, 'replies.seenBySender': false }).select('replies');
      return res.json({ unread: list.reduce((n, x) => n + x.replies.filter((r) => !r.seenBySender).length, 0) });
    }
    res.json({ unread: 0 });
  } catch (e) { next(e); }
});

router.post('/read-all', requireRole('teacher'), async (req, res, next) => {
  try {
    await Notification.updateMany({ recipients: { $elemMatch: { user: req.user._id, readAt: null } } },
      { $set: { 'recipients.$[r].readAt': new Date() } }, { arrayFilters: [{ 'r.user': req.user._id, 'r.readAt': null }] });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.post('/:id/read', requireRole('teacher'), async (req, res, next) => {
  try {
    const n = await Notification.findOne({ _id: req.params.id, 'recipients.user': req.user._id });
    if (!n) throw new HttpError(404, 'Message not found');
    const r = me(n, req.user._id); if (!r.readAt) { r.readAt = new Date(); await n.save(); }
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.post('/:id/ack', requireRole('teacher'), async (req, res, next) => {
  try {
    const n = await Notification.findOne({ _id: req.params.id, 'recipients.user': req.user._id });
    if (!n) throw new HttpError(404, 'Message not found');
    const r = me(n, req.user._id); r.readAt = r.readAt || new Date(); r.ackAt = r.ackAt || new Date(); await n.save();
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.post('/:id/replies', requireRole('teacher'), body('text').isString().trim().isLength({ min: 1, max: 1000 }), validate, async (req, res, next) => {
  try {
    const n = await Notification.findOne({ _id: req.params.id, 'recipients.user': req.user._id });
    if (!n) throw new HttpError(404, 'Message not found');
    if (!n.allowReplies) throw new HttpError(403, 'Replies are not open for this message');
    const r = me(n, req.user._id); r.readAt = r.readAt || new Date();
    n.replies.push({ user: req.user._id, text: req.body.text });
    await n.save();
    res.status(201).json({ ok: true });
  } catch (e) { next(e); }
});

// ---------- Administrators ----------
router.post('/', requireRole('admin'),
  body('title').isString().trim().isLength({ min: 2, max: 160 }),
  body('body').optional().isString().isLength({ max: 4000 }),
  body('everyone').optional().isBoolean(),
  body('to').optional().isArray({ max: 500 }),
  body('urgent').optional().isBoolean(),
  body('allowReplies').optional().isBoolean(),
  validate,
  async (req, res, next) => {
    try {
      const filter = { school: req.user.school, role: 'teacher' };
      if (!req.body.everyone) filter._id = { $in: (req.body.to || []).filter((x) => /^[a-f0-9]{24}$/i.test(String(x))) };
      const teachers = await User.find(filter).select('_id');
      if (!teachers.length) throw new HttpError(400, 'Choose at least one teacher');
      const n = await Notification.create({ school: req.user.school, from: req.user._id, kind: 'message', title: req.body.title, body: req.body.body || '',
        urgent: Boolean(req.body.urgent), allowReplies: Boolean(req.body.allowReplies), everyone: Boolean(req.body.everyone),
        recipients: teachers.map((t) => ({ user: t._id })) });
      res.status(201).json({ notification: n, recipients: teachers.length });
    } catch (e) { next(e); }
  });

// Sent messages with read and "Got it" counts.
router.get('/sent', requireRole('admin'), async (req, res, next) => {
  try {
    const list = await Notification.find({ school: req.user.school, kind: 'message' }).populate('from', 'name').sort('-createdAt').limit(100);
    res.json({ items: list.map((n) => ({
      _id: n._id, title: n.title, body: n.body, urgent: n.urgent, allowReplies: n.allowReplies, everyone: n.everyone, createdAt: n.createdAt, from: n.from?.name,
      total: n.recipients.length, read: n.recipients.filter((r) => r.readAt).length, acked: n.recipients.filter((r) => r.ackAt).length,
      replies: n.replies.length, newReplies: n.replies.filter((r) => !r.seenBySender).length,
    })) });
  } catch (e) { next(e); }
});

// One message: every teacher's state and the replies. Opening it marks the replies as seen.
router.get('/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const n = await Notification.findOne({ _id: req.params.id, school: req.user.school }).populate('recipients.user', 'name subject').populate('replies.user', 'name').populate('from', 'name');
    if (!n) throw new HttpError(404, 'Message not found');
    const out = n.toObject();
    if (n.replies.some((r) => !r.seenBySender)) { await Notification.updateOne({ _id: n._id }, { $set: { 'replies.$[].seenBySender': true } }); }
    res.json({ notification: out });
  } catch (e) { next(e); }
});

router.delete('/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const r = await Notification.deleteOne({ _id: req.params.id, school: req.user.school, kind: 'message' });
    if (!r.deletedCount) throw new HttpError(404, 'Message not found');
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
