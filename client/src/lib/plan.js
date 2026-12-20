// Making the materials a term-plan week needs, from the "Next up" card or the course page.
import { api } from '../api';

// Writes one material for a week (no streaming) and saves it to the library. A lesson plan made this
// way also becomes that week's lesson plan, so the slides and worksheet written after it follow it.
export async function makeForWeek(s, item, { use } = {}) {
  const fd = new FormData();
  fd.append('contentType', item.type);
  fd.append('topic', item.topic || s.topic || s.course);
  if (s.gradeLevel || s.classes?.[0]) fd.append('gradeLevel', s.gradeLevel || s.classes[0]);
  if (item.extraInstructions) fd.append('extraInstructions', item.extraInstructions);
  fd.append('courseId', s.courseId);
  fd.append('week', String(s.week));
  fd.append('saveToLibrary', 'true');
  const { item: made } = await api('/content/generate', { method: 'POST', form: fd });
  if (item.type === 'lesson_plan') {
    const lp = new FormData(); lp.append('contentId', made._id); if (use) lp.append('use', 'true');
    await api(`/courses/${s.courseId}/weeks/${s.week}/lesson-plan`, { method: 'POST', form: lp });
  }
  return made;
}

// Opens the full Make material page with everything filled in, for teachers who want to check first.
export const generateState = (s, item) => ({
  form: { contentType: item.type, topic: item.topic || s.topic, gradeLevel: s.gradeLevel || s.classes?.[0] || '', extraInstructions: item.extraInstructions || '', courseId: s.courseId, week: s.week },
});
