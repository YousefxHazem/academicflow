const mongoose = require('mongoose');

// A course a teacher teaches (for example APM201 for 11.GE and 11.GM1) with its term plan.
// Each week holds the topic, learning outcomes, assessments and the teacher's lesson plan,
// which AcademicFlow uses to suggest and write the next materials.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const assessmentSchema = new mongoose.Schema({
  kind: { type: String, enum: ['quiz', 'test', 'exam', 'assignment', 'project'], default: 'quiz' },
  title: { type: String, trim: true, maxlength: 120 },
  date: { type: String, match: DAY },
}, { _id: false });

const lessonPlanSchema = new mongoose.Schema({
  source: { type: String, enum: ['upload', 'written', 'made'], required: true },
  fileName: String,
  filePath: String, // relative to uploads/
  mime: String,
  text: { type: String, maxlength: 60000 }, // readable text (typed, from Word, or made in AcademicFlow)
  contentId: { type: mongoose.Schema.Types.ObjectId, ref: 'ContentItem' },
  updatedAt: { type: Date, default: Date.now },
  // Why this plan is the one in use: the teacher picked it, it was the newest one added,
  // it was the only one, or it moved up when the plan in use was removed.
  why: { type: String, enum: ['picked', 'newest', 'only', 'moved-up'] },
});

const weekSchema = new mongoose.Schema({
  n: { type: Number, required: true, min: 1, max: 60 },
  start: { type: String, match: DAY },
  end: { type: String, match: DAY },
  topic: { type: String, trim: true, maxlength: 300, default: '' },
  outcomes: [{ type: String, trim: true, maxlength: 400 }],
  assessments: [assessmentSchema],
  notes: { type: String, maxlength: 2000 },
  revision: { type: Boolean, default: false }, // a revision week (no new topic)
  // The lesson plan in use for the week. Only this one guides the materials, Next up and plan progress.
  lessonPlan: lessonPlanSchema,
  // Other versions the teacher added (newest first). They are kept so the teacher can switch back.
  otherPlans: { type: [lessonPlanSchema], default: [] },
}, { _id: false });

const courseSchema = new mongoose.Schema({
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  code: { type: String, trim: true, maxlength: 30 },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  classes: [{ type: String, trim: true, maxlength: 40 }],
  gradeLevel: { type: String, trim: true, maxlength: 100 },
  // Materials each teaching week should have; the suggestions check these.
  needs: { type: [String], default: ['lesson_plan', 'presentation', 'worksheet'] },
  specFileName: String,
  specPath: String,
  specText: { type: String, maxlength: 60000 },
  planFileName: String,
  weeks: [weekSchema],
}, { timestamps: true });

module.exports = mongoose.model('Course', courseSchema);
