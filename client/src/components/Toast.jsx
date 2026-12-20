// Short confirmation messages at the bottom of the screen, with an optional Undo.
// Also carries the "new in library" flag that lights up the Library menu item after a save.
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import Icon from './Icon';

const Ctx = createContext(null);
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }) {
  const [list, setList] = useState([]);
  const [libraryNew, setLibraryNew] = useState(false);
  const id = useRef(0);
  const dismiss = useCallback((k) => setList((l) => l.filter((x) => x.k !== k)), []);
  const show = useCallback(({ title, sub, action, kind = 'ok', ms = 5000 }) => {
    const k = ++id.current;
    setList((l) => [...l.slice(-2), { k, title, sub, action, kind }]);
    setTimeout(() => dismiss(k), ms);
    return k;
  }, [dismiss]);
  const value = useMemo(() => ({ show, dismiss, libraryNew, setLibraryNew }), [show, dismiss, libraryNew]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {list.map((x) => (
          <div key={x.k} className={`toast ${x.kind === 'error' ? 'error' : ''}`}>
            <Icon name={x.kind === 'error' ? 'alert' : 'check'} size={20} color="#FFE45C" />
            <div><b>{x.title}</b>{x.sub && <span className="s">{x.sub}</span>}</div>
            {x.action && <button className="t-act" onClick={() => { dismiss(x.k); x.action.fn(); }}>{x.action.label}</button>}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
