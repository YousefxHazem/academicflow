// Suggestions for every dashboard, worked out from the data (so every number is real), and an
// optional piece of AI advice that ranks and explains them. Each suggestion:
//   { key, tone: 'act' | 'tip' | 'good', area, icon, title, detail, action?: { label, to, state } }
// "act" needs doing soon, "tip" would help, "good" is something going well.
const { User, School, AttendanceRecord, LeaveRequest, ProblemReport, Resource, ContentItem, Timetable, Notification, DocTemplate } = require('../models');
const { ministryDashboard } = require('./analytics');
const { progressFor, suggestionsFor, todayIn, addDays, weekday, schoolDays } = require('./planning');
const claude = require('./claude');

const DAY = 86400000;
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (names, max = 3) => (names.length <= max ? names.join(', ').replace(/, ([^,]*)$/, ' and $1') : `${names.slice(0, max).join(', ')} and ${names.length - max} more`);
const first = (name) => name.replace(/^(Dr|Mr|Ms|Mrs|Prof)\.\s*/, '');
const ORDER = { act: 0, tip: 1, good: 2 };
// Most urgent first; within the same level, take turns between areas so one area cannot fill the top of the list.
function sorted(xs) {
  const out = [];
  for (const tone of ['act', 'tip', 'good']) {
    const groups = {};
    for (const x of xs.filter((y) => y.tone === tone)) (groups[x.area] ||= []).push(x);
    const lists = Object.values(groups);
    for (let i = 0; lists.some((l) => l[i]); i++) for (const l of lists) if (l[i]) out.push(l[i]);
  }
  return out;
}
const nice = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });

// Next school days (Sun to Thu, not holidays), starting today.
function nextSchoolDays(today, holidays, n) {
  const out = [];
  for (let d = today; out.length < n; d = addDays(d, 1)) if (schoolDays(d, holidays).length) out.push(d);
  return out;
}

