// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A look per board: which look shows (the open board's own, else the main look), the Style
// panel's "Every board" | "This board", Undo and Redo, "Use the main look", and a board deleted
// and brought back by Undo with its look. The store over the preview's sample tree
// (?boards=sample: Workshops has a look of its own, cork by day and felt at night).
import { beforeAll, describe, expect, it } from "vitest";
import { boardNameOf, lookFor, lookKeyOf, ownLookKeys, readBoards, withBoardLook } from "./boardLooks";
import { DEFAULT_BOARD, type BoardLook } from "./looks";
import { testStore } from "./testStore";
import type { Place } from "./types";

const cork: BoardLook = { light: { bg: "cork", colour: "Natural", held: "auto" }, dark: null, lightFrom: null, darkFrom: null, theme: null };

describe("the setting, read and written with care", () => {
  it("reads each board's look, leaving out what isn't one", () => {
    const got = readBoards({ "main:work": cork, "12": { light: 3 }, "13": "x", [`${"9".repeat(60)}`]: cork });
    expect(Object.keys(got)).toEqual(["main:work"]);
    expect(got["main:work"].light).toMatchObject({ bg: "cork", colour: "Natural" });
    for (const bad of [null, [], "x", 3]) expect(readBoards(bad)).toEqual({});
  });

  it("knows which board's look shows", () => {
    const board = { id: 7, kind: "board", space: "work" } as const;
    const folder = { id: 8, kind: "folder", space: "personal" } as const;
    expect(lookKeyOf("work", null)).toBe("main:work");
    expect(lookKeyOf("personal", null)).toBe("main:personal");
    expect(lookKeyOf("all", null)).toBeNull();
    expect(lookKeyOf("work", board)).toBe("7");
    expect(lookKeyOf("all", board)).toBe("7");
    // A folder's view: its space's main board's look.
    expect(lookKeyOf("all", folder)).toBe("main:personal");
    expect(lookFor("7", { "7": cork }, DEFAULT_BOARD)).toBe(cork);
    expect(lookFor("8", { "7": cork }, DEFAULT_BOARD)).toBe(DEFAULT_BOARD);
    expect(lookFor(null, { "7": cork }, DEFAULT_BOARD)).toBe(DEFAULT_BOARD);
    // (Not a key of every object.)
    expect(lookFor("constructor", {}, DEFAULT_BOARD)).toBe(DEFAULT_BOARD);
  });

  it("changes one board's look and keeps everything else, even what it can't read", () => {
    const raw = { "main:work": cork, "later:kind": { newer: true }, "12": "damaged" };
    const set = withBoardLook(raw, "7", cork);
    expect(set).toEqual({ ...raw, "7": cork });
    expect(raw).not.toHaveProperty("7");
    expect(withBoardLook(set, "main:work", null)).toEqual({ "later:kind": { newer: true }, "12": "damaged", "7": cork });
    expect(withBoardLook(null, "7", cork)).toEqual({ "7": cork });
    expect(withBoardLook([1], "7", null)).toEqual({});
  });

  it("names a board from its key, and lists those with their own look", () => {
    const places = [
      { id: 7, kind: "board", space: "work", name: "Website" },
      { id: 8, kind: "folder", space: "work", name: "Clients" },
      { id: 9, kind: "board", space: "personal", name: "Garden" },
    ] as Place[];
    expect(boardNameOf("main:work", places)).toBe("Work");
    expect(boardNameOf("7", places)).toBe("Website");
    expect(boardNameOf("8", places)).toBeNull();
    expect(ownLookKeys({ "7": cork, "9": cork, "main:work": cork, "8": cork }, places, ["work"])).toEqual(["main:work", "7"]);
  });
});

let s: Awaited<ReturnType<typeof testStore>>;
let look: typeof import("./look.svelte").look;
beforeAll(async () => {
  s = await testStore("?boards=sample");
  look = (await import("./look.svelte")).look;
  look.hearDeletes();
  await s.store.setView("work");
  await s.store.setSetting("dark_mode", { mode: "light", from: "19:00", until: "07:00" });
});
const place = (name: string): Place => s.store.places.find((p) => p.name === name)!;

