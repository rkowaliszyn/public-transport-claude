// Metronome: quarter notes, accent on 1. A lookahead scheduler books clicks on the AudioContext clock;
// the timer only wakes the scheduler up. The playhead for highlighting is derived from the same clock,
// so what you see is what you hear (minus the output latency).

export type ClickSound = 'wood' | 'soft' | 'cow' | 'tick' | 'beep';
export const CLICK_SOUNDS: { id: ClickSound; label: string }[] = [
  { id: 'wood', label: 'Drewno (jak clave)' },
  { id: 'soft', label: 'Miękki klik' },
  { id: 'cow', label: 'Cowbell' },
  { id: 'tick', label: 'Suchy tick' },
  { id: 'beep', label: 'Klasyczny sinus' },
];

const LOOKAHEAD = 0.2; // seconds booked in advance
const TICK_MS = 25;

export interface Playhead {
  /** beats since start, 0-based */
  beat: number;
  /** 0..1 inside the current beat */
  frac: number;
}

interface Booked {
  t: number;
  idx: number;
  dur: number;
}

export class Metronome {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private worker: Worker | null = null;
  private silent: HTMLAudioElement | null = null;
  private nextTime = 0;
  private nextIdx = 0;
  private queue: Booked[] = [];
  running = false;

  bpm = 100;
  volume = 0.6;
  sound: ClickSound = 'wood';
  clickOn = true;

