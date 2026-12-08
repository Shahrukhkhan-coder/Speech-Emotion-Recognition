// All backend calls live here. Set window.SER_API_BASE to use a different host.
const BASE = window.SER_API_BASE ?? '';

async function request(path, opts) {
  let r;
  try { r = await fetch(BASE + path, opts); }
  catch { throw new Error('Cannot reach the server. Check that it is running, then try again.'); }
  let body = null; try { body = await r.json(); } catch { /* non-JSON */ }
  if (!r.ok) {
    const d = body && body.detail;
    throw new Error(typeof d === 'string' ? d : Array.isArray(d) ? d.map(x => x.msg).join('; ') : `The server returned an error (HTTP ${r.status}).`);
  }
  return body;
}
export const getHealth = () => request('/api/health');
export const getModel = () => request('/api/model');
export const getSamples = () => request('/api/samples');
export function predict(blob, filename) {
  const fd = new FormData(); fd.append('audiofile', blob, filename);
  return request('/api/predict', { method: 'POST', body: fd });
}
