// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// For tests only: a `.svelte.ts` module with no imports of its own, compiled for the browser (the
// tests run in Node, where Svelte compiles for the server: no effects, nothing to watch), so a
// test can count who wakes when its state is written. With Svelte's browser runtime it runs on.
import ts from "typescript";
import { compileModule } from "svelte/compiler";

/** Svelte's browser runtime: effect_root, user_effect, flush, untrack… */
export type ClientRuntime = {
  effect_root: (fn: () => void) => () => void;
  user_effect: (fn: () => void | (() => void)) => void;
  derived: <T>(fn: () => T) => unknown;
  get: <T>(signal: unknown) => T;
  flush: () => void;
  untrack: <T>(fn: () => T) => T;
};

/** The runtime itself (one for the module and the test). */
const CLIENT = new URL("../../node_modules/svelte/src/internal/client/index.js", import.meta.url).href;

/** The module (its source, e.g. from `import.meta.glob` with `?raw`) as the browser runs it, and
 * the runtime it uses. */
export async function clientModule<M>(source: string, name: string): Promise<{ mod: M; $: ClientRuntime }> {
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, useDefineForClassFields: true } }).outputText;
  const code = compileModule(js, { generate: "client", filename: name.replace(/\.ts$/, ".js") }).js.code.replace(/(["'])svelte\/internal\/client\1/g, JSON.stringify(CLIENT));
  // (The runtime given by the module itself: the very one its state lives in.)
  const all = await import(/* @vite-ignore */ "data:text/javascript;charset=utf-8," + encodeURIComponent(`${code}\nexport * as __runtime from ${JSON.stringify(CLIENT)};\n`));
  return { mod: all as M, $: all.__runtime as ClientRuntime };
}