// ---------- School administrators ----------
async function forAdmin(user) {
  const school = await School.findById(user.school);
  const tz = school?.timezone;
  const today = todayIn(tz);
  const holidays = school?.holidays || [];
  const [teachers, tts, leaves, problems, resources, records, notices] = await Promise.all([
    User.find({ school: school._id, role: 'teacher' }).select('name subject').sort('name'),
    Timetable.find({ school: school._id }),
    LeaveRequest.find({ school: school._id, status: { $in: ['pending', 'approved'] }, endDate: { $gte: new Date(Date.now() - DAY) } }).populate('user', 'name'),
    ProblemReport.find({ school: school._id, status: { $ne: 'resolved' } }),
    Resource.find({ school: school._id }),
    AttendanceRecord.find({ school: school._id, date: { $gte: addDays(today, -14), $lt: today } }).select('user status date'),
    Notification.find({ school: school._id, kind: 'message', urgent: true, createdAt: { $lte: new Date(Date.now() - DAY) } }),
  ]);
  const name = Object.fromEntries(teachers.map((t) => [String(t._id), t.name]));
  const subjectOf = Object.fromEntries(teachers.map((t) => [String(t._id), t.subject || '']));
  const ttOf = Object.fromEntries(tts.map((t) => [String(t.teacher), t.entries]));
  const out = [];

  // 1. Cover for lessons of teachers on leave in the next school days.
  const days = nextSchoolDays(today, holidays, 5);
  const awayOn = (d, uid) => leaves.some((l) => String(l.user?._id || l.user) === String(uid) && l.status === 'approved' && iso(l.startDate) <= d && iso(l.endDate) >= d);
  for (const d of days) {
    for (const l of leaves.filter((x) => x.status === 'approved' && iso(x.startDate) <= d && iso(x.endDate) >= d)) {
      const uid = String(l.user?._id || l.user);
      const lessons = (ttOf[uid] || []).filter((e) => e.day === weekday(d)).sort((a, b) => a.period - b.period);
      if (!lessons.length) continue;
      const cover = lessons.map((e) => {
        const free = teachers.filter((t) => String(t._id) !== uid && !awayOn(d, t._id) && ttOf[String(t._id)] && !(ttOf[String(t._id)]).some((x) => x.day === e.day && x.period === e.period));
        free.sort((a, b) => (b.subject === subjectOf[uid]) - (a.subject === subjectOf[uid]) || (ttOf[String(a._id)].filter((x) => x.day === e.day).length - ttOf[String(b._id)].filter((x) => x.day === e.day).length));
        return { e, who: free[0] };
      });
      const lines = cover.map(({ e, who }) => `period ${e.period} ${e.className}: ${who ? first(who.name) : 'nobody free'}`);
      const ids = [...new Set(cover.map((c) => c.who && String(c.who._id)).filter(Boolean))];
      const when = d === today ? 'today' : `on ${nice(d)}`;
      out.push({ key: `cover-${uid}-${d}`, tone: 'act', area: 'Cover', icon: 'users',
        title: `${first(l.user?.name || name[uid])} is on leave ${when} with ${plural(lessons.length, 'lesson')} to cover`,
        detail: `Free at those times: ${lines.join('; ')}.`,
        action: ids.length ? { label: 'Ask them to cover', to: '/admin/messages', state: { compose: { to: ids, urgent: true, allowReplies: true,
          title: `Cover lessons on ${nice(d)}`, body: `${first(l.user?.name || name[uid])} is on leave. Please cover: ${lines.join('; ')}. Reply to confirm.` } } } : undefined });
    }
  }

  // 2. Leave waiting for a decision.
  const waiting = leaves.filter((l) => l.status === 'pending');
  const old = waiting.filter((l) => Date.now() - l.createdAt > 2 * DAY);
  const soon = waiting.filter((l) => iso(l.startDate) <= addDays(today, 3));
  if (waiting.length) {
    out.push({ key: 'leave-waiting', tone: old.length || soon.length ? 'act' : 'tip', area: 'Leave', icon: 'out',
      title: `${plural(waiting.length, 'leave request')} waiting for your decision`,
      detail: [soon.length && `${plural(soon.length, 'starts', 'start')} within 3 days (${list(soon.map((l) => first(l.user?.name || '')))})`, old.length && `${plural(old.length, 'has', 'have')} waited more than 2 days`].filter(Boolean).join('. ') || 'Decide early so teachers can plan.',
      action: { label: 'Review requests', to: '/admin/leave' } });
  }

  // 3. Lateness patterns in the last two weeks.
  const lateBy = {};
  for (const r of records) if (r.status === 'late') lateBy[String(r.user)] = (lateBy[String(r.user)] || 0) + 1;
  const often = Object.entries(lateBy).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]);
  if (often.length) {
    out.push({ key: 'late-pattern', tone: 'act', area: 'Attendance', icon: 'clock',
      title: `${plural(often.length, 'teacher')} late 3 or more times in two weeks`,
      detail: `${list(often.map(([id, n]) => `${first(name[id] || '')} (${n})`))}. A short private word usually helps more than a warning.`,
      action: { label: 'Write to them', to: '/admin/messages', state: { compose: { to: often.map(([id]) => id), allowReplies: true, title: 'A quick word about mornings',
        body: 'I noticed a few late arrivals in the last two weeks. Is anything making mornings difficult? Let me know if I can help.' } } } });
  }
  const present = records.filter((r) => r.status === 'present' || r.status === 'late').length;
  const possible = teachers.length * new Set(records.map((r) => r.date)).size;
  const rate = possible ? Math.round((present / possible) * 100) : 0;
  if (possible && rate >= 92) out.push({ key: 'att-good', tone: 'good', area: 'Attendance', icon: 'check', title: `Staff attendance is ${rate}% over two weeks`, detail: 'Worth thanking the staff in the next message.' });

  // 4. Problems left open.
  const stale = problems.filter((p) => Date.now() - p.createdAt > 7 * DAY);
  const safety = problems.filter((p) => p.category === 'safety');
  if (safety.length) out.push({ key: 'safety', tone: 'act', area: 'Problems', icon: 'alert', title: `${plural(safety.length, 'safety report')} still open`, detail: `${list(safety.map((p) => p.title), 2)}. Safety issues should be fixed first.`, action: { label: 'Open reports', to: '/admin/problems' } });
  if (stale.length) out.push({ key: 'problems-stale', tone: 'act', area: 'Problems', icon: 'wrench', title: `${plural(stale.length, 'report')} open for more than a week`, detail: `${list(stale.map((p) => p.title), 2)}. Update the status so the teacher knows it is being handled.`, action: { label: 'Open reports', to: '/admin/problems' } });
  const cats = {};
  for (const p of problems) cats[p.category] = (cats[p.category] || 0) + 1;
  const topCat = Object.entries(cats).sort((a, b) => b[1] - a[1])[0];
  if (topCat && topCat[1] >= 3) out.push({ key: 'problems-cat', tone: 'tip', area: 'Problems', icon: 'wrench', title: `Most open reports are about ${topCat[0].replace(/_/g, ' ')} (${topCat[1]})`, detail: 'One visit from the right team could close several at once.' });

  // 5. Resources.
  for (const r of resources) {
    const gap = r.requiredQty - r.workingQty;
    if (gap > 0 && r.faultyQty > 0) out.push({ key: `fix-${r._id}`, tone: 'act', area: 'Resources', icon: 'layers', title: `Repair ${Math.min(gap, r.faultyQty)} faulty ${r.name.toLowerCase()}`, detail: `You need ${r.requiredQty}, ${r.workingQty} work and ${r.faultyQty} are faulty. ${r.faultyQty >= gap ? 'Repairs alone close the gap.' : `Repairs leave ${gap - r.faultyQty} still missing; ask the ministry for the rest.`}`, action: { label: 'Open resources', to: '/admin/resources' } });
    else if (gap > 0) out.push({ key: `need-${r._id}`, tone: 'act', area: 'Resources', icon: 'layers', title: `Short of ${gap} ${r.name.toLowerCase()}`, detail: `You need ${r.requiredQty} and have ${r.workingQty} working. The ministry can see which institutions have spare ones.`, action: { label: 'Open resources', to: '/admin/resources' } });
    else if (gap < -3 && r.kind !== 'digital') out.push({ key: `spare-${r._id}`, tone: 'tip', area: 'Resources', icon: 'layers', title: `${-gap} spare ${r.name.toLowerCase()}`, detail: 'Other institutions may need them. The ministry sees this and can arrange a transfer.' });
  }

  // 6. Term plans: teachers whose next week is not ready, and timetables missing.
  const prog = await progressFor(school._id);
  const behind = prog.teachers.filter((t) => t.courses.some((c) => c.next && c.next.ready < c.next.total));
  if (behind.length) out.push({ key: 'plans-behind', tone: 'tip', area: 'Planning', icon: 'chart', title: `${plural(behind.length, 'teacher')} not ready for next week yet`, detail: `${list(behind.map((t) => first(t.name)))}. A friendly reminder is enough; AcademicFlow can write what is missing.`,
    action: { label: 'Send a reminder', to: '/admin/messages', state: { compose: { to: behind.map((t) => String(t.id)), title: 'Next week\'s materials', body: 'A reminder to get next week\'s lesson plan and materials ready. Open Term plans or My day in AcademicFlow and use Next up to make what is missing.' } } } });
  const noTT = teachers.filter((t) => !ttOf[String(t._id)]?.length);
  if (noTT.length) out.push({ key: 'no-tt', tone: 'tip', area: 'Planning', icon: 'calendar', title: `${plural(noTT.length, 'teacher')} without a timetable`, detail: `${list(noTT.map((t) => first(t.name)))}. Without it AcademicFlow cannot suggest cover or class times.`, action: { label: 'Add timetables', to: '/admin/timetables' } });

  // 7. Urgent messages not confirmed after a day.
  for (const n of notices) {
    const missing = n.recipients.filter((r) => !r.ackAt);
    if (missing.length) out.push({ key: `ack-${n._id}`, tone: 'tip', area: 'Messages', icon: 'bell', title: `${plural(missing.length, 'teacher')} have not confirmed "${n.title}"`, detail: 'Send it again to just those teachers.',
      action: { label: 'Send again', to: '/admin/messages', state: { compose: { to: missing.map((r) => String(r.user)), urgent: true, title: n.title, body: n.body } } } });
  }

  // 8. School Word template.
  if (!(await DocTemplate.exists({ school: school._id, owner: null }))) out.push({ key: 'tpl', tone: 'tip', area: 'Materials', icon: 'file', title: 'Add the school Word template', detail: 'Every teacher\'s Word files would then come out in the school format.', action: { label: 'Add template', to: '/admin/templates' } });

  return { today, suggestions: sorted(out) };
}

