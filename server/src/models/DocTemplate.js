const mongoose = require('mongoose');

// A school or university Word template. A teacher's own template has an owner; a school-wide one
// (added by an administrator) has none. "types" lists the materials it is for; empty means all.
const docTemplateSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  types: { type: [String], default: [] },
  fileName: String,
  filePath: { type: String, required: true }, // relative to uploads/
  text: { type: String, maxlength: 12000 }, // the template's headings and fixed wording, for the AI
  fields: { type: [String], default: [] }, // {{placeholders}} found in the file
  hasContentMarker: { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.model('DocTemplate', docTemplateSchema);
