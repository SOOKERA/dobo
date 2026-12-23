// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Settings' search on its pages (lib/settingsSearch.ts), over fake elements shaped as the pages
// draw them: a page `[data-page][data-name]`, its parts `[data-part][data-key]` with an `h3`
// title, rows `.line`, notes, folds, key lists `.keymap`, a row's own bucket `[data-find]`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { groupsOf } from "./settingsFind";
import { clearFind, FIRST_PAGES, firstFound, groupsUnder, runFind } from "./settingsSearch";

// ---- Fake elements (only what the search uses) ----
class El {
  tagName: string;
  parentElement: El | null = null;
  children: El[] = [];
  dataset: Record<string, string> = {};
  own: string;
  private cls: Set<string>;
  constructor(tag: string, cls = "", data: Record<string, string> = {}, text = "", kids: El[] = []) {
    this.tagName = tag.toUpperCase();
    this.cls = new Set(cls.split(" ").filter(Boolean));
    this.dataset = { ...data };
    this.own = text;
    for (const k of kids) (k.parentElement = this), this.children.push(k);
  }
  get classList() {
    const c = this.cls;
    return { contains: (x: string) => c.has(x), add: (x: string) => void c.add(x), remove: (x: string) => void c.delete(x), toggle: (x: string, on?: boolean) => ((on ?? !c.has(x)) ? c.add(x) : c.delete(x), c.has(x)) };
  }
  get textContent(): string {
    return [this.own, ...this.children.map((k) => k.textContent)].filter(Boolean).join(" ");
  }
  nodeType = 1;
  get childNodes(): ({ nodeType: number; data: string } | El)[] {
    return [...(this.own ? [{ nodeType: 3, data: this.own }] : []), ...this.children];
  }
  private all(): El[] {
    return this.children.flatMap((k) => [k, ...k.all()]);
  }
  private is(sel: string): boolean {
    if (sel === "[data-page]") return "page" in this.dataset;
    if (sel === "[data-part]") return "part" in this.dataset;
    if (sel === "[data-find]") return "find" in this.dataset;
    if (sel === ".gone") return this.cls.has("gone");
    if (sel === "[data-part]:not(.gone)") return "part" in this.dataset && !this.cls.has("gone");
    throw new Error(`fake: ${sel}`);
  }
  querySelectorAll(sel: string) {
    return this.all().filter((e) => e.is(sel));
  }
  querySelector(sel: string) {
    if (sel === ":scope > h3") return this.children.find((k) => k.tagName === "H3") ?? null;
    return this.all().find((e) => e.is(sel)) ?? null;
  }
  closest(sel: string) {
    for (let e: El | null = this; e; e = e.parentElement) if (e.is(sel)) return e;
    return null;
  }
  contains(o: El) {
    for (let e: El | null = o; e; e = e.parentElement) if (e === this) return true;
    return false;
  }
  get gone() {
    return this.cls.has("gone");
  }
}
const h = (tag: string, cls = "", data: Record<string, string> = {}, text = "", kids: El[] = []) => new El(tag, cls, data, text, kids);
const line = (text: string, data: Record<string, string> = {}) => h("div", "line", data, text);
const note = (text: string) => h("p", "note", {}, text);
const part = (key: string, bucket: string, title: string, kids: El[]) => h("div", "part", { part: key, key: bucket }, "", [...(title ? [h("h3", "", {}, title)] : []), ...kids]);
const page = (key: string, name: string, parts: El[]) => h("section", "page", { page: key, name }, "", [h("div", "found", {}, name), h("h2", "visually-hidden", {}, name), ...parts]);
const keymap = (pairs: [string, string][]) => h("div", "keymap", {}, "", pairs.flatMap(([k, w]) => [h("span", k.startsWith("~") ? "gesture" : "keys", {}, k.replace("~", "")), h("span", "what", {}, w)]));
const asEl = (e: El) => e as unknown as HTMLElement;
// (Going in shows the rest of the pages a frame at a time: frames held here, run by hand.)
let frames: (() => void)[] = [];
beforeEach(() => {
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
  vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
});
afterEach(() => vi.unstubAllGlobals());
const tick = () => {
  const f = frames.shift();
  f?.();
  return !!f;
};

