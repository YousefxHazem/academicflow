const mongoose = require('mongoose');
const { AttendanceRecord, LeaveRequest, ProblemReport, Resource, User, School } = require('../models');

function lastNDates(n, tz = 'Asia/Bahrain') {
  const { localParts } = require('../utils/time');
  const out = [];
  // Completed days only (today is still in progress)
  for (let i = n; i >= 1; i--) out.push(localParts(new Date(Date.now() - i * 86400000), tz).date);
  return out;
}

// Attendance rate per day = (present + late) / teachers, working days only (Sun to Thu in Bahrain).
async function attendanceTrend(schoolIds, days = 14) {
  const dates = lastNDates(days).filter((d) => {
    const wd = new Date(`${d}T12:00:00Z`).getUTCDay();
    return wd !== 5 && wd !== 6; // skip Friday and Saturday
  });
  const teacherCount = await User.countDocuments({ role: 'teacher', school: { $in: schoolIds } });
  const rows = await AttendanceRecord.aggregate([
    { $match: { school: { $in: schoolIds }, date: { $in: dates } } },
    { $group: {
      _id: '$date',
      present: { $sum: { $cond: [{ $in: ['$status', ['present', 'late']] }, 1, 0] } },
      late: { $sum: { $cond: [{ $eq: ['$status', 'late'] }, 1, 0] } },
      onLeave: { $sum: { $cond: [{ $eq: ['$status', 'on_leave'] }, 1, 0] } },
    } },
  ]);
  const byDate = Object.fromEntries(rows.map((r) => [r._id, r]));
  return dates.map((d) => {
    const r = byDate[d] || { present: 0, late: 0, onLeave: 0 };
    return { date: d, present: r.present, late: r.late, onLeave: r.onLeave,
      rate: teacherCount ? Math.round((r.present / teacherCount) * 1000) / 10 : 0 };
  });
}

async function countBy(Model, schoolIds, field, extra = {}) {
  const rows = await Model.aggregate([
    { $match: { school: { $in: schoolIds }, ...extra } },
    { $group: { _id: `$${field}`, count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ]);
  return rows.map((r) => ({ key: r._id, count: r.count }));
}

async function schoolDashboard(schoolId) {
  const ids = [new mongoose.Types.ObjectId(String(schoolId))];
  const [trend, leaveByType, leaveByStatus, problemsByCategory, problemsByStatus, resources, teachers] = await Promise.all([
    attendanceTrend(ids),
    countBy(LeaveRequest, ids, 'leaveType'),
    countBy(LeaveRequest, ids, 'status'),
    countBy(ProblemReport, ids, 'category'),
    countBy(ProblemReport, ids, 'status'),
    Resource.find({ school: ids[0] }).lean(),
    User.countDocuments({ school: ids[0], role: 'teacher' }),
  ]);
  const withRate = trend.filter((t) => t.present > 0);
  return {
    teachers,
    avgAttendanceRate: withRate.length ? Math.round(withRate.reduce((s, t) => s + t.rate, 0) / withRate.length * 10) / 10 : 0,
    attendanceTrend: trend,
    leaveByType, leaveByStatus, problemsByCategory, problemsByStatus,
    resourceSummary: resources.map((r) => ({ name: r.name, required: r.requiredQty, working: r.workingQty, faulty: r.faultyQty, balance: r.workingQty - r.requiredQty })),
  };
}

// FR-18 to FR-20: cross-school analytics (read-only).
// type: 'university' or 'school'. Universities are only compared with universities, schools with schools.
async function ministryDashboard(type) {
  const sectors = { universities: await School.countDocuments({ type: 'university' }), schools: await School.countDocuments({ type: 'school' }) };
  const schools = await School.find(type ? { type } : {}).lean();
  const perSchool = await Promise.all(schools.map(async (s) => {
    const ids = [s._id];
    const [trend, openProblems, pendingLeave, approvedLeave, teachers] = await Promise.all([
      attendanceTrend(ids),
      ProblemReport.countDocuments({ school: s._id, status: { $ne: 'resolved' } }),
      LeaveRequest.countDocuments({ school: s._id, status: 'pending' }),
      LeaveRequest.countDocuments({ school: s._id, status: 'approved' }),
      User.countDocuments({ school: s._id, role: 'teacher' }),
    ]);
    const withRate = trend.filter((t) => t.present > 0);
    return {
      schoolId: s._id, name: s.name, type: s.type, teachers,
      avgAttendanceRate: withRate.length ? Math.round(withRate.reduce((a, t) => a + t.rate, 0) / withRate.length * 10) / 10 : 0,
      trend: trend.map((t) => ({ date: t.date, rate: t.rate })),
      openProblems, pendingLeave, approvedLeave,
    };
  }));

  const allIds = schools.map((s) => s._id);
  const [leaveByType, problemsByCategory, resources] = await Promise.all([
    countBy(LeaveRequest, allIds, 'leaveType'),
    countBy(ProblemReport, allIds, 'category'),
    Resource.find({ school: { $in: allIds } }).lean(),
  ]);

  // Resource gap / surplus and suggested transfers between schools, matched by resource name.
  const nameOf = Object.fromEntries(schools.map((s) => [String(s._id), s.name]));
  const byResource = {};
  for (const r of resources) {
    const key = r.name.trim().toLowerCase();
    (byResource[key] ||= { name: r.name, kind: r.kind, schools: [] }).schools.push({
      school: nameOf[String(r.school)], balance: r.workingQty - r.requiredQty, working: r.workingQty, required: r.requiredQty, faulty: r.faultyQty,
    });
  }
  const resourceBalance = Object.values(byResource).map((g) => ({
    ...g,
    totalGap: g.schools.filter((x) => x.balance < 0).reduce((a, x) => a - x.balance, 0),
    totalSurplus: g.schools.filter((x) => x.balance > 0).reduce((a, x) => a + x.balance, 0),
  }));
  const transfers = [];
  for (const g of resourceBalance) {
    const donors = g.schools.filter((x) => x.balance > 0).map((x) => ({ ...x })).sort((a, b) => b.balance - a.balance);
    const needs = g.schools.filter((x) => x.balance < 0).map((x) => ({ ...x })).sort((a, b) => a.balance - b.balance);
    for (const n of needs) {
      for (const d of donors) {
        if (n.balance >= 0) break;
        if (d.balance <= 0 || g.kind === 'digital') continue;
        const qty = Math.min(d.balance, -n.balance);
        transfers.push({ resource: g.name, from: d.school, to: n.school, quantity: qty });
        d.balance -= qty; n.balance += qty;
      }
    }
  }

  return { type: type || 'all', sectors, schools: perSchool, leaveByType, problemsByCategory, resourceBalance, suggestedTransfers: transfers };
}

module.exports = { schoolDashboard, ministryDashboard };
