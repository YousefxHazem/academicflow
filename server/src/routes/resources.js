const router = require('express').Router();
const { body } = require('express-validator');
const { Resource } = require('../models');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const HttpError = require('../utils/httpError');

router.use(requireAuth, requireRole('admin'));

const qty = ['requiredQty', 'totalQty', 'workingQty', 'faultyQty'];
const rules = [
  body('name').optional().isString().trim().notEmpty(),
  body('kind').optional().isIn(['physical', 'digital']),
  body('category').optional().isString(),
  ...qty.map((q) => body(q).optional().isInt({ min: 0 })),
  validate,
];

// FR-16
router.get('/', async (req, res, next) => {
  try { res.json({ resources: await Resource.find({ school: req.user.school }).sort('name') }); } catch (e) { next(e); }
});

router.post('/', body('name').isString().trim().notEmpty(), rules, async (req, res, next) => {
  try {
    const data = { school: req.user.school };
    for (const k of ['name', 'kind', 'category', ...qty]) if (req.body[k] !== undefined) data[k] = req.body[k];
    res.status(201).json({ resource: await Resource.create(data) });
  } catch (e) { next(e); }
});

router.patch('/:id', rules, async (req, res, next) => {
  try {
    const r = await Resource.findOne({ _id: req.params.id, school: req.user.school });
    if (!r) throw new HttpError(404, 'Resource not found');
    for (const k of ['name', 'kind', 'category', ...qty]) if (req.body[k] !== undefined) r[k] = req.body[k];
    await r.save();
    res.json({ resource: r });
  } catch (e) { next(e); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const r = await Resource.findOneAndDelete({ _id: req.params.id, school: req.user.school });
    if (!r) throw new HttpError(404, 'Resource not found');
    res.status(204).end();
  } catch (e) { next(e); }
});

module.exports = router;
