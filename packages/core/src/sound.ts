// Part of @kipluo/core (MIT). Mirrored from Kipluo's main repository: see README.md#contributing.
declare const process: { env?: Record<string, string | undefined> };
// Kipluo sound engine — stand-in for @kipluo/core/sound.
// Every sound is synthesized with the Web Audio API (no audio files), placed in stereo by where it
// happens on screen, and can travel between speakers while it plays (panFrom → panTo).
//
// Public API (what a component or an app uses):
//   setSoundEnabled(false)        turn every Kipluo sound off (persisted)
//   useSoundEnabled()             [enabled, setEnabled] for a toggle in your UI
//   useSfx(soundProp?)            per-component player; `sound={false}` on a component silences just it
//   play(name, { at, toward })    low-level: play a named sound from an element or screen x

import { useCallback, useSyncExternalStore } from "react";

export type SoundName =
  | "boop"
  | "boopLow"
  | "pop"
  | "drop"
  | "swish"
  | "swipe"
  | "chime"
  | "bonk"
  | "tick"
  | "boing"
  | "whoosh"
  | "sparkle"
  | "flip"
  | "bell"
  | "click"
  | "ding"
  | "meow";

export type PlayOptions = {
  /** Where the sound starts: an element (its centre), or a screen x in px. */
  at?: Element | number | null;
  /** Where it travels to while playing: an element, a screen x, or a pan value -1..1 via `towardPan`. */
  toward?: Element | number | null;
  towardPan?: number;
  /** Pitch multiplier (1 = default). Use it to map values to notes. */
  pitch?: number;
  /** Volume multiplier (1 = default). */
  volume?: number;
};

const STORAGE_KEY = "kipluo-sound";
const MASTER = 0.32;

/* ---------------- enabled state (external store) ---------------- */

let enabled = true;
let loaded = false;
const listeners = new Set<() => void>();

function loadEnabled() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) enabled = saved === "on";
  } catch {}
}

export function isSoundEnabled() {
  loadEnabled();
  return enabled;
}

export function setSoundEnabled(next: boolean) {
  enabled = next;
  try {
    localStorage.setItem(STORAGE_KEY, next ? "on" : "off");
  } catch {}
  if (!next) ctx?.suspend().catch(() => {});
  else ctx?.resume().catch(() => {});
  listeners.forEach((l) => l());
}

export function useSoundEnabled(): [boolean, (v: boolean) => void] {
  const value = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    isSoundEnabled,
    () => true,
  );
  return [value, setSoundEnabled];
}

/** Per-component player. `soundProp === false` silences this component only. */
export function useSfx(soundProp: boolean = true) {
  return useCallback((name: SoundName, opts?: PlayOptions) => {
    if (soundProp) play(name, opts);
  }, [soundProp]);
}

/* ---------------- audio graph ---------------- */

let ctx: AudioContext | null = null;
let master: GainNode;
let reverbSend: GainNode;
let noise: AudioBuffer;
const lastPlayed = new Map<string, number>();

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = MASTER;
    // Gentle limiter so overlapping sounds never clip.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    // A small, soft room so dry synth blips sound "placed" rather than electronic.
    const verb = ctx.createConvolver();
    verb.buffer = impulse(ctx, 1.1, 3.2);
    reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.18;
    reverbSend.connect(verb).connect(master);
    noise = whiteNoise(ctx, 1);
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

function whiteNoise(c: AudioContext, seconds: number) {
  const buf = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function impulse(c: AudioContext, seconds: number, decay: number) {
  const len = c.sampleRate * seconds;
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay;
  }
  return buf;
}

function panOf(target: Element | number | null | undefined): number {
  if (target == null || typeof window === "undefined") return 0;
  const x = typeof target === "number" ? target : (() => {
    const r = target.getBoundingClientRect();
    return r.left + r.width / 2;
  })();
  return Math.max(-0.85, Math.min(0.85, (x / window.innerWidth) * 2 - 1));
}

/** Output chain for one voice: gain envelope → stereo panner → master (+ reverb send). */
function voice(c: AudioContext, opts: PlayOptions | undefined, duration: number) {
  const out = c.createGain();
  out.gain.value = opts?.volume ?? 1;
  const pan = c.createStereoPanner();
  const t = c.currentTime;
  const from = panOf(opts?.at);
  pan.pan.setValueAtTime(from, t);
  const to = opts?.towardPan ?? (opts?.toward != null ? panOf(opts.toward) : null);
  if (to != null) pan.pan.linearRampToValueAtTime(Math.max(-1, Math.min(1, to)), t + duration);
  out.connect(pan);
  pan.connect(master);
  pan.connect(reverbSend);
  return out;
}

