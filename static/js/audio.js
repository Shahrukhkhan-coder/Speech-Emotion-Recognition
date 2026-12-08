// Browser audio helpers: decode for the waveform, microphone recording, 16-bit WAV encoding.
const AC = () => window.AudioContext || window.webkitAudioContext;

export async function analyzeBlob(blob, bars = 160) {
  const ctx = new (AC())();
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    const data = buf.getChannelData(0), step = Math.max(1, Math.floor(data.length / bars)), peaks = [];
    for (let i = 0; i < bars; i++) { let m = 0; for (let j = i * step; j < Math.min((i + 1) * step, data.length); j++) m = Math.max(m, Math.abs(data[j])); peaks.push(m); }
    const top = Math.max(...peaks, 1e-6);
    return { duration: buf.duration, peaks: peaks.map(p => p / top) };
  } finally { ctx.close(); }
}

export function encodeWav(chunks, sampleRate) {
  const total = chunks.reduce((n, c) => n + c.length, 0), view = new DataView(new ArrayBuffer(44 + total * 2));
  const str = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); view.setUint32(4, 36 + total * 2, true); str(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); str(36, 'data'); view.setUint32(40, total * 2, true);
  let o = 44; for (const c of chunks) for (let i = 0; i < c.length; i++, o += 2) { const s = Math.max(-1, Math.min(1, c[i])); view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Blob([view], { type: 'audio/wav' });
}

export const recordingSupported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && AC() && window.AudioWorkletNode);

export async function startRecording({ maxSeconds = 10, onTick = () => {}, onLevel = () => {}, onLimit = () => {} } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
  const ctx = new (AC())();
  try {
    await ctx.audioWorklet.addModule(new URL('./recorder-worklet.js', import.meta.url));
    await ctx.resume();
  } catch (e) { stream.getTracks().forEach(t => t.stop()); ctx.close(); throw e; }
  const src = ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(ctx, 'pcm-recorder'), mute = ctx.createGain();
  mute.gain.value = 0; src.connect(node); node.connect(mute); mute.connect(ctx.destination); // muted: keeps the graph running without echo
  const chunks = []; let samples = 0, done = false;
  node.port.onmessage = e => {
    chunks.push(e.data); samples += e.data.length;
    let s = 0; for (let i = 0; i < e.data.length; i++) s += e.data[i] * e.data[i]; onLevel(Math.min(1, Math.sqrt(s / e.data.length) * 4));
  };
  const timer = setInterval(() => { const sec = samples / ctx.sampleRate; onTick(sec); if (sec >= maxSeconds && !done) onLimit(); }, 100);
  const teardown = () => { done = true; clearInterval(timer); node.port.onmessage = null; src.disconnect(); stream.getTracks().forEach(t => t.stop()); ctx.close(); };
  return {
    stop() { const sampleRate = ctx.sampleRate; teardown(); return { blob: encodeWav(chunks, sampleRate), duration: samples / sampleRate }; },
    cancel() { teardown(); }
  };
}
