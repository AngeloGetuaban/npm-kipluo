# Kipluo for npm

The public npm packages behind [Kipluo](https://kipluo.com): interactive React components with spring physics, touch gestures and synthesized sound, installed into your project as editable source.

| Package | What it is | npm |
| --- | --- | --- |
| [`kipluo`](packages/cli) | The CLI: `npx kipluo add <component>` copies a component's source into your project | [![npm](https://img.shields.io/npm/v/kipluo)](https://www.npmjs.com/package/kipluo) |
| [`@kipluo/core`](packages/core) | The engine every component uses: springs, gesture helpers, spatial sound, theming | [![npm](https://img.shields.io/npm/v/@kipluo/core)](https://www.npmjs.com/package/@kipluo/core) |

```bash
npx kipluo add magnetic-surface
```

Browse every component at [kipluo.com/browse](https://kipluo.com/browse) and read the [docs](https://kipluo.com/docs). The Flutter package lives at [flutter-kipluo](https://github.com/AngeloGetuaban/flutter-kipluo).

## Develop

```bash
cd packages/core && npm ci && npm run typecheck && npm run build
node packages/cli/bin/kipluo.mjs --help
```

Point the CLI at a local site with `KIPLUO_REGISTRY_URL=http://localhost:3030`.

## Contributing

Issues and pull requests are welcome. This repository is mirrored from Kipluo's main repository, where the website and the components are built, so accepted changes are ported there and come back here with the next sync.

## License

MIT. Both packages are free. Paid components installed with the CLI are covered by the [Kipluo license](https://kipluo.com/license).
