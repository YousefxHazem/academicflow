// School and university Word templates. Teachers add their own; administrators add templates for
// the whole school. Each template can be for every material or only some types.
const fs = require('fs');
const path = require('path');
const router = require('express').Router();
const multer = require('multer');
const { body } = require('express-validator');
const { DocTemplate } = require('../models');
const { CONTENT_TYPES } = require('../models/ContentItem');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const HttpError = require('../utils/httpError');
const { readTemplate } = require('../services/doc/wordTemplate');
const { UPLOADS } = require('../services/planning');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /\.(docx|dotx)$/i.test(file.originalname);
    cb(ok ? null : new HttpError(400, 'Please choose a Word file (.docx or .dotx)'), ok);
  },
});
router.use(requireAuth, requireRole('teacher', 'admin'));

const view = (d, user) => ({
  _id: d._id, name: d.name, types: d.types, fileName: d.fileName, fields: d.fields, hasContentMarker: d.hasContentMarker,
  scope: d.owner ? 'mine' : 'school', canEdit: user.role === 'admin' ? !d.owner : String(d.owner) === String(user._id),
  preview: (d.text || '').split('\n').slice(0, 12).join('\n'), createdAt: d.createdAt,
});
const visible = (user) => (user.role === 'admin' ? { school: user.school, owner: null } : { school: user.school, $or: [{ owner: user._id }, { owner: null }] });
const types = (v) => {
  const list = Array.isArray(v) ? v : String(v || '').split(',');
  return list.map((x) => String(x).trim()).filter((x) => CONTENT_TYPES.includes(x));
};

router.get('/', async (req, res, next) => {
  try { res.json({ templates: (await DocTemplate.find(visible(req.user)).sort('-createdAt')).map((d) => view(d, req.user)) }); } catch (e) { next(e); }
});

router.post('/', upload.single('file'), body('name').optional().isString().isLength({ max: 120 }), validate, async (req, res, next) => {
  try {
    if (!req.file) throw new HttpError(400, 'Choose a Word file (.docx or .dotx)');
    let info;
    try { info = await readTemplate(req.file.buffer); } catch { throw new HttpError(400, 'This file could not be read as a Word document'); }
    const mine = req.user.role === 'teacher';
    const dir = path.join(UPLOADS, 'templates', String(req.user.school));
    fs.mkdirSync(dir, { recursive: true });
    const ext = /\.dotx$/i.test(req.file.originalname) ? 'dotx' : 'docx';
    const name = `${mine ? req.user._id : 'school'}-${Date.now()}.${ext}`;
    fs.writeFileSync(path.join(dir, name), req.file.buffer);
    const d = await DocTemplate.create({
      school: req.user.school, owner: mine ? req.user._id : undefined, addedBy: req.user._id,
      name: (req.body.name || req.file.originalname.replace(/\.(docx|dotx)$/i, '')).trim().slice(0, 120) || 'Template',
      types: types(req.body.types), fileName: req.file.originalname, filePath: `templates/${req.user.school}/${name}`, ...info,
    });
    res.status(201).json({ template: view(d, req.user) });
  } catch (e) { next(e); }
});

async function editable(req) {
  const d = await DocTemplate.findOne({ _id: req.params.id, school: req.user.school });
  if (!d) throw new HttpError(404, 'Template not found');
  const ok = req.user.role === 'admin' ? !d.owner : String(d.owner) === String(req.user._id);
  if (!ok) throw new HttpError(403, 'Only the person who added this template can change it');
  return d;
}

router.patch('/:id', body('name').optional().isString().trim().isLength({ min: 1, max: 120 }), validate, async (req, res, next) => {
  try {
    const d = await editable(req);
    if (req.body.name) d.name = req.body.name;
    if (req.body.types !== undefined) d.types = types(req.body.types);
    await d.save();
    res.json({ template: view(d, req.user) });
  } catch (e) { next(e); }
});

router.delete('/:id', async (req, res, next) => {
  try { const d = await editable(req); await d.deleteOne(); res.json({ ok: true }); } catch (e) { next(e); }
});

router.get('/:id/file', async (req, res, next) => {
  try {
    const d = await DocTemplate.findOne({ _id: req.params.id, ...visible(req.user) });
    const full = d && path.join(UPLOADS, d.filePath);
    if (!full || !full.startsWith(UPLOADS) || !fs.existsSync(full)) throw new HttpError(404, 'Template not found');
    res.download(full, d.fileName || 'template.docx');
  } catch (e) { next(e); }
});

// Which template a new material uses: the one the teacher chose; "none"; or, by default, the
// teacher's newest own template for that material, then the school's newest for it.
async function pickTemplate(user, contentType, choice) {
  if (choice === 'none') return null;
  const forType = { $or: [{ types: { $size: 0 } }, { types: contentType }] };
  if (choice && choice !== 'auto') {
    if (!/^[a-f0-9]{24}$/i.test(choice)) throw new HttpError(400, 'Unknown template');
    const d = await DocTemplate.findOne({ _id: choice, school: user.school, $or: [{ owner: user._id }, { owner: null }] });
    if (!d) throw new HttpError(404, 'Template not found');
    return d;
  }
  return (await DocTemplate.findOne({ school: user.school, owner: user._id, ...forType }).sort('-createdAt'))
    || DocTemplate.findOne({ school: user.school, owner: null, ...forType }).sort('-createdAt');
}

module.exports = router;
module.exports.pickTemplate = pickTemplate;
