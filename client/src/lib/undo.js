// Runs an action after a short delay so the person can press Undo first.
// The action still runs if they move to another page; it is only skipped if Undo is pressed.
export function withUndo(toast, { title, sub, run, onUndo, onDone, label = 'Undo', ms = 5000 }) {
  let undone = false;
  const timer = setTimeout(async () => {
    if (undone) return;
    try { await run(); onDone?.(); } catch (e) { toast.show({ title: e.message, kind: 'error' }); onUndo?.(); }
  }, ms + 150);
  toast.show({ title, sub, ms, action: { label, fn: () => { undone = true; clearTimeout(timer); onUndo?.(); } } });
}
