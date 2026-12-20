// Small fetch wrapper that attaches the JWT and turns errors into readable messages.
const TOKEN_KEY = 'af_token';
export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } };

export async function api(path, { method = 'GET', body, form, raw } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(`/api${path}`, { method, headers, body: payload });
  if (raw) {
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
    return res;
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) { setToken(null); window.location.href = import.meta.env.VITE_STATIC_DEMO === 'true' ? '#/login' : '/login'; }
  if (!res.ok) {
    const err = new Error(data.error || res.statusText);
    err.details = data.details;
    err.status = res.status;
    throw err;
  }
  return data;
}

// Streams content generation (Server-Sent Events over a POST).
export async function streamGenerate(form, { onChunk, onDone, onError }) {
  const res = await fetch('/api/content/generate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${getToken()}`, Accept: 'text/event-stream' },
    body: form,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    return onError(data.error || res.statusText);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const ev = /event: (\w+)/.exec(block)?.[1];
      const data = JSON.parse(/data: (.*)/s.exec(block)?.[1] || '{}');
      if (ev === 'chunk') onChunk(data.text);
      else if (ev === 'done') onDone(data.item);
      else if (ev === 'error') onError(data.error);
    }
  }
}

export async function download(path, fallbackName) {
  const res = await api(path, { raw: true });
  const blob = await res.blob();
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || fallbackName;
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
