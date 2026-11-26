// Part of @kipluo/core (MIT). Mirrored from Kipluo's main repository: see README.md#contributing.
// Tiny spring integrator — a stand-in for @kipluo/core/physics until that package exists.
// Semi-implicit Euler with a fixed timestep so behaviour is the same at any frame rate.

export type SpringConfig = { stiffness: number; damping: number; mass: number };

export const springs = {
  snappy: { stiffness: 420, damping: 30, mass: 1 },
  bouncy: { stiffness: 260, damping: 14, mass: 1 },
  gentle: { stiffness: 140, damping: 20, mass: 1 },
} satisfies Record<string, SpringConfig>;

const STEP = 1 / 120;
const REST_VELOCITY = 0.02;
const REST_DISTANCE = 0.02;

export type Spring1D = {
  value: number;
  velocity: number;
  target: number;
};

/** Advance one spring by `dt` seconds. Returns true while still moving. */
export function stepSpring(s: Spring1D, cfg: SpringConfig, dt: number): boolean {
  let remaining = Math.min(dt, 1 / 20); // clamp long frames (tab switch)
  while (remaining > 0) {
    const h = Math.min(STEP, remaining);
    const force = -cfg.stiffness * (s.value - s.target) - cfg.damping * s.velocity;
    s.velocity += (force / cfg.mass) * h;
    s.value += s.velocity * h;
    remaining -= h;
  }
  const moving =
    Math.abs(s.velocity) > REST_VELOCITY || Math.abs(s.value - s.target) > REST_DISTANCE;
  if (!moving) {
    s.value = s.target;
    s.velocity = 0;
  }
  return moving;
}

/** Shared frame loop: one rAF for every animating thing, stops when idle. */
type Tick = (dt: number) => boolean;
const ticks = new Set<Tick>();
let raf = 0;
let last = 0;

function frame(now: number) {
  const dt = last ? (now - last) / 1000 : 1 / 60;
  last = now;
  for (const t of ticks) if (!t(dt)) ticks.delete(t);
  if (ticks.size) raf = requestAnimationFrame(frame);
  else {
    raf = 0;
    last = 0;
  }
}

export function schedule(tick: Tick): () => void {
  ticks.add(tick);
  if (!raf) raf = requestAnimationFrame(frame);
  return () => ticks.delete(tick);
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.dataset.motion === "reduced") return true;
  if (document.documentElement.dataset.motion === "full") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Velocity tracker over a short window of pointer samples (px/s). */
export function createVelocityTracker() {
  let samples: { x: number; y: number; t: number }[] = [];
  return {
    reset() {
      samples = [];
    },
    push(x: number, y: number) {
      const t = performance.now();
      samples.push({ x, y, t });
      samples = samples.filter((s) => t - s.t < 100);
    },
    get(): { vx: number; vy: number } {
      if (samples.length < 2) return { vx: 0, vy: 0 };
      const a = samples[0];
      const b = samples[samples.length - 1];
      const dt = (b.t - a.t) / 1000 || 1 / 60;
      return { vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt };
    },
  };
}
