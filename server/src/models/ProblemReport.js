const mongoose = require('mongoose');

const CATEGORIES = ['maintenance', 'hr', 'student_behaviour', 'safety', 'it', 'other'];

const problemSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    category: { type: String, enum: CATEGORIES, required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    photoPath: { type: String }, // optional photo
    status: { type: String, enum: ['open', 'in_progress', 'resolved'], default: 'open', index: true },
    resolvedAt: { type: Date },
    adminNote: { type: String, trim: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ProblemReport', problemSchema);
module.exports.CATEGORIES = CATEGORIES;
