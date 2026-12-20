const mongoose = require('mongoose');

// A teacher's weekly timetable. The school administrator uploads or edits it; the teacher sees it
// in their calendar, and AcademicFlow uses it to know when each class is next taught.
const entrySchema = new mongoose.Schema({
  day: { type: Number, min: 0, max: 6, required: true }, // 0 Sunday ... 4 Thursday
  period: { type: Number, min: 1, max: 12, required: true },
  className: { type: String, trim: true, maxlength: 40 },
  subject: { type: String, trim: true, maxlength: 80 },
  room: { type: String, trim: true, maxlength: 40 },
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' },
}, { _id: false });

const timetableSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  entries: [entrySchema],
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = mongoose.model('Timetable', timetableSchema);
