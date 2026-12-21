const mongoose = require('mongoose');

// A short passage from a teacher's library material or term plan, with its embedding vector.
// "Ask AcademicFlow" searches these to find the passages that answer a question (RAG).
const chunkSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  kind: { type: String, enum: ['library', 'course'], required: true },
  source: { type: mongoose.Schema.Types.ObjectId, required: true }, // ContentItem or Course id
  sourceVersion: { type: String, required: true }, // changes when the source is edited, so it is re-indexed
  title: { type: String, required: true },
  link: { type: String, required: true }, // page in the app that shows the source
  week: Number,
  schedule: { type: Boolean, default: false }, // the course's list of test and exam dates
  text: { type: String, required: true },
  embedding: { type: [Number], default: undefined },
}, { timestamps: true });

chunkSchema.index({ user: 1, source: 1 });

module.exports = mongoose.model('Chunk', chunkSchema);
