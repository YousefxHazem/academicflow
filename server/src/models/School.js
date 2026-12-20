const mongoose = require('mongoose');

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const period = new mongoose.Schema({ n: { type: Number, min: 1, max: 12 }, start: { type: String, match: TIME }, end: { type: String, match: TIME } }, { _id: false });

const schoolSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ['school', 'university'], default: 'school' },
    location: { type: String, trim: true },
    gpsLatitude: { type: Number, required: true, min: -90, max: 90 },
    gpsLongitude: { type: Number, required: true, min: -180, max: 180 },
    gpsRadiusMetres: { type: Number, required: true, default: 150, min: 10, max: 5000 },
    dayStartTime: { type: String, default: '07:30', match: /^\d{2}:\d{2}$/ }, // later clock-ins are marked late
    timezone: { type: String, default: 'Asia/Bahrain' },
    customLeaveTypes: [{ type: String, trim: true }],
    // School calendar: terms and holidays (YYYY-MM-DD), used for week numbers and suggestions.
    terms: [{ _id: false, name: { type: String, trim: true }, start: { type: String, match: DAY }, end: { type: String, match: DAY } }],
    holidays: [{ _id: false, name: { type: String, trim: true }, start: { type: String, match: DAY }, end: { type: String, match: DAY } }],
    // Bell times. Thursday can have its own (shorter) periods.
    periods: [period],
    thursdayPeriods: [period],
    demoPlanningAdded: { type: Boolean, default: false },
    demoNoticesAdded: { type: Boolean, default: false },
    demoRichAdded: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('School', schoolSchema);
