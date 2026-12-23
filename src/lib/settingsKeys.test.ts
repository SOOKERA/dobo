// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Settings' key lists (lib/settingsKeys.ts): All keys and gestures in its order, no
// row twice, the shortcuts and the wheel as set, every word in French.
import { afterEach, describe, expect, it } from "vitest";
import { BOARD_KEYS, CALENDAR_KEYS, EVERYWHERE_KEYS, GESTURES, KEY_GROUPS, keyRows, kx, liveRows, SHORTCUT_WORDS, SHORTCUTS, TIDY_KEYS, wheelGesture } from "./settingsKeys";
import { i18n, isKey, tIn, type Key } from "./i18n.svelte";

const SHORTCUTS_SET = { toggle: "Ctrl+Shift+Space", dump: "Ctrl+Shift+D", search: "Ctrl+F" };
afterEach(() => (i18n.choice = "system"));

describe("All keys and gestures", () => {
  it("its groups, in their order", () => {
    expect(KEY_GROUPS.map((g) => g.key)).toEqual(["everywhere", "board", "tidy", "calendar", "wall", "tree", "writing", "gestures"]);
    expect(KEY_GROUPS.map((g) => g.title)).toEqual(["Everywhere", "On the board", "Tidy the Inbox", "In the Calendar", "On the wall", "In the boards’ tree", "In a page’s writing", "Gestures"]);
    // Keys for the seven, what you do for Gestures; the live rows where they follow the settings.
    for (const g of KEY_GROUPS) expect(!!g.rows !== !!g.gestures, g.key).toBe(true);
    expect(KEY_GROUPS.filter((g) => g.live).map((g) => [g.key, g.live])).toEqual([["everywhere", "shortcuts"], ["gestures", "wheel"]]);
  });

  it("no row twice: within a group, nor across groups (but the three a line's keys share on the board and in the Calendar)", () => {
    const rowsOf = (g: (typeof KEY_GROUPS)[number]) => [...(g.rows ?? []), ...(g.gestures ?? [])].map(([a, b]) => `${a} = ${b}`);
    for (const g of KEY_GROUPS) {
      const rows = rowsOf(g);
      expect(new Set(rows).size, g.key).toBe(rows.length);
      // (Nor one key twice in a group: each says once what it does there.)
      const keys = (g.rows ?? []).map(([k]) => k);
      expect(new Set(keys).size, g.key).toBe(keys.length);
    }
    const seen = new Map<string, string>();
    const shared: string[] = [];
    for (const g of KEY_GROUPS)
      for (const r of rowsOf(g)) {
        if (seen.has(r)) shared.push(`${seen.get(r)}+${g.key}: ${r}`);
        else seen.set(r, g.key);
      }
    // (In both: they act on a line on the board and in the Calendar alike.)
    expect(shared).toEqual(["board+calendar: Up / Down = move between lines", "board+calendar: Space = tick the task", "board+calendar: Delete = delete the line"]);
    // Help's "Keys to know" merged into On the board, not added beside it.
    expect(BOARD_KEYS.slice(0, 3).map(([k]) => k)).toEqual(["Enter · Shift+Enter", "Ctrl+Enter", "!"]);
    // What lets clicks through is turned off from anywhere; Tidy's keys have their own group.
    expect(EVERYWHERE_KEYS[0][0]).toBe("Ctrl+Alt+T");
    expect(TIDY_KEYS.map(([k]) => k)).toEqual(["T · I", "1–9", "Up / Down", "Enter", "L", "D"]);
    // The three you can change come once, live, never also as fixed rows.
    for (const k of Object.values(SHORTCUTS_SET)) expect(EVERYWHERE_KEYS.map(([x]) => x)).not.toContain(k);
    expect(CALENDAR_KEYS.length).toBe(13);
  });

  it("the three shortcuts first under Everywhere, as set", () => {
    const g = KEY_GROUPS[0];
    expect(liveRows(g, { shortcuts: { ...SHORTCUTS_SET, toggle: "Ctrl+Alt+Z" }, wheel: "pan" })).toEqual([
      { keys: "Ctrl+Alt+Z", what: "open or hide Dobo, from anywhere" },
      { keys: "Ctrl+Shift+D", what: "quick dump into the Inbox, from anywhere" },
      { keys: "Ctrl+F", what: "search, inside the panel (also /)" },
    ]);
    i18n.choice = "fr";
    expect(liveRows(g, { shortcuts: SHORTCUTS_SET, wheel: "pan" }).map((r) => r.keys)).toEqual(["Ctrl+Maj+Espace", "Ctrl+Maj+D", "Ctrl+F"]);
    expect(liveRows(g, { shortcuts: SHORTCUTS_SET, wheel: "pan" })[2].what).toBe("rechercher, dans le panneau (aussi /)");
  });

  it("the wheel's gesture last under Gestures, as set", () => {
    const g = KEY_GROUPS[KEY_GROUPS.length - 1];
    expect(liveRows(g, { shortcuts: SHORTCUTS_SET, wheel: "pan" })).toEqual([{ gesture: "The wheel on a wall", what: "moves the view; Ctrl + wheel zooms" }]);
    expect(liveRows(g, { shortcuts: SHORTCUTS_SET, wheel: "zoom" })).toEqual([{ gesture: "The wheel on a wall", what: "zooms; dragging with the right button moves the view" }]);
    expect(GESTURES.at(-1)?.[0]).toBe("Drop or paste pictures on a wall");
    // No group but these two has live rows.
    for (const x of KEY_GROUPS.slice(1, -1)) expect(liveRows(x, { shortcuts: SHORTCUTS_SET, wheel: "pan" }), x.key).toEqual([]);
  });

  it("every word in French: titles, what each key does, each gesture, the live rows", () => {
    const words: string[] = [];
    for (const g of KEY_GROUPS) {
      words.push(g.title);
      for (const [, w] of g.rows ?? []) words.push(w);
      for (const [a, b] of g.gestures ?? []) words.push(a, b);
    }
    words.push(...Object.values(SHORTCUT_WORDS), ...SHORTCUTS.map(([, w]) => w), ...wheelGesture("pan"), ...wheelGesture("zoom"));
    words.push("All keys and gestures", "{app}’s keys, and what the mouse does.", "On the board, in the Calendar, on the wall, in the boards’ tree, and with the mouse.", "Add a task · an idea · a deadline", "Enter · Shift+Enter · end with !");
    for (const w of words) {
      expect(isKey(w), w).toBe(true);
      expect(tIn("fr", w as Key), w).not.toBe("");
    }
    // (A few are the same in both languages: none of these.)
    for (const w of ["Everywhere", "Gestures", "On the board"] as Key[]) expect(tIn("fr", w)).not.toBe(w);
  });

  it("the keys as Windows names them in French, our words for a few", () => {
    i18n.choice = "fr";
    expect(kx("Esc")).toBe("Échap");
    expect(kx("Delete")).toBe("Suppr");
    expect(kx("Ctrl+Shift+S")).toBe("Ctrl+Maj+S");
    expect(kx("Up / Down")).not.toBe("Up / Down");
    // (A page's writing: Ctrl+click as Windows says it; the starts typed pass through as typed.)
    expect(kx("Ctrl+click")).toBe("Ctrl+clic");
    expect(kx("Ctrl+Enter")).toBe("Ctrl+Entrée");
    for (const k of ["#", "-", "1.", "[]", ">", ">>", "/"]) expect(kx(k)).toBe(k);
    expect(keyRows().map(([k]) => k)).toEqual(["toggle", "dump", "search"]);
    expect(keyRows()[0][1]).toBe(tIn("fr", "Open or hide {app}, from anywhere", { app: "Dobo" }));
  });
});

describe("All keys' page and Keyboard's", () => {
  const raw = import.meta.glob<string>("/src/components/settings/*.svelte", { query: "?raw", import: "default", eager: true });
  const src = (p: string) => (raw[`/src/components/settings/${p}`] ?? "").replace(/\r\n/g, "\n");
  it("All keys draws each group as a part, its key column shared (one grid per group)", () => {
    const s = src("KeysPage.svelte");
    expect(s).toMatch(/\{#each KEY_GROUPS as g \(g\.key\)\}/);
    expect(s).toMatch(/<Part key=\{g\.key\} title=\{t\(g\.title\)\}/);
    expect(s.match(/<div class="keymap"/g)?.length).toBe(1);
  });
  it("Keyboard: the three shortcuts, Add a task…, then All keys", () => {
    const s = src("KeyboardPage.svelte");
    const a = s.indexOf("{#each rows as [which, label] (which)}");
    const b = s.indexOf('t("Add a task · an idea · a deadline")');
    const c = s.indexOf('<GoRow label={t("All keys and gestures")}');
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    expect(s).toContain('s.go("keys", { from: "keyboard" })');
  });
});