describe("the look that shows", () => {
  it("is the open board's own, else the main look", async () => {
    const { store } = s;
    const main = look.main.light;
    store.goPlace(null);
    expect(look.showKey).toBe("main:work");
    expect(look.showActive).toEqual(main);
    store.goPlace(place("Workshops").id);
    expect(look.showActive).toMatchObject({ bg: "cork", colour: "Natural" });
    // Its own Dark style at night.
    await store.setSetting("dark_mode", { mode: "dark", from: "19:00", until: "07:00" });
    expect(look.showActive).toMatchObject({ bg: "felt", colour: "Forest" });
    await store.setSetting("dark_mode", { mode: "light", from: "19:00", until: "07:00" });
    // A board without one, a folder: the main look.
    store.goPlace(place("Website").id);
    expect(look.showActive).toEqual(main);
    store.goPlace(place("Clients").id);
    expect(look.showKey).toBe("main:work");
    expect(look.showActive).toEqual(main);
    // All with nothing open: the main look, and the panel changes it (no "This board").
    await store.setView("all");
    store.goPlace(null);
    expect(look.showKey).toBeNull();
    expect(look.scope).toBe("every");
    await store.setView("work");
  });

  it("the Calendar open shows on the main look, whatever board waits under it; the panel changes the main look", () => {
    const { store } = s;
    store.goPlace(place("Workshops").id);
    expect(look.showKey).not.toBeNull();
    store.openCalendar();
    expect(look.showKey).toBeNull();
    expect(look.showActive).toEqual(look.main.light);
    expect(look.scope).toBe("every");
    store.closeCalendar();
    expect(look.showActive).toMatchObject({ bg: "cork", colour: "Natural" });
    store.goPlace(null);
  });
});

describe("Every board | This board", () => {
  it("on a board with its own look, the panel starts on it; Every board changes the main look only", async () => {
    const { store } = s;
    store.goPlace(place("Workshops").id);
    look.open("main");
    expect(look.scope).toBe("this");
    expect(look.board.light).toMatchObject({ bg: "cork" });
    look.setScope("every");
    expect(look.board).toEqual(look.main);
    const before = structuredClone(store.settings.look_boards);
    await look.pickStyle({ kind: "ours", id: "blueprint" });
    expect(look.main.light).toMatchObject({ bg: "blueprint" });
    // Workshops keeps its own look.
    expect(look.showActive).toMatchObject({ bg: "cork" });
    expect(store.settings.look_boards).toEqual(before);
    await store.undo();
    expect(look.main.light).toMatchObject({ bg: "paper" });
    look.panelOpen = false;
  });

  it("This board on a board without one: the first change gives it its own look, from the main look; Undo and Redo", async () => {
    const { store } = s;
    const website = String(place("Website").id);
    store.goPlace(place("Website").id);
    look.open("main");
    expect(look.scope).toBe("every");
    look.setScope("this");
    // Nothing made yet: it starts from the main look.
    expect(look.hasOwn(website)).toBe(false);
    expect(look.board).toEqual(look.main);
    const main = structuredClone(store.settings.look_board ?? null);
    await look.pickStyle({ kind: "ours", id: "terrazzo" });
    expect(look.hasOwn(website)).toBe(true);
    expect(look.boardLooks[website].light).toMatchObject({ bg: "terrazzo" });
    // Its Dark style is the main look's, as it started.
    expect(look.boardLooks[website].dark).toEqual(look.main.dark);
    expect(look.showActive).toMatchObject({ bg: "terrazzo" });
    expect(store.settings.look_board ?? null).toEqual(main);
    // Another board without one still shows the main look.
    store.goPlace(place("Invoices").id);
    expect(look.showActive).toEqual(look.main.light);
    store.goPlace(place("Website").id);
    await store.undo();
    expect(look.hasOwn(website)).toBe(false);
    expect(look.showActive).toEqual(look.main.light);
    await store.redo();
    expect(look.showActive).toMatchObject({ bg: "terrazzo" });
    look.panelOpen = false;
  });

  it("Use the main look takes the board's own look away; Undo brings it back", async () => {
    const { store } = s;
    const id = place("Website").id;
    store.goPlace(id);
    look.open("main");
    expect(look.scope).toBe("this");
    await look.useMainLook();
    expect(look.hasOwn(String(id))).toBe(false);
    expect(look.scope).toBe("every");
    expect(look.showActive).toEqual(look.main.light);
    // (Workshops' own look is untouched.)
    expect(look.hasOwn(String(place("Workshops").id))).toBe(true);
    await store.undo();
    expect(look.showActive).toMatchObject({ bg: "terrazzo" });
    expect(look.scope).toBe("this");
    look.panelOpen = false;
  });

  it("Customise this board… opens the board and the panel on This board", async () => {
    const { store } = s;
    store.goPlace(null);
    const key = String(place("Invoices").id);
    await look.customise(key, () => store.goPlace(place("Invoices").id));
    expect(store.openPlace?.name).toBe("Invoices");
    expect(look.panelOpen).toBe(true);
    expect(look.page).toBe("main");
    expect(look.scope).toBe("this");
    look.panelOpen = false;
    // A main board, from All: its space shows.
    await store.setView("all");
    await look.customise("main:work", () => store.openMainOf("work"));
    expect(store.view).toBe("work");
    expect(look.showKey).toBe("main:work");
    expect(look.scope).toBe("this");
    look.panelOpen = false;
  });

  it("a theme deleted lets go of every look that came from it, each board's too", async () => {
    const { store } = s;
    store.goPlace(place("Website").id);
    look.open("main");
    const th = await look.duplicateTheme({ light: { bg: "kraft", colour: "Brown kraft", held: "auto" }, dark: null }, "Mine");
    await look.useTheme(th, { kind: "yours", id: th.id }, th.name);
    const key = String(place("Website").id);
    expect(look.boardLooks[key].theme).toEqual({ kind: "yours", id: th.id });
    await look.deleteTheme(th.id);
    expect(look.boardLooks[key].theme).toBeNull();
    expect(look.boardLooks[key].light).toMatchObject({ bg: "kraft" });
    await store.undo();
    await store.undo();
    await store.undo();
    look.panelOpen = false;
  });
});

