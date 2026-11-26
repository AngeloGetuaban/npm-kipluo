#!/usr/bin/env node
// kipluo: install Kipluo components into your project as editable source.
// Zero dependencies; needs Node 18.17+ (built-in fetch).
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const VERSION = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../package.json"), "utf8")).version;
const BASE = (process.env.KIPLUO_REGISTRY_URL || "https://kipluo.com").replace(/\/+$/, "");
const CONFIG_DIR = process.env.KIPLUO_HOME || join(homedir(), ".kipluo");
const CONFIG = join(CONFIG_DIR, "config.json");

// ---------- output ----------
const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const bold = c(1), dim = c(2), green = c(32), yellow = c(33), red = c(31), cyan = c(36);
const out = (...a) => console.log(...a);
const fail = (msg, code = 1) => {
  console.error(`${red("✗")} ${msg}`);
  process.exit(code);
};

// ---------- config ----------
function readConfig() {
  try {
    return JSON.parse(readFileSync(CONFIG, "utf8"));
  } catch {
    return {};
  }
}
function writeConfig(cfg) {
  mkdirSync(CONFIG_DIR, { recursive: true });
  writeFileSync(CONFIG, JSON.stringify(cfg, null, 2) + "\n");
  try {
    chmodSync(CONFIG, 0o600);
  } catch {}
}
/** CI and teammates can use KIPLUO_LICENSE_KEY instead of `kipluo login`. */
const licenseKey = () => process.env.KIPLUO_LICENSE_KEY || readConfig().key || "";

/**
 * A random id for this machine, so a license counts machines rather than requests.
 * CI runners are throwaway machines: they all share one slot per license.
 */
function machineId() {
  if (process.env.CI) return "ci";
  const cfg = readConfig();
  if (cfg.machineId) return cfg.machineId;
  const id = randomBytes(16).toString("hex");
  writeConfig({ ...cfg, machineId: id });
  return id;
}

// ---------- http ----------
async function api(path, { method = "GET", body, auth = false } = {}) {
  const headers = { "x-kipluo-cli": VERSION, "x-kipluo-machine": machineId(), accept: "application/json" };
  if (body) headers["content-type"] = "application/json";
  if (auth && licenseKey()) headers.authorization = `Bearer ${licenseKey()}`;
  let res;
  try {
    res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    fail(`Couldn't reach ${BASE}. Check your connection. (${e.cause?.code ?? e.message})`);
  }
  let data = null;
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, ok: res.ok, data: data ?? {} };
}