  /** Create/resume the context. Must be called from a user gesture (iOS). */
  unlock(): AudioContext {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
    }
    this.applyVolume();
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    // iOS: Web Audio is muted by the hardware silent switch. A playing <audio> element (and the "playback"
    // audio session where available) routes sound as media instead.
    try {
      const nav = navigator as unknown as { audioSession?: { type: string } };
      if (nav.audioSession) nav.audioSession.type = 'playback';
    } catch {
      /* not supported */
    }
    if (!this.silent) {
      const a = document.createElement('audio');
      a.src = makeSilentWav();
      a.loop = true;
      a.setAttribute('playsinline', '');
      a.volume = 0.01;
      this.silent = a;
    }
    void this.silent.play().catch(() => undefined);
    return this.ctx;
  }

  private applyVolume() {
    if (this.master) this.master.gain.value = Math.max(0, Math.min(1, this.volume)) * 0.9;
  }
  setVolume(v: number) {
    this.volume = v;
    this.applyVolume();
  }

  start() {
    const ctx = this.unlock();
    this.stopTimer();
    this.running = true;
    this.queue = [];
    this.nextIdx = 0;
    this.nextTime = ctx.currentTime + 0.1;
    this.startTimer();
    this.schedule();
  }

  stop() {
    this.running = false;
    this.stopTimer();
    this.queue = [];
    this.silent?.pause();
  }

  private startTimer() {
    try {
      const src = `setInterval(function(){postMessage(0)},${TICK_MS})`;
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      this.worker = new Worker(url);
      URL.revokeObjectURL(url);
      this.worker.onmessage = () => this.schedule();
    } catch {
      this.timer = setInterval(() => this.schedule(), TICK_MS);
    }
  }
  private stopTimer() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || !this.running) return;
    while (this.nextTime < ctx.currentTime + LOOKAHEAD) {
      const dur = 60 / this.bpm;
      const idx = this.nextIdx;
      if (this.clickOn) this.hit(this.nextTime, idx % 4 === 0);
      this.queue.push({ t: this.nextTime, idx, dur });
      this.nextTime += dur;
      this.nextIdx++;
    }
    // drop beats that are long gone
    const cutoff = ctx.currentTime - 2;
    while (this.queue.length > 2 && this.queue[0].t < cutoff) this.queue.shift();
  }

  /** Current playhead, compensated for output latency. null when nothing audible has started yet. */
  playhead(): Playhead | null {
    const ctx = this.ctx;
    if (!ctx || !this.running) return null;
    const lat = (ctx as AudioContext & { outputLatency?: number }).outputLatency || ctx.baseLatency || 0;
    const now = ctx.currentTime - lat;
    let cur: Booked | null = null;
    for (const b of this.queue) {
      if (b.t <= now) cur = b;
      else break;
    }
    if (!cur) return null;
    return { beat: cur.idx, frac: Math.max(0, Math.min(0.999, (now - cur.t) / cur.dur)) };
  }

  /** One-off preview of the current sound (settings). */
  preview() {
    const ctx = this.unlock();
    this.hit(ctx.currentTime + 0.02, true);
    this.hit(ctx.currentTime + 0.42, false);
    window.setTimeout(() => {
      if (!this.running) this.silent?.pause();
    }, 1200);
  }

  private hit(t: number, accent: boolean) {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.gain.value = accent ? 0.6 : 0.4;
    out.connect(this.master!);
    const env = (dur: number, att = 0.002) => {
      const e = ctx.createGain();
      e.gain.setValueAtTime(0.0001, t);
      e.gain.exponentialRampToValueAtTime(1, t + att);
      e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      e.connect(out);
      return e;
    };
    switch (this.sound) {
      case 'wood': {
        const o = ctx.createOscillator();
        const e = env(0.07);
        o.type = 'sine';
        const f0 = accent ? 1500 : 1100;
        o.frequency.setValueAtTime(f0 * 1.35, t);
        o.frequency.exponentialRampToValueAtTime(f0, t + 0.012);
        o.connect(e);
        o.start(t);
        o.stop(t + 0.09);
        break;
      }
      case 'soft': {
        const o = ctx.createOscillator();
        const e = env(0.05, 0.003);
        o.type = 'sine';
        o.frequency.value = accent ? 1500 : 1000;
        o.connect(e);
        o.start(t);
        o.stop(t + 0.07);
        break;
      }
      case 'cow': {
        const o1 = ctx.createOscillator();
        const o2 = ctx.createOscillator();
        const bp = ctx.createBiquadFilter();
        const lp = ctx.createBiquadFilter();
        const k = accent ? 1.12 : 1;
        const e = env(0.16);
        o1.type = 'square';
        o2.type = 'square';
        o1.frequency.value = 540 * k;
        o2.frequency.value = 800 * k;
        bp.type = 'bandpass';
        bp.frequency.value = 700 * k;
        bp.Q.value = 1;
        lp.type = 'lowpass';
        lp.frequency.value = 2600;
        o1.connect(bp);
        o2.connect(bp);
        bp.connect(lp);
        lp.connect(e);
        o1.start(t);
        o2.start(t);
        o1.stop(t + 0.18);
        o2.stop(t + 0.18);
        break;
      }
      case 'tick': {
        if (!this.noise) {
          this.noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.06), ctx.sampleRate);
          const d = this.noise.getChannelData(0);
          for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        const ns = ctx.createBufferSource();
        const bq = ctx.createBiquadFilter();
        const e = env(0.03, 0.001);
        ns.buffer = this.noise;
        bq.type = 'bandpass';
        bq.frequency.value = accent ? 3400 : 2800;
        bq.Q.value = 1.6;
        ns.connect(bq);
        bq.connect(e);
        ns.start(t);
        ns.stop(t + 0.05);
        break;
      }
      default: {
        const o = ctx.createOscillator();
        const e = env(0.06, 0.003);
        o.type = 'sine';
        o.frequency.value = accent ? 1200 : 800;
        o.connect(e);
        o.start(t);
        o.stop(t + 0.08);
      }
    }
  }
}

/** Where a beat position falls in a progression: bar, beat inside the bar, and 8/16-grid step. */
export function locate(p: Playhead, bars: number, gridLen: number) {
  const bar = Math.floor(p.beat / 4) % Math.max(1, bars);
  const beat = p.beat % 4;
  const perBeat = gridLen / 4;
  const step = beat * perBeat + Math.floor(p.frac * perBeat);
  return { bar, beat, step, lap: Math.floor(p.beat / (4 * Math.max(1, bars))) };
}

/** 0.25 s of 8-bit mono 8 kHz silence as a blob URL (8-bit PCM silence is 0x80). */
function makeSilentWav(): string {
  const n = 2000;
  const buf = new Uint8Array(44 + n).fill(0x80);
  const dv = new DataView(buf.buffer);
  const w = (o: number, t: string) => [...t].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  dv.setUint32(4, 36 + n, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, 1, true); // mono
  dv.setUint32(24, 8000, true);
  dv.setUint32(28, 8000, true);
  dv.setUint16(32, 1, true);
  dv.setUint16(34, 8, true);
  w(36, 'data');
  dv.setUint32(40, n, true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