describe("a board deleted", () => {
  it("takes its look; Undo brings both back", async () => {
    const { store } = s;
    const p = place("Workshops");
    const key = String(p.id);
    store.goPlace(p.id);
    expect(look.showActive).toMatchObject({ bg: "cork" });
    await store.deletePlace(p);
    expect(store.places.some((x) => x.id === p.id)).toBe(false);
    expect(look.showKey).toBe("main:work");
    expect(look.showActive).toEqual(look.main.light);
    // (Kept until the next start, look.rs `prune_board_looks`: Undo needs it.)
    expect(look.hasOwn(key)).toBe(true);
    await store.undo();
    expect(store.places.some((x) => x.id === p.id)).toBe(true);
    store.goPlace(p.id);
    expect(look.showActive).toMatchObject({ bg: "cork" });
  });
});

describe("the audit's fixes", () => {
  it("a look rewritten keeps what a newer Dobo added in it; odd keys are never a board's", () => {
    const raw = { "7": { ...cork, later: { kept: true } } };
    const out = withBoardLook(raw, "7", { ...cork, light: { bg: "felt", colour: "Forest", held: "auto" } }) as Record<string, Record<string, unknown>>;
    expect(out["7"].later).toEqual({ kept: true });
    expect(out["7"].light).toMatchObject({ bg: "felt" });
    const odd = readBoards(JSON.parse('{"__proto__": {"light": {"bg": "cork", "colour": "Natural", "held": "auto"}}, "constructor": 1, "7": {"light": {"bg": "cork", "colour": "Natural", "held": "auto"}}}'));
    expect(Object.keys(odd)).toEqual(["7"]);
    expect(Object.getPrototypeOf(odd)).toBeNull();
  });

  it("Undo of a board's look from another place opens that board first, and names it", async () => {
    const { store } = s;
    const invoices = place("Invoices");
    store.goPlace(invoices.id);
    look.open("main");
    look.setScope("this");
    await look.pickStyle({ kind: "ours", id: "blueprint" });
    look.panelOpen = false;
    // (Moved away: the step still names Invoices.)
    store.goPlace(place("Beta Studio").id);
    expect(look.showKey).toBe(String(place("Beta Studio").id));
    const label = await store.history.undo();
    expect(typeof label === "function" ? label() : label).toBe("Style: Blueprint (on Invoices)");
    expect(store.openPlace?.id).toBe(invoices.id);
    expect(look.hasOwn(String(invoices.id))).toBe(false);
    store.goPlace(null);
    await store.history.redo();
    expect(store.openPlace?.id).toBe(invoices.id);
    expect(look.showActive).toMatchObject({ bg: "blueprint" });
  });

  it("Use the main look keeps the board's pictures, Light and Dark, never your last picture; Undo takes them back", async () => {
    const { store } = s;
    const [light, dark, shared] = ["C:/d/backgrounds/77.jpg", "C:/d/backgrounds/78.jpg", "C:/d/backgrounds/79.jpg"];
    const invoices = place("Invoices");
    const key = String(invoices.id);
    const pic = (p: string) => ({ bg: "picture", colour: "", held: "auto", picture: p });
    await store.setSetting("look_last_picture", { picture: "C:/d/backgrounds/1.jpg" });
    await store.setSetting("look_kept_pictures", [{ picture: "C:/d/backgrounds/2.jpg" }]);
    await store.setSetting("look_board", { light: pic(shared), dark: null });
    await store.setSetting("look_boards", withBoardLook(store.settings.look_boards, key, { light: pic(light), dark: pic(dark), lightFrom: null, darkFrom: null, theme: null } as BoardLook));
    store.goPlace(invoices.id);
    await look.useMainLook(key);
    expect(store.settings.look_last_picture).toEqual({ picture: "C:/d/backgrounds/1.jpg" });
    expect(store.settings.look_kept_pictures).toEqual([{ picture: light }, { picture: dark }, { picture: "C:/d/backgrounds/2.jpg" }]);
    await store.undo();
    expect(look.hasOwn(key)).toBe(true);
    expect(store.settings.look_kept_pictures).toEqual([{ picture: "C:/d/backgrounds/2.jpg" }]);
    // One the main look names already isn't kept again; nor one kept already.
    await store.setSetting("look_boards", withBoardLook(store.settings.look_boards, key, { light: pic(shared), dark: pic("C:/d/backgrounds/2.jpg"), lightFrom: null, darkFrom: null, theme: null } as BoardLook));
    await look.useMainLook(key);
    expect(store.settings.look_kept_pictures).toEqual([{ picture: "C:/d/backgrounds/2.jpg" }]);
    store.goPlace(null);
  });

  it("a board deleted keeps its look's pictures once it is gone; Undo lets go of them again", async () => {
    const { store } = s;
    const p = place("Website");
    const key = String(p.id);
    const pic = (x: string) => ({ bg: "picture", colour: "", held: "auto", picture: x });
    await store.setSetting("look_kept_pictures", []);
    await store.setSetting("look_boards", withBoardLook(store.settings.look_boards, key, { light: pic("C:/d/backgrounds/90.jpg"), dark: pic("C:/d/backgrounds/91.jpg"), lightFrom: null, darkFrom: null, theme: null } as BoardLook));
    const last = store.settings.look_last_picture;
    await store.deletePlace(p);
    expect(store.settings.look_kept_pictures).toEqual([{ picture: "C:/d/backgrounds/90.jpg" }, { picture: "C:/d/backgrounds/91.jpg" }]);
    expect(store.settings.look_last_picture).toEqual(last);
    await store.undo();
    expect(store.settings.look_kept_pictures).toEqual([]);
    await store.redo();
    expect(store.settings.look_kept_pictures).toEqual([{ picture: "C:/d/backgrounds/90.jpg" }, { picture: "C:/d/backgrounds/91.jpg" }]);
    await store.undo();
    // A delete that fails keeps nothing.
    const api = (store as unknown as { api: { deletePlace: (id: number) => Promise<unknown> } }).api;
    const real = api.deletePlace;
    api.deletePlace = () => Promise.reject("gone already");
    await expect(store.deletePlace(p)).rejects.toBe("gone already");
    api.deletePlace = real;
    expect(store.settings.look_kept_pictures).toEqual([]);
  });

  it("your last picture doesn't keep a gone board's picture; Undo brings back what the full list let go of (fixes' audit F4, F5)", async () => {
    const { store } = s;
    const p = place("Beta Studio");
    const key = String(p.id);
    const pic = (x: string) => ({ bg: "picture", colour: "", held: "auto", picture: x });
    const full = Array.from({ length: 12 }, (_, i) => ({ picture: `C:/d/backgrounds/k${i}.jpg` }));
    await store.setSetting("look_kept_pictures", full);
    await store.setSetting("look_last_picture", { picture: "C:/d/backgrounds/95.jpg" });
    await store.setSetting("look_boards", withBoardLook(store.settings.look_boards, key, { light: pic("C:/d/backgrounds/95.jpg"), dark: null, lightFrom: null, darkFrom: null, theme: null } as BoardLook));
    await store.deletePlace(p);
    expect(store.settings.look_kept_pictures).toEqual([{ picture: "C:/d/backgrounds/95.jpg" }, ...full.slice(0, 11)]);
    await store.undo();
    expect(store.settings.look_kept_pictures).toEqual(full);
    await store.setSetting("look_kept_pictures", []);
  });
});