// ---------- Teachers ----------
async function forTeacher(user) {
  const school = await School.findById(user.school);
  const today = todayIn(school?.timezone);
  const holidays = school?.holidays || [];
  const out = [];
  const [plan, drafts, att, leaves] = await Promise.all([
    suggestionsFor(user, { weeksAhead: 2 }),
    ContentItem.find({ user: user._id, savedToLibrary: { $ne: true }, expiresAt: { $ne: null } }).select('topic contentType expiresAt'),
    AttendanceRecord.find({ user: user._id, date: { $gte: addDays(today, -14) } }).select('status date'),
    LeaveRequest.find({ user: user._id, status: 'pending' }),
  ]);
  const soon = drafts.filter((d) => d.expiresAt - Date.now() < 12 * 3600000);
  if (soon.length) out.push({ key: 'drafts', tone: 'act', area: 'Library', icon: 'book', title: `${plural(soon.length, 'material')} will be removed within 12 hours`, detail: `${list(soon.map((d) => d.topic))} ${soon.length === 1 ? 'was' : 'were'} never saved.`, action: { label: 'Save them', to: '/teacher/library?tab=drafts' } });
  const noPlan = plan.suggestions.filter((s) => !s.revision && !s.hasLessonPlan);
  if (noPlan.length) out.push({ key: 'lp', tone: 'tip', area: 'Planning', icon: 'layers', title: `${plural(noPlan.length, 'coming week')} without a lesson plan`, detail: `${list(noPlan.map((s) => `${s.code || s.course} week ${s.week}`))}. Materials follow the lesson plan, so add one first.`, action: { label: 'Open term plans', to: `/teacher/courses/${noPlan[0].courseId}` } });
  const tests = plan.suggestions.filter((s) => (s.assessments || []).length && s.items.some((i) => /^rev-/.test(i.key) && !i.ready));
  for (const s of tests.slice(0, 2)) out.push({ key: `rev-${s.courseId}-${s.week}`, tone: 'act', area: 'Assessments', icon: 'alert', title: `${s.assessments.map((a) => a.title || a.kind).join(', ')} in week ${s.week} has no revision lesson yet`, detail: `${s.code || s.course}. AcademicFlow can write a revision presentation covering the weeks since the last assessment.`, action: { label: 'Make it', to: '/teacher' } });
  const late = att.filter((r) => r.status === 'late').length;
  if (late >= 3) out.push({ key: 'late', tone: 'tip', area: 'Attendance', icon: 'clock', title: `Late ${late} times in the last two weeks`, detail: `School starts at ${school?.dayStartTime || '07:30'}. Clocking in a few minutes earlier keeps your record clean.` });
  else if (att.length >= 5 && !late) out.push({ key: 'ontime', tone: 'good', area: 'Attendance', icon: 'check', title: 'On time every day for two weeks', detail: 'Nice work.' });
  if (!att.some((r) => r.date === today) && schoolDays(today, holidays).length) out.push({ key: 'clock', tone: 'tip', area: 'Attendance', icon: 'pin', title: 'Not clocked in today', detail: 'Clock in when you reach the gate.', action: { label: 'Clock in', to: '/teacher/attendance' } });
  if (leaves.some((l) => Date.now() - l.createdAt > 3 * DAY)) out.push({ key: 'leave', tone: 'tip', area: 'Leave', icon: 'out', title: 'A leave request is still waiting after 3 days', detail: 'You may want to remind the office.' });
  const ready = plan.suggestions.filter((s) => s.current && s.ready === s.total);
  if (ready.length) out.push({ key: 'ready', tone: 'good', area: 'Planning', icon: 'check', title: `Everything for this week is ready in ${list(ready.map((s) => s.code || s.course))}`, detail: 'You can start on next week.' });
  if (!(await DocTemplate.exists({ school: user.school, $or: [{ owner: user._id }, { owner: null }] }))) out.push({ key: 'tpl', tone: 'tip', area: 'Materials', icon: 'file', title: 'Using a school template?', detail: 'Add it once and every Word file comes out in that format.', action: { label: 'Add template', to: '/teacher/templates' } });
  return { today, suggestions: sorted(out) };
}

