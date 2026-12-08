// Emotion metadata (colors + minimal face glyphs) and small UI icons.
const FACE = 'fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"';
const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="2.2" fill="currentColor" stroke="none"/>`;
export const EMOTIONS = {
  Angry:   { color: '#D4563E', face: `<path ${FACE} d="M11 13l9 4M37 13l-9 4M16 33q8-6 16 0"/>${dot(17, 22)}${dot(31, 22)}` },
  Disgust: { color: '#7C8F2F', face: `<path ${FACE} d="M12 22h8M28 22h8M13 12l8-2M15 31q4-4 8 0t8 0"/>` },
  Fear:    { color: '#7E5BC2', face: `<path ${FACE} d="M11 12q5-4 10 0M27 12q5-4 10 0"/><circle ${FACE} cx="17" cy="21" r="3.6"/><circle ${FACE} cx="31" cy="21" r="3.6"/><ellipse ${FACE} cx="24" cy="33" rx="3" ry="4"/>` },
  Happy:   { color: '#E0A21B', face: `<path ${FACE} d="M14 29q10 10 20 0"/>${dot(17, 19)}${dot(31, 19)}` },
  Neutral: { color: '#6C7A89', face: `<path ${FACE} d="M17 31h14"/>${dot(17, 20)}${dot(31, 20)}` },
  Sad:     { color: '#3F7CB8', face: `<path ${FACE} d="M12 17l8-3M36 17l-8-3M16 34q8-8 16 0"/>${dot(17, 22)}${dot(31, 22)}` }
};
export const emotionColor = e => (EMOTIONS[e] || { color: '#4B47A8' }).color;
export const faceSvg = (e, cls = '') => `<svg class="face ${cls}" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" stroke-width="2.4"/>${(EMOTIONS[e] || { face: '' }).face}</svg>`;

const P = {
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>', play: '<path d="m7 4 13 8-13 8z"/>', pause: '<path d="M8 5v14M16 5v14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>', arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>', download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  alert: '<path d="m21.7 18-8-14a2 2 0 0 0-3.5 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3zM12 9v4M12 17h.01"/>', info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  wave: '<path d="M3 12h2M7 8v8M11 4v16M15 8v8M19 10v4M22 12h-1"/>', check: '<path d="M20 6 9 17l-5-5"/>', file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6"/>'
};
export const icon = (n, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;
