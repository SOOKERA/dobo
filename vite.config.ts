// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { resolve } from "node:path";

const host = process.env.TAURI_DEV_HOST;

// Tauri expects a fixed port and must not watch src-tauri.
export default defineConfig({
  plugins: [svelte()],
  clearScreen: false,
  server: {
    port: 1430,
    strictPort: true,
    host: host || "127.0.0.1",
    hmr: host ? { protocol: "ws", host, port: 1431 } : undefined,
    // (Nor the development build's notes and WebView2 data in ./data: src-tauri/src/paths.rs.)
    watch: { ignored: ["**/src-tauri/**", `${process.cwd().replace(/\\/g, "/")}/data/**`] },
  },
  // The page goes to build/ (tauri.conf.json frontendDist), never dist/: dist/<version>/ holds
  // the release files (scripts/release.ps1), which must not end up inside Dobo.exe.
  // Two pages: the board (and the quick dump bar), and a picture or a zone floating on top
  // (float.html, src/float/: a small page of its own, the board's store never loaded there).
  build: {
    outDir: "build",
    target: "es2022",
    cssMinify: true,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        float: resolve(import.meta.dirname, "float.html"),
      },
    },
  },
  // The tests over the store (testStore.ts) load the whole app's code at their first import: on a
  // busy machine (a build running beside them) that alone can pass vitest's 5 s, even 20 s, failing the
  // release's checks for nothing. (These only end a test that hangs. None says how quick something is:
  // src/lib/readsOf.ts.)
  // (Dobo's own tests only: never a script kept with the notes beside the code.)
  test: { include: ["src/**/*.test.ts", "scripts/*.test.mjs"], testTimeout: 120_000, hookTimeout: 120_000 },
});
