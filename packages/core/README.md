# @kipluo/core

The engine behind [Kipluo](https://kipluo.com) components: spring physics, gesture helpers, synthesized spatial sound and theming. MIT licensed and free.

You usually don't install this by hand: `npx kipluo add <component>` installs it along with the component's source. Use it directly when you want the same springs and sounds in your own components.

```bash
npm install @kipluo/core
```

## Styles (Tailwind CSS v4)

Import once in your global stylesheet, after Tailwind:

```css
@import "tailwindcss";
@import "@kipluo/core/kipluo.css";
```

Components read your shadcn/ui theme variables (`--card`, `--border`, `--foreground`…). Anything you define yourself overrides the Kipluo defaults.

## Springs that never re-render

```tsx
"use client";
import { useRef } from "react";
import { springs, useSprings } from "@kipluo/core";

export function Nudge() {
  const ref = useRef<HTMLButtonElement>(null);
  const s = useSprings(["x"], springs.bouncy, ({ x }) => {
    if (ref.current) ref.current.style.transform = `translateX(${x}px)`;
  });
  return (
    <button ref={ref} onPointerEnter={() => s.animateTo({ x: 8 })} onPointerLeave={() => s.animateTo({ x: 0 })}>
      Hover me
    </button>
  );
}
```

Springs step at a fixed 120 Hz, settle on their own, and jump straight to the end when the user prefers reduced motion.

## Sound

```ts
import { play, setSoundEnabled } from "@kipluo/core";

play("boop", { at: event.currentTarget }); // panned toward where it happened
setSoundEnabled(false); // one switch for every Kipluo sound
```

Sounds are synthesized with Web Audio, so there are no audio files to load. Recipes: `boop`, `boopLow`, `pop`, `drop`, `swish`, `swipe`, `chime`, `bonk`, `tick`, `boing`, `whoosh`, `sparkle`, `flip`, `bell`, `click`, `ding`, `meow`. In components, `useSfx(soundProp)` respects both the global switch and a per-component `sound` prop.

## Colours and shadow

```tsx
import { KipluoTheme } from "@kipluo/core";

<KipluoTheme style="minimal" colors={{ accent: "#e11d48", outline: "#111" }} shadow="bottom-left">
  {/* every Kipluo component inside */}
</KipluoTheme>;
```

`withAppearance(Component)` adds the same `colors` and `shadow` props to a single component.

## Touch

`useTouchGuard(ref, "x" | "down")` stops the page from scrolling while a swipe belongs to your component, including on iOS Safari, where `touch-action` alone isn't enough.

## License

MIT. Premium Kipluo components are licensed separately: see [kipluo.com/license](https://kipluo.com/license).
