// UI orchestration: input tabs, clip preview, recording, analysis, results, history.
import * as api from './api.js';
import { analyzeBlob, startRecording, recordingSupported } from './audio.js';
import { Waveform } from './waveform.js';
import { faceSvg, emotionColor, icon } from './icons.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const pct = v => `${Number(v).toFixed(1)}%`;
const S = { model: null, health: null, clip: null, busy: false, rec: null, result: null, history: [], win: [0.5, 3.5], maxBytes: 10 * 1024 * 1024 };
const wave = new Waveform($('#wave')), player = $('#player');

function toast(msg, type = 'info') {
  const el = document.createElement('div'); el.className = 'toast ' + type; el.textContent = msg; $('#toasts').append(el);
  setTimeout(() => el.classList.add('out'), 3800); setTimeout(() => el.remove(), 4200);
}

/* ---------- status & model info ---------- */
function paintStatus() {
  const h = S.health; let c = 'wait', t = 'Checking…';
  if (h === 'down') { c = 'bad'; t = 'Server offline'; } else if (h) { c = h.model_loaded ? 'ok' : 'bad'; t = h.model_loaded ? 'Model ready' : 'Model not loaded'; }
  const el = $('#status'); el.innerHTML = `<i class="dot ${c}"></i><span>${t}</span>`; el.title = h && h !== 'down' && h.error ? h.error : '';
}
const refreshHealth = async () => { try { S.health = await api.getHealth(); } catch { S.health = 'down'; } paintStatus(); };
async function loadModel() {
  try {
    const m = S.model = await api.getModel();
    S.win = [m.analysis_offset_seconds, m.analysis_offset_seconds + m.analysis_duration_seconds]; S.maxBytes = m.max_upload_mb * 1024 * 1024; $('#maxMb').textContent = m.max_upload_mb;
    const row = (l, v) => `<div class="kv"><span>${l}</span><b>${v}</b></div>`;
    $('#facts').innerHTML = (m.classes.length ? row('Emotions', m.classes.map(esc).join(', ')) : '') + row('Audio analyzed', `${m.analysis_offset_seconds}–${m.analysis_offset_seconds + m.analysis_duration_seconds} s of each clip`) +
      row('Features per time step', `${m.n_mfcc} MFCC + 12 chroma + 128 mel = ${m.n_mfcc + 140}`) + (m.input_shape.length ? row('Input shape', m.input_shape.join(' × ')) : '') +
      (m.test_accuracy != null ? row('Test accuracy', `${(m.test_accuracy * 100).toFixed(1)}%`) : '') + '<p class="note">Test accuracy comes from the model\'s own held-out test set (model_config.json). With six emotions, random guessing would score about 16.7%.</p>';
  } catch { $('#facts').innerHTML = '<p class="note">Model details are unavailable while the server is offline.</p>'; }
}

/* ---------- tabs ---------- */
function selectTab(name, focus) {
  document.querySelectorAll('[role=tab]').forEach(t => { const on = t.dataset.tab === name; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; if (on && focus) t.focus(); });
  ['upload', 'record', 'samples'].forEach(n => $('#panel-' + n).hidden = n !== name);
}
document.querySelectorAll('[role=tab]').forEach(t => {
  t.addEventListener('click', () => selectTab(t.dataset.tab));
  t.addEventListener('keydown', e => { const tabs = ['upload', 'record', 'samples'], i = tabs.indexOf(t.dataset.tab); if (e.key === 'ArrowRight') selectTab(tabs[(i + 1) % 3], true); if (e.key === 'ArrowLeft') selectTab(tabs[(i + 2) % 3], true); });
});