// ---------- project detection ----------
function findUp(file, from = process.cwd()) {
  let dir = resolve(from);
  for (;;) {
    if (existsSync(join(dir, file))) return join(dir, file);
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}
function readJsonLoose(file) {
  try {
    // tsconfig allows comments and trailing commas.
    const text = readFileSync(file, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:"'])\/\/.*$/gm, "$1")
      .replace(/,(\s*[}\]])/g, "$1");
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function detectProject() {
  const pkgPath = findUp("package.json");
  if (!pkgPath) fail("No package.json found. Run this inside your project.");
  const root = dirname(pkgPath);
  const pkg = readJsonLoose(pkgPath) ?? {};
  const shadcn = existsSync(join(root, "components.json")) ? readJsonLoose(join(root, "components.json")) : null;
  const tsconfig = readJsonLoose(join(root, "tsconfig.json")) ?? readJsonLoose(join(root, "jsconfig.json"));

  // Where does "@/..." point? Default to ./src when it exists.
  const paths = tsconfig?.compilerOptions?.paths ?? {};
  const aliasKey = Object.keys(paths).find((k) => /^[@~#]\/\*$/.test(k));
  const alias = aliasKey ? aliasKey.slice(0, -2) : "@";
  const aliasTarget = aliasKey ? String(paths[aliasKey][0] ?? "./*").replace(/\/\*$/, "") : existsSync(join(root, "src")) ? "./src" : ".";
  const baseUrl = tsconfig?.compilerOptions?.baseUrl ?? ".";
  const aliasDir = resolve(root, baseUrl, aliasTarget);

  const componentsAlias = shadcn?.aliases?.components ?? `${alias}/components`;
  const utilsAlias = shadcn?.aliases?.utils ?? `${alias}/lib/utils`;
  const uiAlias = shadcn?.aliases?.ui ?? `${componentsAlias}/ui`;
  const toDir = (a) => join(aliasDir, a.startsWith(`${alias}/`) ? a.slice(alias.length + 1) : a);

  const lock = [
    ["pnpm-lock.yaml", "pnpm"],
    ["bun.lockb", "bun"],
    ["bun.lock", "bun"],
    ["yarn.lock", "yarn"],
    ["package-lock.json", "npm"],
  ].find(([f]) => findUp(f, root));
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  return {
    root,
    deps,
    pm: lock ? lock[1] : "npm",
    usesTypeScript: !!readJsonLoose(join(root, "tsconfig.json")),
    componentsAlias,
    utilsAlias,
    uiAlias,
    componentsDir: toDir(componentsAlias),
    utilsFile: toDir(utilsAlias),
    uiDir: toDir(uiAlias),
  };
}

function install(project, specs) {
  const missing = specs.filter((s) => {
    const name = s.startsWith("@") ? "@" + s.slice(1).split("@")[0] : s.split("@")[0];
    return !project.deps[name];
  });
  if (!missing.length) return;
  const args = project.pm === "npm" ? ["install", ...missing] : ["add", ...missing];
  out(dim(`$ ${project.pm} ${args.join(" ")}`));
  const r = spawnSync(project.pm, args, { cwd: project.root, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) fail(`Installing dependencies failed. Run it yourself: ${project.pm} ${args.join(" ")}`);
  for (const s of missing) project.deps[s.startsWith("@") ? "@" + s.slice(1).split("@")[0] : s.split("@")[0]] = "*";
}

async function confirm(question) {
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`${question} ${dim("(y/N)")} `)).trim().toLowerCase();
  rl.close();
  return answer === "y" || answer === "yes";
}

const UTILS = `import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
`;

function findGlobalCss(root) {
  const candidates = ["src/app/globals.css", "app/globals.css", "src/styles/globals.css", "styles/globals.css", "src/index.css", "src/globals.css", "src/app.css", "app/app.css"];
  return candidates.map((f) => join(root, f)).find((f) => existsSync(f)) ?? null;
}
function ensureCss(project, { quiet = false } = {}) {
  const css = findGlobalCss(project.root);
  const line = '@import "@kipluo/core/kipluo.css";';
  if (!css) {
    if (!quiet) out(`${yellow("!")} Add this to your global stylesheet, after Tailwind:\n  ${cyan(line)}`);
    return;
  }
  const text = readFileSync(css, "utf8");
  if (text.includes("@kipluo/core/kipluo.css")) return;
  const tw = text.match(/^@import[ \t]+["']tailwindcss["'][^\n]*$/m);
  const next = tw ? text.replace(tw[0], `${tw[0]}\n${line}`) : `${line}\n${text}`;
  writeFileSync(css, next);
  out(`${green("✓")} Added the Kipluo styles to ${relative(project.root, css)}`);
}

// ---------- commands ----------
async function cmdLogin(args) {
  const key = args[0] || process.env.KIPLUO_LICENSE_KEY;
  if (!key) fail("Usage: npx kipluo login <license-key>\nYour key is on your purchase success page and in your browser at kipluo.com.");
  // Checks the key and claims this machine's slot on the license.
  const r = await api("/api/license/activate", { method: "POST", body: { key } });
  if (r.status === 429) fail(r.data.message ?? r.data.error ?? "Too many attempts. Wait a minute.");
  if (!r.data.valid) fail(r.data.message ?? r.data.error ?? "That key didn't work.");
  writeConfig({ ...readConfig(), key: key.trim().toUpperCase().replace(/\s+/g, "-"), plan: r.data.plan, last4: r.data.last4, checkedAt: new Date().toISOString() });
  const m = r.data.machines;
  out(`${green("✓")} Logged in. ${bold(cap(r.data.plan))} license ending ${r.data.last4}${r.data.seats ? `, ${r.data.seats} seat${r.data.seats === 1 ? "" : "s"}` : ""}.`);
  if (m?.limit) out(dim(`This machine is ${m.used} of ${m.limit} allowed on this license.`));
  out(dim(`Saved to ${CONFIG}. In CI, set KIPLUO_LICENSE_KEY instead.`));
}

async function cmdLogout() {
  const cfg = readConfig();
  if (cfg.key) await api("/api/license/deactivate", { method: "POST", body: { key: cfg.key } });
  delete cfg.key;
  delete cfg.plan;
  delete cfg.last4;
  writeConfig(cfg);
  out(`${green("✓")} Logged out, and this machine's slot on the license is free again.`);
}

async function cmdWhoami() {
  const key = licenseKey();
  if (!key) {
    out("Not logged in. Free components still install. For paid ones: npx kipluo login <key>");
    return;
  }
  const r = await api("/api/license/verify", { method: "POST", body: { key } });
  if (!r.data.valid) fail(r.data.message ?? r.data.error ?? "This key no longer works.");
  out(`${bold(cap(r.data.plan))} license ending ${r.data.last4}${process.env.KIPLUO_LICENSE_KEY ? dim(" (from KIPLUO_LICENSE_KEY)") : ""}`);
}

async function getIndex() {
  const r = await api("/api/registry");
  if (!r.ok) fail(r.data.error ?? `The registry answered ${r.status}.`);
  return r.data.items;
}

function printItems(items) {
  if (!items.length) {
    out("Nothing found.");
    return;
  }
  const w = Math.min(34, Math.max(...items.map((i) => i.name.length)));
  for (const i of items) out(`${i.name.padEnd(w)}  ${i.tier === "free" ? green("free") : yellow("paid")}  ${dim(i.type.padEnd(12))} ${i.title}`);
  out(dim(`\n${items.length} item${items.length === 1 ? "" : "s"}. Install with: npx kipluo add <name>`));
}

async function cmdList(args) {
  let items = await getIndex();
  const type = flag(args, "--type");
  if (type) items = items.filter((i) => i.type.toLowerCase() === type.toLowerCase());
  if (args.includes("--free")) items = items.filter((i) => i.tier === "free");
  if (args.includes("--paid")) items = items.filter((i) => i.tier === "paid");
  if (!args.includes("--icons") && !type) items = items.filter((i) => i.type !== "Icons");
  printItems(items);
  if (!args.includes("--icons") && !type) out(dim("Icons are hidden here. Add --icons, or try: npx kipluo search heart"));
}

async function cmdSearch(args) {
  const q = args.filter((a) => !a.startsWith("--")).join(" ").toLowerCase().trim();
  if (!q) fail("Usage: npx kipluo search <words>");
  const words = q.split(/\s+/);
  const items = (await getIndex()).filter((i) => words.every((w) => `${i.name} ${i.title} ${i.type} ${i.description}`.toLowerCase().includes(w)));
  printItems(items.slice(0, 60));
}

async function cmdInfo(args) {
  const name = args[0];
  if (!name) fail("Usage: npx kipluo info <name>");
  const meta = (await getIndex()).find((i) => i.name === name);
  if (!meta) fail(`No component called "${name}". Try: npx kipluo search ${name.split("-")[0]}`);
  out(`${bold(meta.title)}  ${meta.tier === "free" ? green("free") : yellow("paid")}  ${dim(meta.type)}`);
  out(meta.description);
  out(dim(`\nDocs:    ${BASE}/docs#${meta.name}\nInstall: npx kipluo add ${meta.name}`));
}

/** Flutter: free widgets come from the `kipluo` package on pub.dev; paid ones are written into lib/kipluo/. */
async function cmdAddFlutter(args) {
  const names = args.filter((a) => !a.startsWith("-"));
  if (!names.length) fail("Usage: npx kipluo add <name> --flutter");
  const overwrite = args.includes("--overwrite");
  const yes = args.includes("--yes") || args.includes("-y");
  const pubspecPath = findUp("pubspec.yaml");
  if (!pubspecPath) fail("No pubspec.yaml found. Run this inside your Flutter project.");
  const root = dirname(pubspecPath);
  const appName = readFileSync(pubspecPath, "utf8").match(/^name:\s*([\w]+)/m)?.[1] ?? "your_app";

  const items = [];
  for (const name of names) {
    const r = await api(`/api/registry/${encodeURIComponent(name)}?platform=flutter`, { auth: true });
    if (r.status === 401) fail(`${r.data.error}\nBuy a license at ${BASE}/pricing`);
    if (!r.ok) fail(r.data.error ?? `Couldn't fetch ${name} (${r.status}).`);
    items.push(r.data);
  }

  // The free engine (and every free widget) comes from pub.dev.
  const pubspec = readFileSync(pubspecPath, "utf8");
  if (!/^\s{2}kipluo\s*:/m.test(pubspec)) {
    out(dim("$ flutter pub add kipluo"));
    const r = spawnSync("flutter", ["pub", "add", "kipluo"], { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
    if (r.status !== 0) fail("Adding the kipluo package failed. Run it yourself: flutter pub add kipluo");
  }

  const written = [];
  const skipped = [];
  for (const item of items) {
    for (const f of item.files) {
      const target = join(root, f.path);
      if (existsSync(target)) {
        if (readFileSync(target, "utf8") === f.content) continue;
        if (!overwrite && !(yes || (await confirm(`${relative(root, target)} exists and differs. Overwrite?`)))) {
          skipped.push(target);
          continue;
        }
      }
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, f.content);
      written.push(target);
    }
  }
  for (const f of written) out(`${green("+")} ${relative(root, f)}`);
  for (const f of skipped) out(`${yellow("~")} kept your ${relative(root, f)} (use --overwrite to replace)`);
  out("");
  for (const item of items) {
    out(`${green("✓")} ${bold(item.title)}${item.tier === "free" ? dim(" (free, from the kipluo package)") : ""}`);
    const imports = ["import 'package:kipluo/kipluo.dart';", ...item.files.map((f) => `import 'package:${appName}/${f.path.replace(/^lib\//, "")}';`)];
    const usage = item.usage.replace(/^import 'package:kipluo\/kipluo\.dart';\n\n/, "");
    out([...imports, "", ...usage.split("\n")].map((l) => `  ${dim(l)}`).join("\n"));
  }
}

async function cmdInit() {
  const project = detectProject();
  install(project, ["@kipluo/core"]);
  ensureCss(project);
  out(`${green("✓")} Ready. Add a component: npx kipluo add worm-loader`);
}

async function cmdAdd(args) {
  if (args.includes("--flutter")) return cmdAddFlutter(args);
  const names = args.filter((a) => !a.startsWith("-"));
  if (!names.length) fail("Usage: npx kipluo add <name> [more names]\nFind names with: npx kipluo search <words>");
  const overwrite = args.includes("--overwrite");
  const yes = args.includes("--yes") || args.includes("-y");
  const project = detectProject();
  if (!project.usesTypeScript) out(`${yellow("!")} Kipluo components are TypeScript (.tsx). Your bundler can still compile them in a JavaScript project.`);

  const items = [];
  for (const name of names) {
    const r = await api(`/api/registry/${encodeURIComponent(name)}`, { auth: true });
    if (r.status === 401) fail(`${r.data.error}\nBuy a license at ${BASE}/pricing`);
    if (!r.ok) fail(r.data.error ?? `Couldn't fetch ${name} (${r.status}).`);
    items.push(r.data);
  }

  const npm = new Set();
  const ui = new Set();
  let needsUtils = false;
  const written = [];
  const skipped = [];
  for (const item of items) {
    item.dependencies.forEach((d) => npm.add(d));
    item.registryDependencies.forEach((d) => ui.add(d));
    needsUtils ||= item.needsUtils;
    for (const f of item.files) {
      const target = join(project.componentsDir, f.path.replace(/^components\//, ""));
      const content = f.content
        .replaceAll('"@/components/kipluo/', `"${project.componentsAlias}/kipluo/`)
        .replaceAll('"@/components/ui/', `"${project.uiAlias}/`)
        .replaceAll('"@/lib/utils"', `"${project.utilsAlias}"`);
      if (existsSync(target)) {
        const current = readFileSync(target, "utf8");
        if (current === content) continue;
        if (!overwrite && !(yes || (await confirm(`${relative(project.root, target)} exists and differs. Overwrite?`)))) {
          skipped.push(target);
          continue;
        }
      }
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
      written.push(target);
    }
  }

  if (needsUtils && !existsSync(project.utilsFile + ".ts") && !existsSync(project.utilsFile + ".js")) {
    mkdirSync(dirname(project.utilsFile), { recursive: true });
    writeFileSync(project.utilsFile + ".ts", UTILS);
    written.push(project.utilsFile + ".ts");
    npm.add("clsx");
    npm.add("tailwind-merge");
  }

  install(project, [...npm]);
  ensureCss(project);

  for (const f of written) out(`${green("+")} ${relative(project.root, f)}`);
  for (const f of skipped) out(`${yellow("~")} kept your ${relative(project.root, f)} (use --overwrite to replace)`);
  const missingUi = [...ui].filter((u) => !existsSync(join(project.uiDir, `${u}.tsx`)));
  if (missingUi.length) out(`${yellow("!")} ${items.length === 1 ? "This component uses" : "These use"} shadcn/ui parts you don't have yet:\n  ${cyan(`npx shadcn@latest add ${missingUi.join(" ")}`)}`);
  out("");
  for (const item of items) {
    out(`${green("✓")} ${bold(item.title)}`);
    out(
      item.usage
        .replaceAll('"@/components/kipluo/', `"${project.componentsAlias}/kipluo/`)
        .split("\n")
        .map((l) => `  ${dim(l)}`)
        .join("\n"),
    );
  }
}

// ---------- helpers ----------
function flag(args, name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

const HELP = `${bold("kipluo")} ${dim(VERSION)}: interactive components with physics and sound, installed as source.

  npx kipluo add <name...>     Install components into your project
  npx kipluo search <words>    Find components
  npx kipluo list              List components (--free, --paid, --type Loaders, --icons)
  npx kipluo info <name>       What a component is and how to install it
  npx kipluo init              Install @kipluo/core and add the Kipluo styles
  npx kipluo login <key>       Save your license key on this machine
  npx kipluo whoami            Show which license this machine uses
  npx kipluo logout            Forget the key on this machine

Flags for add: --flutter (install the Flutter version), --overwrite (replace changed files), --yes (no questions)
Free components need no key. Browse everything at ${BASE}/browse`;

const [cmd, ...rest] = process.argv.slice(2);
const commands = { add: cmdAdd, search: cmdSearch, list: cmdList, ls: cmdList, info: cmdInfo, init: cmdInit, login: cmdLogin, logout: cmdLogout, whoami: cmdWhoami };
if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") out(HELP);
else if (cmd === "--version" || cmd === "-v") out(VERSION);
else if (commands[cmd]) await commands[cmd](rest);
else fail(`Unknown command "${cmd}".\n\n${HELP}`);