// ---------- Ministry ----------
async function forMinistry(type) {
  const d = await ministryDashboard(type);
  const sector = type === 'university' ? 'universities' : type === 'school' ? 'schools' : 'institutions';
  const out = [];
  // Transfers between institutions of the same kind.
  const byRes = {};
  for (const t of d.suggestedTransfers) (byRes[t.resource] ||= []).push(t);
  for (const [res, ts] of Object.entries(byRes)) {
    out.push({ key: `move-${res}`, tone: 'act', area: 'Resources', icon: 'layers', title: `Move ${ts.reduce((a, t) => a + t.quantity, 0)} ${res.toLowerCase()} between ${sector}`, detail: ts.map((t) => `${t.quantity} from ${t.from.replace(' (demo)', '')} to ${t.to.replace(' (demo)', '')}`).join('; ') + '. This uses spare units instead of buying new ones.', action: { label: 'See resource plan', to: '/ministry/resources' } });
  }
  // Gaps left after transfers: repair first, then buy.
  for (const g of d.resourceBalance) {
    const moved = (byRes[g.name] || []).reduce((a, t) => a + t.quantity, 0);
    const left = g.totalGap - moved;
    if (left <= 0) continue;
    const faulty = g.schools.filter((s) => s.balance < 0).reduce((a, s) => a + s.faulty, 0);
    const fix = Math.min(left, faulty);
    out.push({ key: `buy-${g.name}`, tone: 'act', area: 'Resources', icon: 'layers', title: fix >= left ? `Repair ${fix} ${g.name.toLowerCase()} instead of buying` : `${left} ${g.name.toLowerCase()} still missing after transfers`,
      detail: fix >= left ? `The ${sector} that are short have ${faulty} faulty units; fixing ${fix} closes the gap.` : `Repairing ${fix} faulty units helps; the other ${left - fix} need to be bought.` });
  }
  const surplusOnly = d.resourceBalance.filter((g) => g.totalSurplus > 0 && g.totalGap === 0 && g.kind !== 'digital');
  for (const g of surplusOnly) out.push({ key: `spare-${g.name}`, tone: 'tip', area: 'Resources', icon: 'layers', title: `${g.totalSurplus} spare ${g.name.toLowerCase()} and no ${sector.replace(/s$/, '')} short`, detail: `Offer them to the other sector${type ? '' : 's'} or keep them as replacements.` });
  const lic = d.resourceBalance.filter((g) => g.kind === 'digital' && g.totalSurplus > 0);
  for (const g of lic) out.push({ key: `lic-${g.name}`, tone: 'tip', area: 'Resources', icon: 'layers', title: `${g.totalSurplus} unused ${g.name}`, detail: `Licences cannot be moved like devices, but the next renewal can be reduced, or the seats reassigned where ${g.totalGap ? `${g.totalGap} are missing` : 'they are needed'}.` });

  // Attendance, leave and problems compared with the sector average.
  const s = d.schools.filter((x) => x.avgAttendanceRate > 0);
  const avg = s.length ? s.reduce((a, x) => a + x.avgAttendanceRate, 0) / s.length : 0;
  const low = s.filter((x) => x.avgAttendanceRate < avg - 3).sort((a, b) => a.avgAttendanceRate - b.avgAttendanceRate);
  for (const x of low) out.push({ key: `att-${x.schoolId}`, tone: 'act', area: 'Attendance', icon: 'clock', title: `${x.name.replace(' (demo)', '')} attendance is ${x.avgAttendanceRate}%`, detail: `${(avg - x.avgAttendanceRate).toFixed(1)} points below the average of ${avg.toFixed(1)}% for ${sector}. Worth a follow-up with the administrator.` });
  const best = [...s].sort((a, b) => b.avgAttendanceRate - a.avgAttendanceRate)[0];
  if (best && low.length) out.push({ key: 'att-best', tone: 'good', area: 'Attendance', icon: 'check', title: `${best.name.replace(' (demo)', '')} has the best attendance (${best.avgAttendanceRate}%)`, detail: `Its administrator could share what works with ${list(low.map((x) => x.name.replace(' (demo)', '')))}.` });
  const probs = [...d.schools].sort((a, b) => b.openProblems - a.openProblems);
  const pAvg = d.schools.length ? d.schools.reduce((a, x) => a + x.openProblems, 0) / d.schools.length : 0;
  for (const x of probs.filter((p) => p.openProblems >= 3 && p.openProblems > pAvg * 1.3)) out.push({ key: `prob-${x.schoolId}`, tone: 'act', area: 'Problems', icon: 'wrench', title: `${x.name.replace(' (demo)', '')} has ${x.openProblems} open problem reports`, detail: `The average is ${pAvg.toFixed(1)}. A maintenance visit could clear the backlog.` });
  for (const x of d.schools.filter((p) => p.pendingLeave >= 3)) out.push({ key: `leave-${x.schoolId}`, tone: 'tip', area: 'Leave', icon: 'out', title: `${x.pendingLeave} leave requests waiting at ${x.name.replace(' (demo)', '')}`, detail: 'Remind the administrator to decide them.' });
  const top = d.leaveByType[0];
  if (top && top.count >= 5) out.push({ key: 'leave-type', tone: 'tip', area: 'Leave', icon: 'out', title: `Most leave is ${top.key} leave (${top.count})`, detail: top.key === 'sick' ? 'A wellbeing or health check campaign may reduce it.' : 'Plan cover for the busiest months.' });

  // Teachers and material use.
  const made = await ContentItem.aggregate([{ $match: { school: { $in: d.schools.map((x) => x.schoolId) } } }, { $group: { _id: '$school', n: { $sum: 1 }, users: { $addToSet: '$user' } } }]);
  const use = Object.fromEntries(made.map((m) => [String(m._id), m]));
  const quiet = d.schools.filter((x) => x.teachers && (use[String(x.schoolId)]?.users.length || 0) / x.teachers < 0.5);
  if (quiet.length) out.push({ key: 'training', tone: 'tip', area: 'Teaching', icon: 'spark', title: `Few teachers use AcademicFlow materials at ${list(quiet.map((x) => x.name.replace(' (demo)', '')))}`, detail: 'A short training session could save their teachers hours of preparation every week.' });
  const ratio = d.schools.map((x) => ({ x, n: x.teachers })).sort((a, b) => a.n - b.n);
  if (ratio.length > 1 && ratio[ratio.length - 1].n - ratio[0].n >= 2) out.push({ key: 'staff', tone: 'tip', area: 'Staffing', icon: 'users', title: `${ratio[0].x.name.replace(' (demo)', '')} has the fewest teachers (${ratio[0].n})`, detail: `${ratio[ratio.length - 1].x.name.replace(' (demo)', '')} has ${ratio[ratio.length - 1].n}. Check student numbers before the next hiring round; visiting teachers could be shared.` });
  return { suggestions: sorted(out) };
}

