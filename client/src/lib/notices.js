import { useEffect } from 'react';

// Tells the menu badge to refresh after the inbox changes.
export const noticesChanged = () => window.dispatchEvent(new Event('af-notices'));
export function useNoticesChanged(fn) {
  useEffect(() => { window.addEventListener('af-notices', fn); return () => window.removeEventListener('af-notices', fn); }, [fn]);
}
export const KIND_ICON = { message: 'bell', leave: 'out', problem: 'wrench', timetable: 'calendar' };
export const KIND_COLOR = { message: 'var(--c-blue)', leave: 'var(--c-purple)', problem: 'var(--c-orange)', timetable: 'var(--c-teal)' };
