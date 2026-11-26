// Part of @kipluo/core (MIT). Mirrored from Kipluo's main repository: see README.md#contributing.
import type { ComponentType, ReactNode } from "react";
import { appearanceVars, type AppearanceProps, type KipluoColors, type KipluoShadow } from "./appearance";

type StyleId = "playful" | "minimal" | "mono";

/**
 * Sets the Kipluo look for everything inside it: style preset, colours and shadow.
 * Nest it to theme one section, or wrap a single component.
 *
 *   <KipluoTheme style="minimal" colors={{ accent: "#e11d48" }} shadow="bottom-left">…</KipluoTheme>
 *
 * Renders a `display: contents` element, so it never affects layout.
 */
export function KipluoTheme({
  style,
  colors,
  shadow,
  children,
}: {
  style?: StyleId;
  colors?: KipluoColors;
  shadow?: KipluoShadow;
  children: ReactNode;
}) {
  return (
    <div data-kstyle={style} className="contents" style={appearanceVars(colors, shadow)}>
      {children}
    </div>
  );
}

/**
 * Adds `colors` and `shadow` props to a component. Every Kipluo component is exported through
 * this, so `<StarRating colors={{ accent: "#e11d48" }} shadow={false} />` just works.
 */
export function withAppearance<P extends object>(Component: ComponentType<P>, displayName?: string) {
  function Themed({ colors, shadow, ...rest }: P & AppearanceProps) {
    const vars = appearanceVars(colors, shadow);
    const inner = <Component {...(rest as P)} />;
    return vars ? (
      <div className="contents" style={vars}>
        {inner}
      </div>
    ) : (
      inner
    );
  }
  Themed.displayName = displayName ?? Component.displayName ?? Component.name;
  return Themed;
}
