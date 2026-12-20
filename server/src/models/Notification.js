const mongoose = require('mongoose');

// A message to one or more teachers: written by an administrator, or sent automatically when
// something changes for the teacher (leave decided, problem updated, timetable changed).
// Each recipient has their own state: read, "Got it", and short replies when the sender allows them.
const recipientSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  readAt: Date,
  ackAt: Date,
}, { _id: false });
const replySchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, required: true, trim: true, maxlength: 1000 },
  at: { type: Date, default: Date.now },
  seenBySender: { type: Boolean, default: false },
});

const notificationSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  from: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // empty for automatic notices
  kind: { type: String, enum: ['message', 'leave', 'problem', 'timetable'], default: 'message' },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  body: { type: String, trim: true, maxlength: 4000, default: '' },
  urgent: { type: Boolean, default: false },
  allowReplies: { type: Boolean, default: false },
  everyone: { type: Boolean, default: false }, // sent to all teachers at the time
  link: { type: String, maxlength: 200 },
  recipients: [recipientSchema],
  replies: [replySchema],
}, { timestamps: true });
notificationSchema.index({ 'recipients.user': 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
