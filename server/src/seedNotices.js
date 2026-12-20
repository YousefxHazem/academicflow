// A few sample messages so the inbox and the Messages page have something to show.
// Added once per school (an existing local database gets them on the next start).
const { School, User, Notification } = require('./models');

const H = 3600000;
async function ensureNoticesDemo({ log = () => {} } = {}) {
  const schools = await School.find({ demoNoticesAdded: { $ne: true } });
  for (const school of schools) {
    school.demoNoticesAdded = true;
    await school.save();
    const admin = await User.findOne({ school: school._id, role: 'admin' }).sort('createdAt');
    const teachers = await User.find({ school: school._id, role: 'teacher' }).sort('createdAt');
    if (!admin || !teachers.length) continue;
    const all = teachers.map((t) => ({ user: t._id }));
    const now = Date.now();
    const at = (h) => new Date(now - h * H);
    const others = teachers.slice(1);
    await Notification.create([
      { school: school._id, from: admin._id, kind: 'message', everyone: true, urgent: true, title: 'Fire drill on Sunday at 9:30',
        body: 'Please take your class to the assembly point by the main gate when the alarm sounds. Bring the class register with you.',
        recipients: all.map((r, i) => (i > 0 && i % 2 === 0 ? { ...r, readAt: at(2), ackAt: at(2) } : r)), createdAt: at(28) },
      { school: school._id, from: admin._id, kind: 'message', everyone: true, allowReplies: true, title: 'Term 1 marks are due on Thursday',
        body: 'Enter the coursework marks for every class before Thursday at 1 pm. Reply here if you need more time.',
        recipients: all.map((r, i) => (i > 0 ? { ...r, readAt: at(20) } : r)),
        replies: others.slice(0, 1).map((t) => ({ user: t._id, text: 'Mine will be in by Wednesday.', at: at(18) })), createdAt: at(26) },
      { school: school._id, from: admin._id, kind: 'message', title: 'Projector in room 204 is fixed',
        body: 'The technician replaced the lamp this morning.', recipients: teachers.slice(0, 2).map((t) => ({ user: t._id, readAt: at(40) })), createdAt: at(48) },
      { school: school._id, kind: 'timetable', title: 'Your timetable was updated', body: 'Open your calendar to see the new lessons.', link: '/teacher/calendar',
        recipients: [{ user: teachers[0]._id }], createdAt: at(30) },
    ]);
    log(`Sample messages added for ${school.name}`);
  }
}

module.exports = { ensureNoticesDemo };