/* ---------- clip ---------- */
function clearClip() {
  if (S.clip) URL.revokeObjectURL(S.clip.url);
  S.clip = null; player.pause(); player.removeAttribute('src'); $('#clip').hidden = true; setPlayIcon(false);
}
async function loadClip(blob, { name, source, label = null }) {
  let info; try { info = await analyzeBlob(blob); } catch { return toast('This file could not be read as audio.', 'bad'); }
  clearClip(); S.clip = { blob, name, source, label, duration: info.duration, url: URL.createObjectURL(blob) };
  player.src = S.clip.url; $('#clip').hidden = false;
  $('#clipName').textContent = source === 'record' ? 'Your recording' : source === 'sample' ? `Sample · ${name}` : name;
  wave.set({ peaks: info.peaks, duration: info.duration, window: S.win }); $('#clipTime').textContent = `0:00 / ${fmt(info.duration)}`;
  const d = info.duration, note = $('#clipNote');
  note.textContent = d < 1 ? 'This clip is very short. The model needs about 1 second or more of audio.' : d > S.win[1] ? `Only the shaded part (${S.win[0]}–${S.win[1]} s) is analyzed.` : 'The shaded part is what the model listens to.';
  note.classList.toggle('warn', d < 1);
  showEmpty(); $('#clip').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
$('#clipRemove').addEventListener('click', () => { clearClip(); showEmpty(); });

/* ---------- upload ---------- */
function handleFile(file) {
  if (!file) return;
  if (!/\.wav$/i.test(file.name)) return toast('Only .wav files are supported.', 'bad');
  if (file.size > S.maxBytes) return toast(`That file is larger than ${S.maxBytes / 1048576} MB.`, 'bad');
  loadClip(file, { name: file.name, source: 'upload' });
}
const drop = $('#drop'), fileInput = $('#file');
drop.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => { const f = fileInput.files[0]; fileInput.value = ''; handleFile(f); });
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => handleFile(e.dataTransfer.files[0]));

/* ---------- samples ---------- */
async function loadSamples() {
  const box = $('#samples');
  try {
    const list = await api.getSamples();
    box.innerHTML = list.length ? list.map((s, i) => `<button type="button" class="sample" data-i="${i}">${icon('wave')}<b>Sample ${i + 1}</b><small>${s.seconds != null ? s.seconds + ' s' : 'WAV'}</small></button>`).join('') : '<p class="note">No samples found in static/samples.</p>';
    box.querySelectorAll('.sample').forEach(b => b.addEventListener('click', async () => {
      const s = list[b.dataset.i];
      try { const blob = await (await fetch(s.url)).blob(); loadClip(blob, { name: s.url.split('/').pop(), source: 'sample', label: s.dataset_label }); }
      catch { toast('Could not load that sample.', 'bad'); }
    }));
  } catch { box.innerHTML = '<p class="note">Samples are unavailable while the server is offline.</p>'; }
}

/* ---------- recording ---------- */
function setRecUI(on) {
  $('#recBtn').classList.toggle('on', on); $('#recBtn').setAttribute('aria-label', on ? 'Stop recording' : 'Start recording'); $('#recBtn').innerHTML = icon(on ? 'stop' : 'mic');
  $('#recHint').textContent = on ? 'Recording… tap again to stop.' : 'Tap the microphone and speak naturally for 3–4 seconds (10 s max).'; if (!on) { $('#recMeter').style.width = '0%'; }
}
function finishRecording() {
  if (!S.rec) return; const { blob, duration } = S.rec.stop(); S.rec = null; setRecUI(false);
  loadClip(blob, { name: `recording-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.wav`, source: 'record' }); $('#recTime').textContent = fmt(duration);
}
$('#recBtn').addEventListener('click', async () => {
  if (S.rec) return finishRecording(); $('#recMsg').textContent = '';
  if (!recordingSupported()) { $('#recMsg').textContent = 'Recording is not available in this browser or on this connection. Use localhost or HTTPS, or upload a file instead.'; return; }
  try {
    S.rec = await startRecording({ maxSeconds: 10, onTick: s => $('#recTime').textContent = fmt(s), onLevel: l => $('#recMeter').style.width = (l * 100) + '%', onLimit: finishRecording });
    setRecUI(true);
  } catch (e) {
    $('#recMsg').textContent = e.name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in your browser\'s site settings and try again.' : e.name === 'NotFoundError' ? 'No microphone was found.' : 'The microphone could not be started.';
  }
});

