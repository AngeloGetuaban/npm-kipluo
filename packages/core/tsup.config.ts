import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm", "cjs"],
  dts: true,
  clean: true,
  target: "es2020",
  external: ["react"],
  // Hooks and Web Audio run in the browser: mark the bundle so Next.js App Router treats it as client code.
  banner: { js: '"use client";' },
});
