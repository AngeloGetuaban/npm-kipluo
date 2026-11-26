// Part of @kipluo/core (MIT). Mirrored from Kipluo's main repository: see README.md#contributing.
import { useCallback, useEffect, useRef } from "react";
import { prefersReducedMotion, schedule, stepSpring, type Spring1D, type SpringConfig } from "./spring";

/**
 * A set of named 1D springs that write straight to the DOM through `onFrame`,
 * so animating never re-renders React.
 */
export function useSprings<K extends string>(
  keys: readonly K[],
  config: SpringConfig,
  onFrame: (values: Record<K, number>) => void,
) {
  const state = useRef<Record<K, Spring1D>>(
    Object.fromEntries(keys.map((k) => [k, { value: 0, velocity: 0, target: 0 }])) as Record<K, Spring1D>,
  );
  const cfg = useRef(config);
  cfg.current = config;
  const frame = useRef(onFrame);
  frame.current = onFrame;
  const cancel = useRef<null | (() => void)>(null);

  const values = () =>
    Object.fromEntries(keys.map((k) => [k, state.current[k].value])) as Record<K, number>;

  const run = useCallback(() => {
    if (cancel.current) return;
    if (prefersReducedMotion()) {
      for (const k of keys) {
        const s = state.current[k];
        s.value = s.target;
        s.velocity = 0;
      }
      frame.current(values());
      return;
    }
    cancel.current = schedule((dt) => {
      let moving = false;
      for (const k of keys) if (stepSpring(state.current[k], cfg.current, dt)) moving = true;
      frame.current(values());
      if (!moving) cancel.current = null;
      return moving;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Animate toward targets (optionally with a starting velocity, for flings). */
  const animateTo = useCallback(
    (targets: Partial<Record<K, number>>, velocity?: Partial<Record<K, number>>) => {
      for (const k in targets) state.current[k].target = targets[k]!;
      if (velocity) for (const k in velocity) state.current[k].velocity = velocity[k]!;
      run();
    },
    [run],
  );

  /** Jump without animating (used while dragging: the finger is the spring). */
  const set = useCallback((values: Partial<Record<K, number>>) => {
    for (const k in values) {
      const s = state.current[k];
      s.value = values[k]!;
      s.target = values[k]!;
      s.velocity = 0;
    }
    cancel.current?.();
    cancel.current = null;
    frame.current(
      Object.fromEntries(keys.map((k) => [k, state.current[k].value])) as Record<K, number>,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const get = useCallback((k: K) => state.current[k], []);

  // Clear the handle too: React may unmount and remount (Strict Mode, Activity), and a stale
  // handle would make `run` think a loop is already going and never animate again.
  useEffect(
    () => () => {
      cancel.current?.();
      cancel.current = null;
    },
    [],
  );

  return { animateTo, set, get };
}
