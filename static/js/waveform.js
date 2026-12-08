// Canvas waveform with the model's analysis window shaded and a playback cursor.
export class Waveform {
  constructor(canvas) { this.c = canvas; this.peaks = []; this.dur = 0; this.win = null; this.progress = 0; new ResizeObserver(() => this.draw()).observe(canvas); }
  set({ peaks, duration, window: win }) { this.peaks = peaks; this.dur = duration; this.win = win; this.progress = 0; this.draw(); }
  setProgress(p) { this.progress = p; this.draw(); }
  draw() {
    const c = this.c, w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const css = getComputedStyle(document.documentElement), col = n => css.getPropertyValue(n).trim() || '#4B47A8';
    const n = this.peaks.length; if (!n || !this.dur) return;
    if (this.win) { const x0 = Math.min(1, this.win[0] / this.dur) * w, x1 = Math.min(1, this.win[1] / this.dur) * w; g.fillStyle = col('--wave-win'); g.beginPath(); g.roundRect(x0, 2, Math.max(0, x1 - x0), h - 4, 10); g.fill(); }
    const bw = w / n;
    this.peaks.forEach((p, i) => {
      const t = (i + .5) / n, sec = t * this.dur, inWin = this.win && sec >= this.win[0] && sec <= this.win[1], bh = Math.max(3, p * h * .82);
      g.fillStyle = t <= this.progress ? col('--wave-played') : inWin ? col('--wave-active') : col('--wave-idle');
      g.beginPath(); g.roundRect(i * bw + bw * .18, (h - bh) / 2, bw * .64, bh, bw * .32); g.fill();
    });
    if (this.progress > 0 && this.progress < 1) { g.fillStyle = col('--wave-played'); g.fillRect(this.progress * w - 1, 0, 2, h); }
  }
}
