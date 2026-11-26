// Part of @kipluo/core (MIT). Mirrored from Kipluo's main repository: see README.md#contributing.
// Kipluo appearance API: colours and shadow for any component, at app, section or component level.
// Everything resolves to CSS custom properties that every component reads, so an override on a
// parent reaches every part of every component inside it.
import type { CSSProperties } from "react";

/** Colours a customer can set. Any omitted key keeps the current style's colour. */
export type KipluoColors = {
  /** Outline / stroke colour (borders, icon strokes, chart lines). */
  outline?: string;
  /** Body colour: card faces, button bodies, knobs, bubble backgrounds. */
  fill?: string;
  /** The bright colour: active states, filled stars, progress, primary buttons. */
  accent?: string;
  /** Text and icon colour drawn on top of `accent`. */
  accentText?: string;
  /** Text colour inside the component. */
  text?: string;
  /** Empty tracks: slider rails, ring backgrounds, unfilled stars. */
  track?: string;
  /** Success colour. */
  success?: string;
  /** Error colour. */
  danger?: string;
};

export type ShadowDirection = "bottom-right" | "bottom-left" | "top-right" | "top-left" | "bottom" | "top" | "glow";

/**
 * Shadow setting:
 * - `false` or `"none"`: no shadow
 * - a direction preset (default `"bottom-right"`, the Kipluo toy look)
 * - an object for full control
 */
export type KipluoShadow =
  | false
  | "none"
  | ShadowDirection
  | {
      direction?: ShadowDirection;
      /** Distance in px (default 4). */
      distance?: number;
      /** Blur in px (default 0, a hard toy shadow). */
      blur?: number;
      /** Colour (default: the outline colour). */
      color?: string;
    };

export type AppearanceProps = {
  /** Override this component's colours (outline, fill, accent, text, track, success, danger). */
  colors?: KipluoColors;
  /** Shadow: false to remove, a direction like "bottom-left", or { direction, distance, blur, color }. */
  shadow?: KipluoShadow;
};

const DIRS: Record<ShadowDirection, [number, number]> = {
  "bottom-right": [1, 1],
  "bottom-left": [-1, 1],
  "top-right": [1, -1],
  "top-left": [-1, -1],
  bottom: [0, 1],
  top: [0, -1],
  glow: [0, 0],
};

/** The CSS box-shadow value for a shadow setting. */
export function shadowValue(shadow: KipluoShadow | undefined): string | undefined {
  if (shadow === undefined) return undefined;
  if (shadow === false || shadow === "none") return "none";
  const spec = typeof shadow === "string" ? { direction: shadow } : shadow;
  const dir = spec.direction ?? "bottom-right";
  const d = spec.distance ?? 4;
  const color = spec.color ?? "var(--kp-outline, var(--edge))";
  if (dir === "glow") return `0 0 ${spec.blur ?? 14}px ${Math.max(1, d / 2)}px ${color}`;
  const [x, y] = DIRS[dir];
  return `${x * d}px ${y * d}px ${spec.blur ?? 0}px 0 ${color}`;
}

/** CSS variables for a colours + shadow override. Spread into a `style` prop. */
export function appearanceVars(colors?: KipluoColors, shadow?: KipluoShadow): CSSProperties | undefined {
  if (!colors && shadow === undefined) return undefined;
  const v: Record<string, string> = {};
  if (colors?.outline) {
    v["--kp-line"] = colors.outline;
    v["--kp-outline"] = colors.outline;
  }
  if (colors?.fill) v["--kp-fill"] = colors.fill;
  if (colors?.accent) v["--kp-accent"] = colors.accent;
  if (colors?.accentText) v["--kp-accent-ink"] = colors.accentText;
  if (colors?.text) {
    v["--kp-text"] = colors.text;
    v.color = colors.text;
  }
  if (colors?.track) v["--kp-track"] = colors.track;
  if (colors?.success) v["--kp-ok"] = colors.success;
  if (colors?.danger) v["--kp-bad"] = colors.danger;
  const sh = shadowValue(shadow);
  if (sh) {
    v["--kp-shadow"] = sh;
    // Pressed state: the button moves toward its shadow, which shrinks to a quarter.
    if (sh === "none") {
      v["--kp-shadow-pressed"] = "none";
      v["--kp-press-x"] = "0px";
      v["--kp-press-y"] = "1px";
    } else if (typeof shadow === "object" || typeof shadow === "string") {
      const spec = typeof shadow === "string" ? { direction: shadow as ShadowDirection } : shadow;
      const dir = spec.direction ?? "bottom-right";
      const d = spec.distance ?? 4;
      const [x, y] = DIRS[dir];
      const color = spec.color ?? "var(--kp-outline, var(--edge))";
      v["--kp-shadow-pressed"] = dir === "glow" ? sh : `${x * d * 0.25}px ${y * d * 0.25}px ${spec.blur ?? 0}px 0 ${color}`;
      v["--kp-press-x"] = `${x * d * 0.75}px`;
      v["--kp-press-y"] = `${y * d * 0.75}px`;
    }
  }
  return v as CSSProperties;
}

/** Code a customer can paste, for the Customize panel and docs. */
export function appearanceSnippet(component: string, colors: KipluoColors, shadow: KipluoShadow | undefined) {
  const parts: string[] = [];
  const c = Object.entries(colors).filter(([, val]) => val);
  if (c.length) parts.push(`colors={{ ${c.map(([k, val]) => `${k}: "${val}"`).join(", ")} }}`);
  if (shadow !== undefined) {
    const val =
      typeof shadow === "object" && shadow
        ? `{ ${Object.entries(shadow)
            .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
            .join(", ")} }`
        : JSON.stringify(shadow);
    parts.push(`shadow={${val}}`);
  }
  return `<${component}${parts.length ? `\n  ${parts.join("\n  ")}\n` : " "}/>`;
}
