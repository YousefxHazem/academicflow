const path = require('path');
const fs = require('fs');
const router = require('express').Router();
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const { ContentItem, Course } = require('../models');
const { KEEP_MS } = require('../models/ContentItem');
const { CONTENT_TYPES } = require('../models/ContentItem');
const { TEMPLATES } = require('../services/templates');
const claude = require('../services/claude');
const { toPptx } = require('../services/exporter');
const { contextFor } = require('../services/planning');
const { buildDeck, parseDeck } = require('../services/deck');
const { documentPdf } = require('../services/doc/pdf');
const { wordFor } = require('../services/doc/output');
const { pickTemplate } = require('./docTemplates');
const { slidesPdf } = require('../services/doc/slidesPdf');
const { STUDENT_TYPES, tidy } = require('../services/doc/model');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const HttpError = require('../utils/httpError');

const SYLLABUS_DIR = path.join(__dirname, '..', '..', 'uploads', 'syllabi');

// FR-01: syllabus upload (PDF only, 20 MB)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = file.mimetype === 'application/pdf';
    cb(ok ? null : new HttpError(400, 'Syllabus must be a PDF file'), ok);
  },
});

const generateLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false });

router.use(requireAuth, requireRole('teacher'));

router.get('/types', (_req, res) => {
  // "Presentation outline" was replaced by "Presentation" (full slides). Old outlines still open
  // and download from the library; it is just no longer offered as a choice.
  const offered = CONTENT_TYPES.filter((k) => k !== 'presentation_outline');
  res.json({ types: offered.map((k) => ({ key: k, label: TEMPLATES[k].label })), live: claude.isLive() });
});

// Previously uploaded syllabi, so the teacher does not have to upload again.
router.get('/syllabi', async (req, res, next) => {
  try {
    const rows = await ContentItem.aggregate([
      { $match: { user: req.user._id, syllabusPath: { $exists: true } } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: '$syllabusPath', fileName: { $first: '$syllabusFileName' }, lastUsed: { $first: '$createdAt' } } },
      { $sort: { lastUsed: -1 } },
    ]);
    res.json({ syllabi: rows.map((r) => ({ id: path.basename(r._id), fileName: r.fileName, lastUsed: r.lastUsed })) });
  } catch (e) { next(e); }
});

function loadSyllabus(req) {
  if (req.file) {
    const dir = path.join(SYLLABUS_DIR, String(req.user._id));
    fs.mkdirSync(dir, { recursive: true });
    const id = `${Date.now()}.pdf`;
    fs.writeFileSync(path.join(dir, id), req.file.buffer);
    return { buffer: req.file.buffer, fileName: req.file.originalname, relPath: `syllabi/${req.user._id}/${id}` };
  }
  if (req.body.syllabusId) {
    const id = path.basename(req.body.syllabusId); // prevents path traversal
    const full = path.join(SYLLABUS_DIR, String(req.user._id), id);
    if (!fs.existsSync(full)) throw new HttpError(404, 'Saved syllabus not found');
    return { buffer: fs.readFileSync(full), fileName: req.body.syllabusFileName || id, relPath: `syllabi/${req.user._id}/${id}` };
  }
  return { buffer: null, fileName: null, relPath: undefined };
}

