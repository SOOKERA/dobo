// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The page of a float on top (float.html, W8): its own small page, never the board's (none of
// the board's store is loaded), in Dobo's words and look: the language and the dark mode as the
// board's settings say, followed live, as the quick dump bar does.
import { mount } from "svelte";
import "../app.css";
import Float from "./Float.svelte";
import { backendPromise, inTauri, type Backend } from "../lib/backend";
import { followLanguage } from "../lib/i18n.svelte";
import { darkBySwitch, readDarkMode } from "../lib/looks";
import { startTips } from "../lib/tip";
import { fieldsMenuOnly } from "../lib/contextmenu";

/** Light or dark, as the board's dark-mode switch says (no board look of its own). */
function setMode(dark: boolean) {
  const root = document.documentElement;
  root.dataset.mode = dark ? "dark" : "light";
  root.style.colorScheme = dark ? "dark" : "light";
}
function followMode(b: Backend) {
  const q = window.matchMedia("(prefers-color-scheme: dark)");
  let said: boolean | null = null;
  const show = () => setMode(said ?? q.matches);
  const ask = () =>
    b.darkModeNow().then((d) => {
      said = d.dark ?? darkBySwitch(readDarkMode(d), new Date());
      show();
    });
  q.addEventListener("change", show);
  b.onEvent("dark-mode", () => void ask().catch(() => {}));
  void ask().catch(() => {});
}

if (!inTauri) document.documentElement.classList.add("preview");
document.documentElement.classList.add("float-page");
if (inTauri && import.meta.env.PROD) fieldsMenuOnly();
setMode(window.matchMedia("(prefers-color-scheme: dark)").matches);

const target = document.getElementById("app")!;
export default backendPromise.then((b) => {
  followLanguage(b);
  followMode(b);
  startTips();
  return mount(Float, { target, props: { api: b } });
});