/** Settings as its pages show it in English (the rows that matter here). */
function settings() {
  const look = line("Appearance");
  const lang = line("Language / Langue Follow Windows English Français", { find: "language" });
  const clock = line("Clock 12-hour (AM/PM) 24-hour", { find: "clock" });
  const sticky = line("Bring in the notes from Windows Sticky Notes Import", { find: "start" });
  const data = line("Data folder C:\\Users\\you\\AppData\\Roaming\\com.sookera.ztodo Open folder", { find: "about" });
  const undo = ["Ctrl+Z", "undo"] as [string, string];
  const pages = {
    general: page("general", "General", [
      part("appearance", "look", "", [look, h("div", "tabs appear", {}, "Light Dark Follow Windows By hours"), note("Light or dark, like Windows. Dark mode darkens the app and the notes."), lang, clock]),
      part("size", "size", "", [line("Note size Also Ctrl+wheel Small Normal Large")]),
      part("start", "launch", "", [line("Start Dobo with Windows Reminders only ring while it runs")]),
    ]),
    window: page("window", "Window", [part("mode", "window", "", [h("div", "modes", {}, "Docked to the edge Floating window"), line("Width Narrow Medium Wide")]), part("screen", "screen", "Screen", [line("Show on Screen with the mouse")])]),
    days: page("days", "Days and reminders", [
      part("day", "my day", "My day", [h("div", "hours", {}, "Starts at Ends at"), note("Used for Later… this evening")]),
      part("reminders", "reminders", "Reminders", [line("Default rhythm for deadlines"), line("Dates written in a note Ask Automatic Off", { find: "dates" }), note("Automatic adds the reminder only when the date is certain")]),
    ]),
    keyboard: page("keyboard", "Keyboard", [part("shortcuts", "keyboard", "", [line("Open or hide Dobo, from anywhere Ctrl+Shift+Space Change"), line("All keys and gestures")])]),
    keys: page("keys", "All keys and gestures", [
      part("everywhere", "keyboard", "Everywhere", [keymap([undo, ["Ctrl+Y", "redo"], ["Esc", "close what is open"]])]),
      part("gestures", "help", "Gestures", [keymap([["~Double-click an empty spot", "a new note"]])]),
    ]),
    notes: page("notes", "Your notes", [
      part("backups", "backups", "Backups", [line("Back up every day A copy of your notes and pictures"), line("Folder Choose…"), h("div", "", {}, "", [h("h4", "", {}, "Your backups"), line("Today, 10:24 Restore…")])]),
      part("archive", "archive", "Archive and Trash", [line("Archived notes None yet."), line("Trash Empty.")]),
      part("computer", "about", "On this computer", [sticky, data]),
    ]),
    help: page("help", "Help", [part("help", "help", "", [line("Quick tour Ten short steps Take the tour"), line("Report a problem Report…")])]),
    updates: page("updates", "Updates and about", [part("updates", "updates", "Updates", [line("Dobo 1.5.3 · Installed Check for updates")]), part("about", "about", "About", [line("Dobo 1.5.3 Installed"), note("Your notes stay on this computer.")])]),
  };
  const root = h("div", "pages", {}, "", Object.values(pages));
  return { root, pages, look, lang, clock, sticky, data };
}
/** What shows after a search: page → its parts showing. */
function shows(root: El) {
  const out: Record<string, string[]> = {};
  for (const p of root.querySelectorAll("[data-page]")) if (!p.gone) out[p.dataset.page] = p.querySelectorAll("[data-part]").filter((x) => !x.gone).map((x) => x.dataset.part);
  return out;
}
const find = (q: string) => {
  const s = settings();
  const r = runFind(asEl(s.root), q);
  while (tick());
  return { ...s, any: r.any, shows: shows(s.root) };
};

describe("groupsOf: a part's groups", () => {
  it("leaves out the part's title; each row starts a group, its notes and folds go with it", () => {
    const t = h("h3", "", {}, "Reminders");
    const a = line("Default rhythm");
    const n = note("Starts 30 min before");
    const fold = h("div", "", {}, "Gentle");
    const b = line("Dates written in a note");
    const p = part("reminders", "reminders", "", [t, a, n, fold, b]);
    expect(groupsOf(asEl(p))).toEqual([[a, n, fold], [b]]);
  });
  it("starts a group at the window's modes, and at what comes before any row", () => {
    const hours = h("div", "hours", {}, "Starts at");
    const n = note("Used for Later…");
    const modes = h("div", "modes", {}, "Docked Floating");
    const w = line("Width");
    expect(groupsOf(asEl(part("day", "my day", "My day", [hours, n])))).toEqual([[hours, n]]);
    expect(groupsOf(asEl(part("mode", "window", "", [modes, w])))).toEqual([[modes], [w]]);
  });
  it("starts a group at a row that opens something, also in a fold of its own; its list goes with it", () => {
    // Your notes: "Make one now", then "Your backups" (a GoRow in its fold), then the list.
    const now = line("Make one now Back up now");
    const msg = note("Backed up (2 MB).");
    const go = h("button", "line go", {}, "Your backups · 14 The newest: today.");
    const fold = h("div", "b-fold", {}, "", [go]);
    const list = h("div", "b-list", {}, "Daily Restore…");
    const wrap = h("div", "", {}, "", [h("span", "", {}, "Gentle")]);
    expect(groupsOf(asEl(part("backups", "backups", "Backups", [now, msg, fold, list])))).toEqual([[now, msg], [fold, list]]);
    // (A fold of anything else stays with the row above.)
    expect(groupsOf(asEl(part("reminders", "reminders", "", [now, wrap])))).toEqual([[now, wrap]]);
  });
  it("makes each key with its words a group in a key list, gestures too", () => {
    const map = keymap([
      ["Ctrl+Z", "undo"],
      ["Ctrl+Y", "redo"],
      ["~Drag a note", "moves it"],
    ]);
    const g = groupsOf(asEl(part("everywhere", "keyboard", "Everywhere", [map])));
    expect(g.map((x) => x.map((e) => (e as unknown as El).own))).toEqual([
      ["Ctrl+Z", "undo"],
      ["Ctrl+Y", "redo"],
      ["Drag a note", "moves it"],
    ]);
  });
});

