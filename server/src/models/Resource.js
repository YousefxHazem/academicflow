const mongoose = require('mongoose');

const resourceSchema = new mongoose.Schema(
  {
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    name: { type: String, required: true, trim: true },
    kind: { type: String, enum: ['physical', 'digital'], default: 'physical' },
    category: { type: String, trim: true },
    requiredQty: { type: Number, default: 0, min: 0 },
    totalQty: { type: Number, default: 0, min: 0 },
    workingQty: { type: Number, default: 0, min: 0 },
    faultyQty: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

resourceSchema.pre('validate', function () {
  if (this.workingQty + this.faultyQty > this.totalQty) {
    this.invalidate('workingQty', 'working + faulty cannot exceed total');
  }
});

// Positive = surplus of working units, negative = gap
resourceSchema.virtual('balance').get(function () {
  return this.workingQty - this.requiredQty;
});
resourceSchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('Resource', resourceSchema);
