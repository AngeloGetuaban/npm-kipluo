# kipluo

Install [Kipluo](https://kipluo.com) components into your React project as editable source: interactive components with spring physics, touch gestures and synthesized sound.

```bash
npx kipluo add worm-loader
```

The CLI copies the component's files into `components/kipluo/`, installs [`@kipluo/core`](https://www.npmjs.com/package/@kipluo/core) and anything else it needs with your package manager, and adds the Kipluo styles to your global stylesheet. The code is yours to edit.

## Commands

| Command | What it does |
| --- | --- |
| `npx kipluo add <name...>` | Install one or more components |
| `npx kipluo search <words>` | Find components by name, type or description |
| `npx kipluo list` | List components. Filters: `--free`, `--paid`, `--type Loaders`, `--icons` |
| `npx kipluo info <name>` | Describe a component and how to install it |
| `npx kipluo init` | Install `@kipluo/core` and add the styles, without adding a component |
| `npx kipluo login <key>` | Save your license key on this machine |
| `npx kipluo whoami` | Show which license this machine uses |
| `npx kipluo logout` | Forget the key on this machine |

`add` flags: `--overwrite` replaces files you changed, `--yes` skips questions.

## Free and paid

Free components install without an account. Paid components need a license from [kipluo.com/pricing](https://kipluo.com/pricing):

```bash
npx kipluo login KPL-XXXXX-XXXXX-XXXXX-XXXXX
npx kipluo add physics-card-stack
```

The key is stored in `~/.kipluo/config.json`. In CI, set `KIPLUO_LICENSE_KEY` instead. Teammates don't need the key to build your app: commit the files the CLI adds. Only adding new paid components needs it.

## Requirements

- Node.js 18.17 or newer
- React 18+ with Tailwind CSS v4 (shadcn/ui projects work out of the box)
- A path alias such as `@/*` in `tsconfig.json`. The CLI reads it, and your `components.json` aliases if you use shadcn/ui.

## License

The CLI is MIT licensed. Components are covered by the [Kipluo license](https://kipluo.com/license).
