const mongoose = require('mongoose');

// Each override is appended here and can never be edited or removed (NFR-07).
const overrideSchema = new mongoose.Schema(
  {
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, default: Date.now },
    reason: { type: String, required: true, trim: true },
    field: { type: String, enum: ['clockIn', 'clockOut', 'status'], required: true },
    oldValue: { type: mongoose.Schema.Types.Mixed },
    newValue: { type: mongoose.Schema.Types.Mixed },
  },
  { _id: true }
);

const attendanceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    date: { type: String, required: true }, // YYYY-MM-DD
    clockIn: { type: Date },
    clockOut: { type: Date },
    clockInDistanceMetres: { type: Number },
    clockOutDistanceMetres: { type: Number },
    gpsVerified: { type: Boolean, default: false },
    status: { type: String, enum: ['present', 'late', 'absent', 'on_leave'], default: 'present' },
    overrides: { type: [overrideSchema], default: [] },
  },
  { timestamps: true }
);

attendanceSchema.index({ user: 1, date: 1 }, { unique: true });

// Non-deletable audit trail: block every delete path at the model level.
const blockDelete = function () {
  throw new Error('Attendance records are part of the audit trail and cannot be deleted');
};
['deleteOne', 'deleteMany', 'findOneAndDelete', 'findOneAndRemove'].forEach((op) => {
  attendanceSchema.pre(op, { document: false, query: true }, blockDelete);
});
attendanceSchema.pre('deleteOne', { document: true, query: false }, blockDelete);

// Existing override entries may not be altered: only appends are allowed.
attendanceSchema.pre('save', async function () {
  if (this.isNew || !this.isModified('overrides')) return;
  const prev = await this.constructor.findById(this._id).lean();
  const before = (prev && prev.overrides) || [];
  const now = this.overrides;
  const tampered =
    now.length < before.length ||
    before.some((o, i) => String(o._id) !== String(now[i]._id) || o.reason !== now[i].reason);
  if (tampered) throw new Error('Override history is append-only');
});

module.exports = mongoose.model('AttendanceRecord', attendanceSchema);
