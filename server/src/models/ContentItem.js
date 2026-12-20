const mongoose = require('mongoose');

const CONTENT_TYPES = [
  'lesson_plan', 'worksheet', 'classwork', 'homework',
  'quiz', 'mock_exam', 'midterm_exam', 'final_exam', 'presentation', 'presentation_outline',
];

const contentItemSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    contentType: { type: String, enum: CONTENT_TYPES, required: true },
    topic: { type: String, required: true, trim: true },
    gradeLevel: { type: String, trim: true },
    syllabusFileName: { type: String },
    syllabusPath: { type: String },
    contentText: { type: String, required: true },
    model: { type: String },
    savedToLibrary: { type: Boolean, default: false },
    // Set when the material was made for a week of a term plan.
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', index: true },
    week: { type: Number },
    classMinutes: { type: Number, min: 10, max: 300 },
    docTemplate: { type: mongoose.Schema.Types.ObjectId, ref: 'DocTemplate' },
    // Material that is not saved to the library is kept for 48 hours, then removed by MongoDB.
    expiresAt: { type: Date },
  },
  { timestamps: true }
);

contentItemSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const KEEP_MS = 48 * 60 * 60 * 1000;
// Saving clears the expiry; un-saving (or never saving) keeps it for 48 hours from when it was made.
contentItemSchema.pre('save', function setExpiry() {
  if (this.savedToLibrary) this.expiresAt = undefined;
  else if (!this.expiresAt) this.expiresAt = new Date(Date.now() + KEEP_MS);
});

module.exports = mongoose.model('ContentItem', contentItemSchema);
module.exports.KEEP_MS = KEEP_MS;
module.exports.CONTENT_TYPES = CONTENT_TYPES;