/* ---------- playback ---------- */
function setPlayIcon(playing) { $('#playBtn').innerHTML = icon(playing ? 'pause' : 'play'); $('#playBtn').setAttribute('aria-label', playing ? 'Pause' : 'Play'); }
function tick() {
  if (!S.clip) return; const d = S.clip.duration, t = player.currentTime;
  wave.setProgress(player.ended ? 0 : t / d); $('#clipTime').textContent = `${fmt(player.ended ? 0 : t)} / ${fmt(d)}`; if (!player.paused) requestAnimationFrame(tick);
}
$('#playBtn').addEventListener('click', () => player.paused ? player.play() : player.pause());
player.addEventListener('play', () => { setPlayIcon(true); tick(); });
player.addEventListener('pause', () => setPlayIcon(false));
player.addEventListener('ended', () => { setPlayIcon(false); tick(); });
$('#wave').addEventListener('click', e => { if (!S.clip) return; const r = e.currentTarget.getBoundingClientRect(); player.currentTime = ((e.clientX - r.left) / r.width) * S.clip.duration; tick(); });

/* ---------- result states ---------- */
const bars = n => `<div class="eq" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i style="animation-delay:${(i * 0.09).toFixed(2)}s"></i>`).join('')}</div>`;
function showEmpty() { S.result = null; $('#out').innerHTML = `<div class="state">${bars(9).replace('class="eq"', 'class="eq idle"')}<b>Your result will appear here.</b><span class="note">Choose, record or pick a clip, then press “Analyze emotion”.</span></div>`; }
const LOAD = ['Reading the audio…', 'Extracting voice features…', 'Running the model…', 'Preparing your result…'];
function showLoading() { $('#out').innerHTML = `<div class="state">${bars(9)}<b id="lmsg">${LOAD[0]}</b><span class="note">This usually takes a second or two.</span></div>`; }
function showError(msg) {
  $('#out').innerHTML = `<div class="alert" role="alert">${icon('alert')}<div>${esc(msg)}</div></div><div class="row"><button type="button" class="btn" data-a="retry">Try again</button></div>`;
}
function showResult(r) {
  S.result = r; const top = r.probabilities[0], second = r.probabilities[1], gap = top.probability - second.probability, c = emotionColor(top.emotion);
  const insight = gap < 15 ? `Close call: ${esc(top.emotion)} ${pct(top.probability)} vs ${esc(second.emotion)} ${pct(second.probability)}, only ${gap.toFixed(1)} points apart.` : `${esc(top.emotion)} leads ${esc(second.emotion)} by ${gap.toFixed(1)} points.`;
  const acc = S.model && S.model.test_accuracy != null ? `This model scored ${(S.model.test_accuracy * 100).toFixed(1)}% on its own test set across six emotions (guessing would score about 16.7%). ` : '';
  const end = r.analysis.clip_seconds != null ? Math.min(r.analysis.offset_seconds + r.analysis.duration_seconds, r.analysis.clip_seconds) : r.analysis.offset_seconds + r.analysis.duration_seconds;
  const lab = S.clip && S.clip.label ? `<p class="match ${S.clip.label === top.emotion ? 'yes' : 'no'}">${icon(S.clip.label === top.emotion ? 'check' : 'info')}<span>Dataset label for this sample: <b>${esc(S.clip.label)}</b> · the model ${S.clip.label === top.emotion ? 'agrees' : 'disagrees'}.</span></p>` : '';
  $('#out').innerHTML = `<div class="res" style="--c:${c}"><div class="rtop">${faceSvg(top.emotion, 'big')}<div><span class="eyebrow">Detected emotion</span><h3 class="serif">${esc(top.emotion)}</h3><p class="conf"><b>${pct(r.confidence)}</b> model confidence</p></div></div>
    <ol class="pbars">${r.probabilities.map((p, i) => `<li class="${i === 0 ? 'top' : ''}" style="--c:${emotionColor(p.emotion)}"><span>${esc(p.emotion)}</span><div class="bt"><i data-w="${p.probability}"></i></div><b>${pct(p.probability)}</b></li>`).join('')}</ol>
    <p class="insight">${insight}</p>${lab}
    <p class="rnote">${icon('info')}<span>${acc}Treat this as a hint, not a verdict.</span></p>
    <div class="row"><button type="button" class="btn p" data-a="download">${icon('download')}Download summary</button><button type="button" class="btn" data-a="again">Analyze another clip</button></div>
    <small class="meta">Analyzed ${r.analysis.offset_seconds}–${end.toFixed(1)} s · processed in ${r.processing_ms} ms</small></div>`;
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll('.pbars .bt i').forEach(el => el.style.width = el.dataset.w + '%')));
}

/* ---------- analysis ---------- */
async function analyze() {
  if (!S.clip || S.busy) return; S.busy = true; $('#analyzeBtn').disabled = true; showLoading(); let n = 0;
  const t = setInterval(() => { const e = $('#lmsg'); if (e) e.textContent = LOAD[++n % 4]; }, 1100);
  try {
    const r = await api.predict(S.clip.blob, S.clip.name); showResult(r);
    S.history.unshift({ emotion: r.probabilities[0].emotion, confidence: r.confidence, name: S.clip.source === 'record' ? 'Recording' : S.clip.name, at: new Date() }); paintHistory();
  } catch (e) { showError(e.message); toast(e.message, 'bad'); }
  finally { clearInterval(t); S.busy = false; $('#analyzeBtn').disabled = false; $('#outCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
}
$('#analyzeBtn').addEventListener('click', analyze);
$('#out').addEventListener('click', e => {
  const a = e.target.closest('[data-a]')?.dataset.a;
  if (a === 'retry') analyze();
  else if (a === 'again') { clearClip(); showEmpty(); $('#inputCard').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  else if (a === 'download') download();
});
function download() {
  const r = S.result; if (!r) return;
  const lines = ['Speech Emotion Recognition: result summary', '', `Date: ${new Date().toLocaleString()}`, `Audio: ${S.clip ? S.clip.name : 'n/a'}`, `Detected emotion: ${r.emotion} (${pct(r.confidence)} model confidence)`, '', 'All emotions:', ...r.probabilities.map(p => `  ${p.emotion}: ${pct(p.probability)}`), '', `Analyzed ${r.analysis.offset_seconds}-${r.analysis.offset_seconds + r.analysis.duration_seconds} s of the clip.`, 'This is a statistical estimate for learning and demonstration, not a judgment of a person.'];
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' })); a.download = `emotion-result-${r.emotion.toLowerCase()}.txt`; a.click(); URL.revokeObjectURL(a.href); toast('Summary downloaded.', 'ok');
}

/* ---------- history ---------- */
function paintHistory() {
  $('#histSec').hidden = !S.history.length;
  $('#hist').innerHTML = S.history.slice(0, 8).map(h => `<div class="hchip" style="--c:${emotionColor(h.emotion)}"><i></i><b>${esc(h.emotion)}</b><span>${pct(h.confidence)}</span><small title="${esc(h.name)}">${esc(h.name)} · ${h.at.toLocaleTimeString()}</small></div>`).join('');
}

/* ---------- boot ---------- */
document.querySelectorAll('[data-icon]').forEach(el => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)));
$('#voice').innerHTML = Array.from({ length: 36 }, (_, i) => `<i style="--h:${(22 + 70 * Math.abs(Math.sin(i * 0.55) * Math.cos(i * 0.21))).toFixed(0)}%;animation-delay:${(i * 0.07).toFixed(2)}s"></i>`).join('');
showEmpty(); refreshHealth(); loadModel(); loadSamples(); setInterval(refreshHealth, 30000);