// FR-02, FR-03, FR-05. Send "Accept: text/event-stream" to receive a live stream (NFR-01).
router.post(
  '/generate',
  generateLimiter,
  upload.single('syllabus'),
  body('contentType').isIn(CONTENT_TYPES),
  body('topic').isString().trim().isLength({ min: 2, max: 300 }),
  body('gradeLevel').optional().isString().isLength({ max: 100 }),
  body('extraInstructions').optional().isString().isLength({ max: 2000 }),
  body('courseId').optional({ values: 'falsy' }).isMongoId(),
  body('week').optional({ values: 'falsy' }).isInt({ min: 1, max: 60 }),
  body('classMinutes').optional({ values: 'falsy' }).isInt({ min: 10, max: 300 }),
  body('templateId').optional().isString().isLength({ max: 30 }),
  validate,
  async (req, res, next) => {
    let streaming = false;
    try {
      const syllabus = loadSyllabus(req);
      const params = {
        contentType: req.body.contentType,
        topic: req.body.topic,
        gradeLevel: req.body.gradeLevel,
        extraInstructions: req.body.extraInstructions,
        syllabusFileName: syllabus.fileName,
        classMinutes: req.body.classMinutes ? Number(req.body.classMinutes) : undefined,
      };
      // A school or university Word template: its structure goes to the AI, and the Word file is built inside it.
      const docTemplate = req.user.role === 'teacher' && params.contentType !== 'presentation' ? await pickTemplate(req.user, params.contentType, req.body.templateId) : null;
      if (docTemplate?.text) params.schoolTemplate = docTemplate.text;
      // Made for a week of a term plan: the week's topic, outcomes, lesson plan and the course
      // specification go to the AI as background.
      let course = null, pdfs = syllabus.buffer ? [{ buffer: syllabus.buffer, title: syllabus.fileName || 'Syllabus' }] : [];
      if (req.body.courseId) {
        course = await Course.findOne({ _id: req.body.courseId, teacher: req.user._id });
        if (!course) throw new HttpError(404, 'Course not found');
        if (req.body.week) {
          const ctx = contextFor(course, req.body.week);
          params.context = ctx.context;
          pdfs = [...pdfs, ...ctx.pdfs].slice(0, 3);
        }
      }

      streaming = (req.headers.accept || '').includes('text/event-stream');
      if (streaming) {
        res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        res.flushHeaders();
      }
      const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

      const { text: rawText, model } = await claude.generate(params, pdfs.length ? pdfs : null, streaming ? (t) => send('chunk', { text: t }) : undefined);

      const item = await ContentItem.create({
        user: req.user._id,
        school: req.user.school,
        contentType: params.contentType,
        topic: params.topic,
        gradeLevel: params.gradeLevel,
        syllabusFileName: syllabus.fileName,
        syllabusPath: syllabus.relPath,
        contentText: rawText.replace(/\s*—\s*/g, ', ').replace(/,\s*,/g, ','),
        model,
        course: course?._id,
        week: course && req.body.week ? Number(req.body.week) : undefined,
        classMinutes: params.classMinutes,
        docTemplate: docTemplate?._id,
        savedToLibrary: req.body.saveToLibrary === 'true' || req.body.saveToLibrary === true,
      });

      if (streaming) { send('done', { item }); res.end(); } else res.status(201).json({ item });
    } catch (e) {
      if (streaming && res.headersSent) {
        const msg = e.busy || e.status === 529 || /overloaded/i.test(e.message) ? 'The AI service is busy right now. Your inputs are kept, press Try again in a minute.' : (e.message || 'Generation failed');
        res.write(`event: error\ndata: ${JSON.stringify({ error: msg, retry: Boolean(e.busy) })}\n\n`);
        return res.end();
      }
      next(e);
    }
  }
);

router.get('/', async (req, res, next) => {
  try {
    const filter = { user: req.user._id };
    if (req.query.saved === 'true') filter.savedToLibrary = true;
    await ContentItem.updateMany({ user: req.user._id, savedToLibrary: { $ne: true }, expiresAt: null }, { $set: { expiresAt: new Date(Date.now() + KEEP_MS) } });
    const items = await ContentItem.find(filter).select('-contentText').sort('-createdAt').limit(200);
    res.json({ items });
  } catch (e) { next(e); }
});

async function ownItem(req) {
  const item = await ContentItem.findOne({ _id: req.params.id, user: req.user._id });
  if (!item) throw new HttpError(404, 'Content not found');
  return item;
}

