const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const ROLES = ['teacher', 'admin', 'ministry'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true },
    // Ministry users are not tied to a school
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      required: function () { return this.role !== 'ministry'; },
    },
    subject: { type: String, trim: true },
  },
  { timestamps: true }
);

userSchema.methods.checkPassword = function (plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

userSchema.statics.hashPassword = function (plain) {
  const rounds = Number(process.env.BCRYPT_ROUNDS || 12);
  return bcrypt.hash(plain, rounds);
};

userSchema.set('toJSON', {
  transform: (_doc, ret) => { delete ret.passwordHash; delete ret.__v; return ret; },
});

module.exports = mongoose.model('User', userSchema);
module.exports.ROLES = ROLES;