// ---------- AI advice ----------
// The AI ranks and explains the suggestions already worked out, and must not invent numbers.
async function advice(role, suggestions, lang = 'en') {
  const top = suggestions.slice(0, 14);
  if (!top.length) return { advice: lang === 'ar' ? 'لا توجد اقتراحات الآن. كل شيء يسير جيدًا.' : 'Nothing needs attention right now. Everything looks on track.', model: 'rules' };
  const who = { admin: 'a school administrator', teacher: 'a teacher', ministry: 'an analyst at the Ministry of Education in Bahrain' }[role];
  const prompt = `You are an experienced education planning adviser helping ${who}. Below are findings worked out from their live data. Write the 3 to 5 most useful actions, most important first, as a numbered list. Each item: one short sentence saying what to do, then one short sentence saying why, using only the numbers below. Group related findings into one action where it makes sense. Plain, warm, human language. No headings, no em dashes, no new facts or numbers.${lang === 'ar' ? ' Write in Arabic.' : ''}

Findings:
${top.map((s, i) => `${i + 1}. [${s.tone === 'act' ? 'needs action' : s.tone === 'good' ? 'going well' : 'idea'}] ${s.title}. ${s.detail}`).join('\n')}`;
  try {
    const text = await claude.complete(prompt, null, { maxTokens: 700 });
    if (text) return { advice: text.replace(/\s*—\s*/g, ', ').trim(), model: claude.provider() };
  } catch { /* fall back below */ }
  const acts = top.filter((s) => s.tone !== 'good').slice(0, 4);
  return { advice: acts.map((s, i) => `${i + 1}. ${s.title}. ${s.detail}`).join('\n'), model: 'rules' };
}

module.exports = { forAdmin, forTeacher, forMinistry, advice };
