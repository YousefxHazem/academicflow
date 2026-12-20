// Teacher courses and term plans: weeks, learning outcomes, assessments, lesson plans and the
// course specification. Teachers only ever see and change their own courses.
const fs = require('fs');
const path = require('path');
const router = require('express').Router();
const multer = require('multer');
const { body } = require('express-validator');
const { Course, School, ContentItem } = require('../models');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const HttpError = require('../utils/httpError');
const { assignDates, termFor, todayIn, UPLOADS } = require('../services/planning');
const { readPlan } = require('../services/planImport');

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = file.mimetype === 'application/pdf' || file.mimetype === DOCX || /\.(pdf|docx)$/i.test(file.originalname);
    cb(ok ? null : new HttpError(400, 'Please choose a PDF or Word (.docx) file'), ok);
  },
});

router.use(requireAuth, requireRole('teacher'));

async function mine(req) {
  const c = await Course.findOne({ _id: req.params.id, teacher: req.user._id });
  if (!c) throw new HttpError(404, 'Course not found');
  return c;
}
function save(file, courseId, prefix) {
  const dir = path.join(UPLOADS, 'courses', String(courseId));
  fs.mkdirSync(dir, { recursive: true });
  const ext = /\.docx$/i.test(file.originalname) ? 'docx' : 'pdf';
  const name = `${prefix}-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(dir, name), file.buffer);
  return `courses/${courseId}/${name}`;
}
const isPdf = (f) => f.mimetype === 'application/pdf' || /\.pdf$/i.test(f.originalname);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// Lean view for lists (no long texts).
const summary = (c) => ({
  _id: c._id, code: c.code, name: c.name, classes: c.classes, gradeLevel: c.gradeLevel, needs: c.needs,
  weeks: c.weeks.length, planned: c.weeks.filter((w) => w.topic).length, lessonPlans: c.weeks.filter((w) => w.lessonPlan).length,
  hasSpec: Boolean(c.specText || c.specPath), specFileName: c.specFileName, updatedAt: c.updatedAt,
});
// Full view: week lesson plans keep their text out of the payload unless asked.
const full = (c) => {
  const o = c.toObject();
  o.weeks = o.weeks.sort((a, b) => a.n - b.n).map(({ otherPlans = [], ...w }) => ({ ...w, otherPlans: otherPlans.length,
    lessonPlan: w.lessonPlan ? { ...w.lessonPlan, text: undefined, hasText: Boolean(w.lessonPlan.text) } : w.lessonPlan }));
  o.specText = undefined; o.hasSpec = Boolean(c.specText || c.specPath); o.hasSpecText = Boolean(c.specText);
  return o;
};

router.get('/', async (req, res, next) => {
  try { res.json({ courses: (await Course.find({ teacher: req.user._id }).sort('name')).map(summary) }); } catch (e) { next(e); }
});

router.post('/',
  body('name').isString().trim().isLength({ min: 2, max: 120 }),
  body('code').optional().isString().isLength({ max: 30 }),
  body('classes').optional().isArray({ max: 12 }),
  body('gradeLevel').optional().isString().isLength({ max: 100 }),
  validate,
  async (req, res, next) => {
    try {
      const c = await Course.create({ teacher: req.user._id, school: req.user.school, name: req.body.name, code: req.body.code,
        classes: (req.body.classes || []).map(String).filter(Boolean), gradeLevel: req.body.gradeLevel });
      res.status(201).json({ course: full(c) });
    } catch (e) { next(e); }
  });

router.get('/:id', async (req, res, next) => {
  try { res.json({ course: full(await mine(req)) }); } catch (e) { next(e); }
});

// Save course details and/or the whole week list. Week dates are filled in from the school
// calendar (term start, holidays) for any week without a date.
router.patch('/:id',
  body('name').optional().isString().trim().isLength({ min: 2, max: 120 }),
  body('classes').optional().isArray({ max: 12 }),
  body('needs').optional().isArray({ max: 6 }),
  body('weeks').optional().isArray({ max: 52 }),
  body('specText').optional().isString().isLength({ max: 60000 }),
  validate,
  async (req, res, next) => {
    try {
      const c = await mine(req);
      for (const k of ['name', 'code', 'gradeLevel', 'specText']) if (req.body[k] !== undefined) c[k] = req.body[k];
      if (req.body.classes) c.classes = req.body.classes.map(String).filter(Boolean);
      if (req.body.needs) c.needs = req.body.needs.filter((n) => ['lesson_plan', 'presentation', 'worksheet', 'classwork', 'homework'].includes(n));
      if (req.body.weeks) {
        const old = Object.fromEntries(c.weeks.map((w) => [w.n, w]));
        const school = await School.findById(req.user.school);
        const term = termFor(school, req.body.weeks.find((w) => DAY.test(w.start || ''))?.start || todayIn(school?.timezone));
        const incoming = req.body.weeks.map((w, i) => ({
          n: Number(w.n) || i + 1,
          start: DAY.test(w.start || '') && !req.body.redate ? w.start : undefined,
          topic: String(w.topic || '').slice(0, 300),
          outcomes: (w.outcomes || []).map(String).map((s) => s.trim()).filter(Boolean).slice(0, 10),
          assessments: (w.assessments || []).filter((a) => a && (a.title || a.kind)).map((a) => ({ kind: a.kind || 'quiz', title: a.title, date: DAY.test(a.date || '') ? a.date : undefined })),
          notes: w.notes ? String(w.notes).slice(0, 2000) : undefined,
          revision: Boolean(w.revision),
          lessonPlan: old[Number(w.n) || i + 1]?.lessonPlan, // lesson plans are kept; they change through their own routes
          otherPlans: old[Number(w.n) || i + 1]?.otherPlans || [],
        }));
        c.weeks = assignDates(incoming, { termStart: term?.start, holidays: school?.holidays || [] });
      }
      await c.save();
      res.json({ course: full(c) });
    } catch (e) { next(e); }
  });

router.delete('/:id', async (req, res, next) => {
  try {
    const c = await mine(req);
    await ContentItem.updateMany({ course: c._id }, { $unset: { course: 1, week: 1 } });
    await c.deleteOne();
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Read a scheme of work / term plan file and return the weeks for the teacher to check.
// Nothing is saved until the teacher confirms with PATCH.
router.post('/:id/import', upload.single('file'), body('text').optional().isString().isLength({ max: 200000 }), validate, async (req, res, next) => {
  try {
    const c = await mine(req);
    if (!req.file && !req.body.text) throw new HttpError(400, 'Choose a PDF or Word file');
    const pdf = req.file && isPdf(req.file) ? req.file.buffer : null;
    const plan = await readPlan({ text: req.body.text, pdf, fileName: req.file?.originalname, hint: req.body.hint });
    if (req.body.keepAsSpec === 'true' && req.file) {
      c.specFileName = req.file.originalname; c.specPath = save(req.file, c._id, 'spec');
      if (req.body.text) c.specText = req.body.text.slice(0, 60000);
    }
    c.planFileName = req.file?.originalname;
    await c.save();
    res.json({ plan });
  } catch (e) { next(e); }
});

// Course specification / unit descriptor used as background for every material in this course.
router.post('/:id/spec', upload.single('file'), body('text').optional().isString().isLength({ max: 200000 }), validate, async (req, res, next) => {
  try {
    const c = await mine(req);
    if (!req.file && !req.body.text) throw new HttpError(400, 'Choose a PDF or Word file');
    if (req.file) { c.specFileName = req.file.originalname; c.specPath = save(req.file, c._id, 'spec'); }
    c.specText = req.body.text ? req.body.text.slice(0, 60000) : undefined;
    await c.save();
    res.json({ course: full(c) });
  } catch (e) { next(e); }
});
router.delete('/:id/spec', async (req, res, next) => {
  try { const c = await mine(req); c.specFileName = undefined; c.specPath = undefined; c.specText = undefined; await c.save(); res.json({ course: full(c) }); } catch (e) { next(e); }
});

// Lesson plans for one week. A week can hold several versions (uploaded, written, made with AI),
// but exactly one is in use. The rules for which one:
//  1. The plan the teacher picks with "Use this one" is in use until they pick another.
//  2. A plan the teacher uploads or writes is put in use straight away (the teacher can untick it).
//  3. A plan made with AI is put in use only when the week has none yet, or when the teacher asks
//     for it from the week itself. Otherwise it is kept as another version, so AI never replaces
//     the teacher's own plan without being asked.
//  4. When the plan in use is removed, the newest remaining version moves up.
// Only the plan in use is sent to the AI, counted in Next up and shown in the admin plan progress.
const weekOf = (c, n) => { const w = c.weeks.find((x) => x.n === Number(n)); if (!w) throw new HttpError(404, 'Week not found'); return w; };
const MAX_OTHERS = 10;
const plain = (p) => (p && typeof p.toObject === 'function' ? p.toObject() : p);
function putInUse(w, plan, why) {
  const cur = plain(w.lessonPlan);
  const others = (w.otherPlans || []).map(plain).filter((o) => String(o._id) !== String(plan._id) && !(plan.contentId && String(o.contentId) === String(plan.contentId)));
  if (cur && String(cur._id) !== String(plan._id)) others.unshift({ ...cur, why: undefined });
  w.lessonPlan = { ...plain(plan), why };
  w.otherPlans = others.slice(0, MAX_OTHERS);
}
function keepAside(w, plan) {
  const others = (w.otherPlans || []).map(plain).filter((o) => !(plan.contentId && String(o.contentId) === String(plan.contentId)));
  w.otherPlans = [plain(plan), ...others].slice(0, MAX_OTHERS);
}
const yes = (v) => v === true || v === 'true';
const no = (v) => v === false || v === 'false';

router.post('/:id/weeks/:n/lesson-plan', upload.single('file'), body('text').optional().isString().isLength({ max: 60000 }), validate, async (req, res, next) => {
  try {
    const c = await mine(req);
    const w = weekOf(c, req.params.n);
    let plan;
    if (req.body.contentId) {
      const item = await ContentItem.findOne({ _id: req.body.contentId, user: req.user._id });
      if (!item) throw new HttpError(404, 'Content not found');
      plan = { source: 'made', contentId: item._id, text: item.contentText, fileName: `${item.topic} (AcademicFlow)`, updatedAt: new Date() };
      item.course = c._id; item.week = w.n; item.savedToLibrary = true; await item.save(); // a week's lesson plan is kept
    } else if (req.file) {
      plan = { source: 'upload', fileName: req.file.originalname, filePath: save(req.file, c._id, `week${w.n}`), mime: req.file.mimetype, text: req.body.text || undefined, updatedAt: new Date() };
    } else if (req.body.text) {
      plan = { source: 'written', text: req.body.text, updatedAt: new Date() };
    } else throw new HttpError(400, 'Add a file or write the lesson plan');
    const had = Boolean(w.lessonPlan);
    const already = had && plan.contentId && String(w.lessonPlan.contentId) === String(plan.contentId);
    const use = already || !had || yes(req.body.use) || (plan.source !== 'made' && !no(req.body.use));
    if (already) w.lessonPlan = { ...plain(w.lessonPlan), text: plan.text, updatedAt: plan.updatedAt };
    else if (use) putInUse(w, plan, !had ? 'only' : yes(req.body.use) ? 'picked' : 'newest');
    else keepAside(w, plan);
    await c.save();
    res.json({ course: full(c), inUse: use });
  } catch (e) { next(e); }
});

// The plan in use, the other versions, and lesson plans made in Make material for this
// course and week that are not added yet (they can be picked too).
router.get('/:id/weeks/:n/lesson-plan', async (req, res, next) => {
  try {
    const c = await mine(req);
    const w = weekOf(c, req.params.n);
    if ((w.lessonPlan && !w.lessonPlan._id) || (w.otherPlans || []).some((o) => !o._id)) { c.markModified('weeks'); await c.save(); }
    const listed = new Set([w.lessonPlan?.contentId, ...(w.otherPlans || []).map((o) => o.contentId)].filter(Boolean).map(String));
    const made = (await ContentItem.find({ user: req.user._id, course: c._id, week: w.n, contentType: 'lesson_plan' }).select('topic createdAt').sort('-createdAt').limit(10))
      .filter((i) => !listed.has(String(i._id))).map((i) => ({ contentId: i._id, topic: i.topic, createdAt: i.createdAt }));
    const brief = (o) => ({ ...plain(o), text: undefined, hasText: Boolean(o.text) });
    res.json({ lessonPlan: w.lessonPlan || null, others: (w.otherPlans || []).map(brief), made });
  } catch (e) { next(e); }
});

// "Use this one": a saved version (planId) or a lesson plan made for this week (contentId).
router.post('/:id/weeks/:n/lesson-plan/use', body('planId').optional().isMongoId(), body('contentId').optional().isMongoId(), validate, async (req, res, next) => {
  try {
    const c = await mine(req);
    const w = weekOf(c, req.params.n);
    let plan = req.body.planId && (w.otherPlans || []).find((o) => String(o._id) === req.body.planId);
    if (!plan && req.body.planId && String(w.lessonPlan?._id) === req.body.planId) plan = w.lessonPlan;
    if (!plan && req.body.contentId) {
      const item = await ContentItem.findOne({ _id: req.body.contentId, user: req.user._id, contentType: 'lesson_plan' });
      if (!item) throw new HttpError(404, 'Content not found');
      plan = { source: 'made', contentId: item._id, text: item.contentText, fileName: `${item.topic} (AcademicFlow)`, updatedAt: new Date() };
      item.course = c._id; item.week = w.n; item.savedToLibrary = true; await item.save();
    }
    if (!plan) throw new HttpError(404, 'Lesson plan not found');
    putInUse(w, plan, 'picked');
    await c.save();
    res.json({ course: full(c) });
  } catch (e) { next(e); }
});

router.get('/:id/weeks/:n/lesson-plan/file', async (req, res, next) => {
  try {
    const w = weekOf(await mine(req), req.params.n);
    const rel = w.lessonPlan?.filePath;
    const fullPath = rel && path.join(UPLOADS, rel);
    if (!fullPath || !fullPath.startsWith(UPLOADS) || !fs.existsSync(fullPath)) throw new HttpError(404, 'File not found');
    res.download(fullPath, w.lessonPlan.fileName || path.basename(fullPath));
  } catch (e) { next(e); }
});
// Remove one version (?planId=), or the plan in use when no id is given. If the plan in use
// goes, the newest other version moves up so the week still has a plan when it has one to give.
router.delete('/:id/weeks/:n/lesson-plan', async (req, res, next) => {
  try {
    const c = await mine(req);
    const w = weekOf(c, req.params.n);
    const id = req.query.planId;
    if (id && String(w.lessonPlan?._id) !== id) {
      const before = (w.otherPlans || []).length;
      w.otherPlans = (w.otherPlans || []).filter((o) => String(o._id) !== id);
      if (w.otherPlans.length === before) throw new HttpError(404, 'Lesson plan not found');
    } else {
      const rest = (w.otherPlans || []).map(plain).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
      w.lessonPlan = rest.length ? { ...rest[0], why: 'moved-up' } : undefined;
      w.otherPlans = rest.slice(1);
    }
    await c.save();
    res.json({ course: full(c) });
  } catch (e) { next(e); }
});

module.exports = router;
