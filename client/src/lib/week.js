// School-week helpers. Bahrain's school week runs Sunday to Thursday.
import { today } from '../format';

const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export { addDays };
export const weekday = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay(); // 0 Sunday .. 6 Saturday

// The five school days of the current week. On Friday and Saturday this shows the week just finished.
export function schoolWeek(ref = today()) {
  const wd = weekday(ref);
  const sunday = addDays(ref, -wd);
  return [0, 1, 2, 3, 4].map((i) => addDays(sunday, i));
}
export const isWeekend = (iso = today()) => [5, 6].includes(weekday(iso));

// Week number of the term (term began on Sunday 6 September 2026).
export const TERM_START = '2026-09-06';
export function termWeek(ref = today()) {
  const days = Math.floor((new Date(`${ref}T12:00:00Z`) - new Date(`${TERM_START}T12:00:00Z`)) / 86400000);
  return days < 0 ? null : Math.floor(days / 7) + 1;
}
export const inRange = (iso, a, b) => iso >= String(a).slice(0, 10) && iso <= String(b).slice(0, 10);
