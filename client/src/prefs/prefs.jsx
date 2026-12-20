// Viewer preferences: language (English or Arabic, right to left) and theme (light or dark).
// Kept in localStorage so they survive a reload; everything still works if storage is blocked.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AR from './ar';
import { setLocale } from '../format';

const read = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

const PrefsCtx = createContext({ lang: 'en', theme: 'light', t: (s) => s });
export const usePrefs = () => useContext(PrefsCtx);
export const useT = () => useContext(PrefsCtx).t;

export function PrefsProvider({ children }) {
  const [lang, setLang] = useState(() => read('af_lang', 'en'));
  const [theme, setTheme] = useState(() => read('af_theme', 'light'));
  setLocale(lang);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    write('af_lang', lang);
  }, [lang]);
  useEffect(() => { document.documentElement.dataset.theme = theme; write('af_theme', theme); }, [theme]);
  // t('Text', { n: 3 }) looks the English text up in the Arabic dictionary; {n} placeholders are filled in.
  const t = useCallback((s, vars) => {
    let out = lang === 'ar' ? (AR[s] ?? s) : s;
    if (vars) Object.entries(vars).forEach(([k, v]) => { out = out.replaceAll(`{${k}}`, v); });
    return out;
  }, [lang]);
  const value = useMemo(() => ({ lang, setLang, theme, setTheme, t, rtl: lang === 'ar',
    locale: lang === 'ar' ? 'ar-BH' : 'en-GB' }), [lang, theme, t]);
  return <PrefsCtx.Provider value={value}>{children}</PrefsCtx.Provider>;
}
