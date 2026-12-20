// Formatting helpers. Dates and times use the viewer's language but always Latin digits and Bahrain time.
const UPPER = { hr: 'HR', it: 'IT', ict: 'ICT' };
export const label = (s = '') => UPPER[s] || String(s).replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
let LOCALE = 'en-GB';
export const setLocale = (l) => { LOCALE = l === 'ar' ? 'ar-BH-u-nu-latn' : 'en-GB'; };
const TZ = 'Asia/Bahrain';
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ }) : '');
export const fmtShort = (d) => (d ? new Date(d).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', timeZone: TZ }) : '');
export const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }) : '');
export const fmtDay = (d, opts) => new Date(d).toLocaleDateString(LOCALE, { timeZone: TZ, ...opts });
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
export const isoDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(d));
export const hourNow = () => Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: TZ }).format(new Date()));

// Each course or class gets its own folder colour, chosen from its name so it stays the same everywhere.
const COURSE = ['var(--c-blue)', 'var(--c-green)', 'var(--c-orange)', 'var(--c-purple)', 'var(--c-teal)', 'var(--c-pink)', 'var(--c-yellow)', 'var(--c-red)'];
export function courseColor(name = '') {
  const s = String(name).trim().toLowerCase();
  if (!s) return 'var(--c-blue)';
  let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COURSE[h % COURSE.length];
}
// Content types also have a fixed colour (used on chips and as the course colour fallback).
export const TYPE_COLOR = { lesson_plan: 'var(--c-green)', worksheet: 'var(--c-blue)', classwork: 'var(--c-teal)', homework: 'var(--c-purple)', mock_exam: 'var(--c-orange)', midterm_exam: 'var(--c-red)', final_exam: 'var(--c-pink)', presentation: 'var(--c-orange)', presentation_outline: 'var(--c-yellow)' };