describe("groupsUnder: sections and buckets", () => {
  it("names each group by its page and part, its bucket the part's unless a row names its own", () => {
    const { root } = settings();
    const { flat } = groupsUnder(asEl(root));
    const of = (start: string) => flat.find((f) => f.text.startsWith(start))!;
    expect(of("Appearance").section).toBe("General");
    expect(of("Appearance").key).toBe("look");
    expect(of("Language").key).toBe("language");
    expect(of("Clock").key).toBe("clock");
    expect(of("Default rhythm").section).toBe("Days and reminders Reminders");
    expect(of("Default rhythm").key).toBe("reminders");
    expect(of("Dates written").key).toBe("dates");
    expect(of("Bring in the notes").key).toBe("start");
    expect(of("Data folder").key).toBe("about");
    expect(of("Data folder").section).toBe("Your notes On this computer");
    expect(of("Ctrl+Z").section).toBe("All keys and gestures Everywhere");
    expect(of("Ctrl+Z").key).toBe("keyboard");
    expect(of("Double-click").key).toBe("help");
  });
  it("reads each choice of a row apart, so a word is found at its beginning", () => {
    const row = h("div", "line", {}, "", [h("span", "", {}, "Dates"), h("div", "seg", {}, "", [h("button", "", {}, "Ask"), h("button", "", {}, "Automatic")])]);
    const { flat } = groupsUnder(asEl(h("div", "", {}, "", [page("days", "Days", [part("x", "reminders", "", [row])])])));
    expect(flat[0].text.trim().split(/\s+/)).toEqual(["Dates", "Ask", "Automatic"]);
  });
  it("takes a bucket from a wrapper inside the part, never from outside it", () => {
    const row = line("Something");
    const p = part("x", "help", "", [h("div", "", { find: "backups" }, "", [row])]);
    const outside = h("section", "", { page: "help", name: "Help", find: "about" }, "", [p]);
    // (The wrapper is the group's first element: its own data-find.)
    expect(groupsUnder(asEl(h("div", "", {}, "", [outside]))).flat[0].key).toBe("backups");
    const bare = part("y", "help", "", [line("Other")]);
    expect(groupsUnder(asEl(h("div", "", {}, "", [h("section", "", { page: "help", name: "Help", find: "about" }, "", [bare])]))).flat[0].key).toBe("help");
  });
});