function env(g: GainNode, t: number, attack: number, peak: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function tone(
  c: AudioContext,
  dest: AudioNode,
  { type = "sine", f0, f1, start = 0, attack = 0.004, decay = 0.15, peak = 0.6, glide }: {
    type?: OscillatorType;
    f0: number;
    f1?: number;
    start?: number;
    attack?: number;
    decay?: number;
    peak?: number;
    glide?: number;
  },
) {
  const t = c.currentTime + start;
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + (glide ?? attack + decay * 0.6));
  const g = c.createGain();
  env(g, t, attack, peak, decay);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + attack + decay + 0.05);
  return o;
}

function noiseBurst(
  c: AudioContext,
  dest: AudioNode,
  { filter = "bandpass", f0, f1, q = 0.9, attack = 0.04, decay = 0.2, peak = 0.5 }: {
    filter?: BiquadFilterType;
    f0: number;
    f1: number;
    q?: number;
    attack?: number;
    decay?: number;
    peak?: number;
  },
) {
  const t = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = noise;
  const bf = c.createBiquadFilter();
  bf.type = filter;
  bf.Q.value = q;
  bf.frequency.setValueAtTime(f0, t);
  bf.frequency.exponentialRampToValueAtTime(f1, t + attack + decay);
  const g = c.createGain();
  env(g, t, attack, peak, decay);
  src.connect(bf).connect(g).connect(dest);
  src.start(t, Math.random() * 0.5);
  src.stop(t + attack + decay + 0.05);
}

/* ---------------- the sound palette ---------------- */

// Short throttle per sound so a burst of events (e.g. 12 fast clicks) doesn't pile up voices.
const MIN_GAP: Partial<Record<SoundName, number>> = { tick: 28, swipe: 60, swish: 70, boop: 35, pop: 40, flip: 55, click: 30 };

const recipes: Record<SoundName, (c: AudioContext, out: GainNode, p: number) => number> = {
  // Soft rounded click: sine dropping in pitch, with a quiet octave on top.
  boop: (c, out, p) => {
    tone(c, out, { f0: 720 * p, f1: 430 * p, decay: 0.13, peak: 0.55 });
    tone(c, out, { type: "triangle", f0: 1440 * p, f1: 900 * p, decay: 0.06, peak: 0.12 });
    return 0.16;
  },
  boopLow: (c, out, p) => {
    tone(c, out, { f0: 420 * p, f1: 260 * p, decay: 0.15, peak: 0.55 });
    return 0.18;
  },
  // Bubble pop: quick upward sine flick.
  pop: (c, out, p) => {
    tone(c, out, { f0: 380 * p, f1: 980 * p, attack: 0.003, decay: 0.07, peak: 0.6, glide: 0.04 });
    return 0.09;
  },
  // Water drop: fast rising sine, then a tiny second plip.
  drop: (c, out, p) => {
    tone(c, out, { f0: 520 * p, f1: 1500 * p, attack: 0.003, decay: 0.11, peak: 0.55, glide: 0.06 });
    tone(c, out, { f0: 900 * p, f1: 1900 * p, start: 0.075, attack: 0.002, decay: 0.05, peak: 0.18, glide: 0.03 });
    return 0.16;
  },
  // Air swish: band-passed noise sweeping up.
  swish: (c, out, p) => {
    noiseBurst(c, out, { f0: 500 * p, f1: 3200 * p, attack: 0.07, decay: 0.2, peak: 0.55, q: 0.8 });
    return 0.28;
  },
  // Short finger swipe: brighter, quicker noise.
  swipe: (c, out, p) => {
    noiseBurst(c, out, { filter: "highpass", f0: 1400 * p, f1: 4200 * p, attack: 0.025, decay: 0.1, peak: 0.35, q: 0.5 });
    return 0.13;
  },
  // Success: two soft bell notes, a fifth apart.
  chime: (c, out, p) => {
    tone(c, out, { f0: 1046.5 * p, decay: 0.55, peak: 0.32 });
    tone(c, out, { type: "triangle", f0: 2093 * p, decay: 0.25, peak: 0.06 });
    tone(c, out, { f0: 1568 * p, start: 0.09, decay: 0.7, peak: 0.3 });
    return 0.8;
  },
  // Error: two muted notes stepping down.
  bonk: (c, out, p) => {
    tone(c, out, { type: "triangle", f0: 330 * p, decay: 0.16, peak: 0.45 });
    tone(c, out, { type: "triangle", f0: 247 * p, start: 0.11, decay: 0.22, peak: 0.45 });
    return 0.35;
  },
  // Tiny tick for steps, hovers and drags.
  tick: (c, out, p) => {
    tone(c, out, { f0: 2400 * p, attack: 0.001, decay: 0.025, peak: 0.18 });
    return 0.03;
  },
  // Spring boing: sine with a decaying wobble.
  boing: (c, out, p) => {
    const t = c.currentTime;
    const o = tone(c, out, { f0: 300 * p, f1: 420 * p, decay: 0.38, peak: 0.45, glide: 0.3 });
    const lfo = c.createOscillator();
    lfo.frequency.value = 14;
    const depth = c.createGain();
    depth.gain.setValueAtTime(60 * p, t);
    depth.gain.exponentialRampToValueAtTime(1, t + 0.38);
    lfo.connect(depth).connect(o.frequency);
    lfo.start(t);
    lfo.stop(t + 0.45);
    return 0.42;
  },
  // Very soft air movement, for hovers and magnet pulls.
  whoosh: (c, out, p) => {
    noiseBurst(c, out, { filter: "lowpass", f0: 400 * p, f1: 1400 * p, attack: 0.08, decay: 0.18, peak: 0.22, q: 0.3 });
    return 0.26;
  },
  // Little sparkle: three quick high notes.
  sparkle: (c, out, p) => {
    [1568, 2093, 2637].forEach((f, i) => tone(c, out, { f0: f * p, start: i * 0.045, decay: 0.18, peak: 0.16 }));
    return 0.32;
  },
  // Crisp paper flip for carousels and card turns.
  flip: (c, out, p) => {
    noiseBurst(c, out, { filter: "bandpass", f0: 950 * p, f1: 2900 * p, attack: 0.012, decay: 0.085, peak: 0.4, q: 1.1 });
    return 0.11;
  },
  // Warm desk bell harmonic pair.
  bell: (c, out, p) => {
    tone(c, out, { f0: 1318 * p, decay: 0.28, peak: 0.4 });
    tone(c, out, { type: "triangle", f0: 2637 * p, decay: 0.18, peak: 0.12 });
    return 0.3;
  },
  // Rounded mechanical shutter / latch click.
  click: (c, out, p) => {
    tone(c, out, { f0: 1750 * p, f1: 620 * p, attack: 0.001, decay: 0.032, peak: 0.42, glide: 0.018 });
    noiseBurst(c, out, { filter: "highpass", f0: 2200 * p, f1: 4200 * p, attack: 0.001, decay: 0.025, peak: 0.2, q: 0.7 });
    return 0.04;
  },
  // Cheerful bright star/coin ding.
  ding: (c, out, p) => {
    tone(c, out, { f0: 1760 * p, decay: 0.16, peak: 0.32 });
    tone(c, out, { f0: 2349 * p, start: 0.05, decay: 0.24, peak: 0.28 });
    return 0.3;
  },
  // Cute tiny cat chirp.
  meow: (c, out, p) => {
    tone(c, out, { f0: 560 * p, f1: 920 * p, attack: 0.012, decay: 0.08, peak: 0.42, glide: 0.065 });
    tone(c, out, { type: "triangle", f0: 910 * p, f1: 660 * p, start: 0.065, attack: 0.008, decay: 0.11, peak: 0.26, glide: 0.09 });
    return 0.19;
  },
};

