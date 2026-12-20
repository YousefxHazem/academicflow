const mongoose = require('mongoose');

const STANDARD_LEAVE_TYPES = ['annual', 'sick', 'emergency', 'maternity', 'paternity', 'hajj', 'bereavement', 'unpaid', 'study'];

const leaveSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    leaveType: { type: String, required: true, trim: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    reason: { type: String, trim: true },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    reviewNote: { type: String, trim: true },
  },
  { timestamps: true }
);

// School days only: Bahrain's school week is Sunday to Thursday, so Friday and Saturday
// inside a leave period are not counted.
function schoolDays(start, end) {
  if (!start || !end) return 0;
  let n = 0;
  const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate(), 12));
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate(), 12));
  for (let guard = 0; d <= last && guard < 400; guard++) { if (d.getUTCDay() <= 4) n += 1; d.setUTCDate(d.getUTCDate() + 1); }
  return n;
}
leaveSchema.virtual('days').get(function () { return schoolDays(this.startDate, this.endDate); });
leaveSchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('LeaveRequest', leaveSchema);
module.exports.STANDARD_LEAVE_TYPES = STANDARD_LEAVE_TYPES;
module.exports.schoolDays = schoolDays;