// Several materials in one ZIP: for each one the PDF and Word files (teacher and student copies for
// worksheets, quizzes and exams) and the PowerPoint for presentations.
router.get('/zip', async (req, res, next) => {
  try {
    const ids = String(req.query.ids || '').split(',').filter(Boolean).slice(0, 20);
    if (!ids.length) throw new HttpError(400, 'Choose at least one material');
    const items = await ContentItem.find({ _id: { $in: ids }, user: req.user._id }).populate([{ path: 'user', select: 'name subject' }, { path: 'school', select: 'name' }, { path: 'course', select: 'name' }]);
    if (!items.length) throw new HttpError(404, 'Content not found');
    const JSZip = require('jszip');
    const zip = new JSZip();
    const clean = (s) => String(s).replace(/[^a-z0-9 .()-]+/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    for (const item of items) {
      const subject = item.user?.subject ? `${item.user.subject} Teacher` : 'Teacher';
      const who = { name: item.user?.name, role: [subject, item.school?.name].filter(Boolean).join(', ') };
      const base = clean(`${(TEMPLATES[item.contentType] || {}).label || 'Content'} - ${item.topic}`);
      const opts = { who, school: item.school?.name };
      if (item.contentType === 'presentation') {
        zip.file(`${base}.pptx`, await buildDeck(item, who));
        zip.file(`${base}.pdf`, await slidesPdf(item, who));
      } else {
        zip.file(`${base}.pdf`, await documentPdf(item, opts));
        zip.file(`${base}.docx`, await wordFor(item, opts));
        if (STUDENT_TYPES.has(item.contentType)) {
          zip.file(`${base} (student copy).pdf`, await documentPdf(item, { ...opts, answers: false }));
          zip.file(`${base} (student copy).docx`, await wordFor(item, { ...opts, answers: false }));
        }
      }
    }
    const name = clean(items.length === 1 ? items[0].topic : `${items[0].topic} - ${items.length} materials`) || 'Materials';
    res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${name}.zip"; filename*=UTF-8''${encodeURIComponent(`${name}.zip`)}` });
    res.send(await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res, next) => {
  try { res.json({ item: await ownItem(req) }); } catch (e) { next(e); }
});

// Save to library, or save teacher edits
router.patch('/:id', body('savedToLibrary').optional().isBoolean(), body('contentText').optional().isString(), validate, async (req, res, next) => {
  try {
    const item = await ownItem(req);
    if (req.body.savedToLibrary !== undefined) item.savedToLibrary = req.body.savedToLibrary;
    if (req.body.contentText !== undefined) item.contentText = req.body.contentText;
    // Change or remove the Word template later ("" or "none" removes it).
    if (req.body.docTemplate !== undefined) {
      const d = ['', 'none', null].includes(req.body.docTemplate) ? null : await pickTemplate(req.user, item.contentType, String(req.body.docTemplate));
      item.docTemplate = d?._id;
    }
    await item.save();
    res.json({ item });
  } catch (e) { next(e); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const item = await ownItem(req);
    await item.deleteOne();
    res.status(204).end();
  } catch (e) { next(e); }
});

// FR-04: download as PDF, Word or PowerPoint. ?answers=false gives the student copy (no answer
// key). A presentation's PDF is the slides, one per page, with every answer showing.
const FORMATS = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
router.get('/:id/export', async (req, res, next) => {
  try {
    const item = await ownItem(req);
    const format = FORMATS[req.query.format] ? req.query.format : 'pdf';
    const answers = req.query.answers !== 'false';
    await item.populate([{ path: 'user', select: 'name subject' }, { path: 'school', select: 'name' }, { path: 'course', select: 'name' }]);
    const subject = item.user?.subject ? `${item.user.subject} Teacher` : 'Teacher';
    const who = { name: item.user?.name, role: [subject, item.school?.name].filter(Boolean).join(', ') };
    const opts = { answers, who, school: item.school?.name };
    let buf;
    if (item.contentType === 'presentation') buf = format === 'pptx' ? await buildDeck(item, who) : format === 'pdf' ? await slidesPdf(item, who) : await wordFor(item, opts);
    else buf = format === 'pdf' ? await documentPdf(item, opts) : format === 'docx' ? await wordFor(item, opts) : await toPptx(item);
    // File names use spaces and hyphens only, for example "Worksheet - Direct proportion.pdf".
    const kind = (TEMPLATES[item.contentType] || {}).label || 'Content';
    const safe = `${kind} - ${item.topic}${answers || !STUDENT_TYPES.has(item.contentType) ? '' : ' (student copy)'}`.replace(/[^a-z0-9 .()-]+/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
    res.set({
      'Content-Type': FORMATS[format],
      'Content-Disposition': `${req.query.inline === 'true' ? 'inline' : 'attachment'}; filename="${safe}.${format}"; filename*=UTF-8''${encodeURIComponent(`${safe}.${format}`)}`,
    });
    res.send(buf);
  } catch (e) { next(e); }
});

// The presentation as structured slides, for the slide viewer in the browser.
router.get('/:id/deck', async (req, res, next) => {
  try {
    const item = await ownItem(req);
    if (item.contentType !== 'presentation') throw new HttpError(400, 'Not a presentation');
    res.json({ deck: parseDeck(item.contentText) });
  } catch (e) { next(e); }
});

module.exports = router;