describe("runFind: results grouped by page", () => {
  it("dark: General's look alone, not its language or clock (A-search)", () => {
    const r = find("dark");
    expect(r.shows).toEqual({ general: ["appearance"] });
    expect(r.look.gone).toBe(false);
    expect(r.lang.gone).toBe(true);
    expect(r.clock.gone).toBe(true);
    expect(firstFound(asEl(r.pages.general))).toBe("appearance");
  });
  it("sombre, in French typed into English, finds the same", () => {
    expect(find("sombre").shows).toEqual({ general: ["appearance"] });
  });
  it("Ctrl: only the keys with Ctrl, each page under its own name", () => {
    const r = find("Ctrl");
    expect(r.shows).toEqual({ general: ["size"], keyboard: ["shortcuts"], keys: ["everywhere"] });
    const [z, , y, , esc] = r.pages.keys.querySelectorAll("[data-part]")[0].children[1].children;
    expect([z.gone, y.gone, esc.gone]).toEqual([false, false, true]);
  });
  it("undo shows the Ctrl+Z row, not the whole list", () => {
    const r = find("undo");
    const kids = r.pages.keys.querySelectorAll("[data-part]")[0].children[1].children;
    expect(kids.filter((k) => !k.gone).map((k) => k.own)).toEqual(["Ctrl+Z", "undo"]);
  });
  it("a page's name shows the whole page, in either language's words", () => {
    expect(find("days and reminders").shows).toEqual({ days: ["day", "reminders"] });
    expect(find("journées").shows.days).toEqual(["day", "reminders"]);
    expect(find("all keys").shows.keys).toEqual(["everywhere", "gestures"]);
    expect(find("toutes les touches").shows.keys).toEqual(["everywhere", "gestures"]);
    expect(find("vos notes").shows.notes).toEqual(["backups", "archive"]);
    expect(find("your notes").shows.notes).toEqual(["backups", "archive", "computer"]);
  });
  it("says when nothing matches, and shows everything again when the search is emptied", () => {
    const s = settings();
    expect(runFind(asEl(s.root), "zzzz").any).toBe(false);
    expect(Object.keys(shows(s.root))).toEqual([]);
    expect(runFind(asEl(s.root), "").any).toBe(true);
    expect(s.root.querySelectorAll(".gone")).toEqual([]);
    runFind(asEl(s.root), "dark");
    clearFind(asEl(s.root));
    expect(s.root.querySelectorAll(".gone")).toEqual([]);
  });
});

describe("moved rows are still found by their old words", () => {
  it("sticky: the Sticky Notes row, now on Your notes", () => {
    const r = find("sticky");
    expect(r.shows.notes).toEqual(["computer"]);
    expect(r.sticky.gone).toBe(false);
    expect(r.data.gone).toBe(true);
    // (Start with Windows, the old section's other row, has words of its own now.)
    expect(r.shows.general).toBeUndefined();
  });
  it("data folder and where are my notes: the Data folder row", () => {
    for (const q of ["data folder", "where are my notes", "dossier des données", "où sont mes notes"]) {
      const r = find(q);
      expect(r.shows.notes, q).toEqual(["computer"]);
      expect(r.data.gone, q).toBe(false);
      expect(r.sticky.gone, q).toBe(true);
    }
  });
  it("raccourci and shortcut: Keyboard and All keys and gestures", () => {
    for (const q of ["raccourci", "shortcut", "clavier"]) {
      const r = find(q);
      expect(r.shows.keyboard, q).toEqual(["shortcuts"]);
      expect(r.shows.keys, q).toContain("everywhere");
    }
  });
  it("backup, archive, trash, corbeille: Your notes", () => {
    for (const q of ["backup", "sauvegarde", "restore"]) expect(find(q).shows.notes, q).toEqual(["backups"]);
    for (const q of ["archive", "trash", "corbeille", "archivées"]) expect(find(q).shows, q).toEqual({ notes: ["archive"] });
  });
  it("the clock and the language, each alone", () => {
    for (const q of ["clock", "horloge", "24h", "time format"]) {
      const r = find(q);
      expect([r.look.gone, r.lang.gone, r.clock.gone], q).toEqual([true, true, false]);
    }
    for (const q of ["french", "langue", "anglais"]) {
      const r = find(q);
      expect([r.look.gone, r.lang.gone, r.clock.gone], q).toEqual([true, false, true]);
    }
  });
  it("Start with Windows by its own words", () => {
    for (const q of ["startup", "démarrage", "autostart"]) expect(find(q).shows.general, q).toEqual(["start"]);
  });
  it("the Settings tour, under Help", () => {
    for (const q of ["settings tour", "visite des paramètres"]) expect(find(q).shows.help, q).toEqual(["help"]);
  });
});

describe("going in: a page a frame", () => {
  it("shows the first pages that matched at once, then the rest one a frame", () => {
    const s = settings();
    runFind(asEl(s.root), "a");
    const matched = ["general", "window", "days", "keyboard", "keys", "notes", "help", "updates"];
    expect(Object.keys(shows(s.root))).toEqual(matched.slice(0, FIRST_PAGES));
    for (let n = FIRST_PAGES + 1; n <= matched.length; n++) {
      expect(tick()).toBe(true);
      expect(Object.keys(shows(s.root))).toEqual(matched.slice(0, n));
    }
    expect(tick()).toBe(false);
  });
  it("only going in: narrowing shows what matches at once, and a new word stops the rest", () => {
    const s = settings();
    runFind(asEl(s.root), "a");
    runFind(asEl(s.root), "ac");
    expect(frames).toEqual([]);
    const all = Object.keys(shows(s.root));
    runFind(asEl(s.root), "");
    runFind(asEl(s.root), "ac");
    while (tick());
    expect(Object.keys(shows(s.root))).toEqual(all);
  });
});