export function play(name: SoundName, opts?: PlayOptions) {
  if (!isSoundEnabled()) return;
  if (typeof document !== "undefined" && document.hidden) return;
  // Throttle per sound *and* screen region, so two components on opposite sides can still sound together.
  const now = performance.now();
  const gap = MIN_GAP[name] ?? 20;
  const key = `${name}:${Math.round(panOf(opts?.at) * 3)}`;
  if (now - (lastPlayed.get(key) ?? 0) < gap) return;
  lastPlayed.set(key, now);

  const c = audio();
  if (!c || c.state !== "running") return; // browsers allow audio only after a click or key press
  const pitch = opts?.pitch ?? 1;
  // Estimate duration first so the pan ramp matches the sound length.
  const out = voice(c, opts, name === "chime" ? 0.8 : name === "boing" ? 0.42 : 0.25);
  recipes[name](c, out, pitch);
}

/** Pentatonic note ratios: map an index or value to a pleasant pitch. */
export const PENTATONIC = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2, 9 / 4, 5 / 2];
export const notePitch = (i: number) => PENTATONIC[((i % PENTATONIC.length) + PENTATONIC.length) % PENTATONIC.length];

/** Call once from a user gesture (e.g. the sound toggle) so later sounds can play immediately. */
export function unlockAudio() {
  audio();
}

// Unlock on the visitor's first click, tap or key press, so hover sounds work afterwards.
if (typeof window !== "undefined") {
  if (typeof process !== "undefined" && process.env?.NODE_ENV !== "production") {
    (window as unknown as { __kipluoSound: unknown }).__kipluoSound = {
      state: () => ({ ctx: ctx?.state ?? "none", enabled: isSoundEnabled(), hidden: document.hidden }),
      play,
    };
  }
  const first = () => {
    if (isSoundEnabled()) audio();
    window.removeEventListener("pointerdown", first, true);
    window.removeEventListener("keydown", first, true);
  };
  window.addEventListener("pointerdown", first, true);
  window.addEventListener("keydown", first, true);
}
