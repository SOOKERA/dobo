// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W5: its keys as rules (wallKeys `wallAct`: each key, never while typing, AZERTY, the
// overlap with the board's keys, the Esc chain, the docked panel), Ctrl+Shift+W (`wallToggle`,
// `isWallKey`), the walk Tab takes and what a screen reader hears (wallA11y), a size changed by
// the keys (`keySize`, `KeySizes`), Delete and visitors (wallLoose `offTheWall`), Ctrl+D
// (`wall.copy`), the board's keys walking a Wall's notes (keys.ts `stops`) and the tree's mark
// (wallView `wallMarked`); then the keys at work over the preview's mock (wallKeyRun).
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { escStep, isWallKey, PAN_STEP, SIZE_STEP, wallAct, wallToggle, type WallKeyCtx } from "./wallKeys";
import { KeySizes, keySize, movedWords, nextStanding, shortText, stopIndex, stopTurn, thingLabel, threadLabel, walkFrom, walkList, walkTo, kindWord, type Stop } from "./wallA11y";
import { offTheWall } from "./wallLoose";
import { wallKeyOf, wallMarked } from "./wallView";
import { i18n, t } from "./i18n.svelte";
import { testStore } from "./testStore";

const ctx = (o: Partial<WallKeyCtx> = {}): WallKeyCtx => ({ typing: false, where: "wall", line: false, focus: false, selected: 0, thread: false, picked: false, tool: "select", layers: 0, ...o });
const key = (o: Partial<KeyboardEvent> & { key: string }) => ({ code: "", ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, repeat: false, ...o });
const letter = (k: string, code = `Key${k.toUpperCase()}`, o: Partial<KeyboardEvent> = {}) => key({ key: k, code, ...o });

describe("the Wall's keys (wallAct)", () => {
  it("V, H, N, T, Z, L, P: the tools and the makings; held down: once; AZERTY's letters by what they type", () => {
    expect(wallAct(letter("v"), ctx())).toEqual({ do: "tool", tool: "select" });
    expect(wallAct(letter("h"), ctx())).toEqual({ do: "tool", tool: "hand" });
    expect(wallAct(letter("n"), ctx())).toEqual({ do: "new", what: "note" });
    expect(wallAct(letter("t"), ctx())).toEqual({ do: "new", what: "words" });
    expect(wallAct(letter("z"), ctx())).toEqual({ do: "new", what: "zone" });
    expect(wallAct(letter("l"), ctx())).toEqual({ do: "tool", tool: "thread" });
    expect(wallAct(letter("p"), ctx())).toEqual({ do: "pictures" });
    expect(wallAct(letter("n", "KeyN", { repeat: true }), ctx())).toEqual({ do: "held" });
    // (AZERTY: its Z is at QWERTY's W, its A at Q; Cyrillic's by their place.)
    expect(wallAct(letter("z", "KeyW"), ctx())).toEqual({ do: "new", what: "zone" });
    expect(wallAct(letter("w", "KeyZ"), ctx())).toBeNull();
    expect(wallAct(key({ key: "м", code: "KeyV" }), ctx())).toEqual({ do: "tool", tool: "select" });
    // (Shift with a letter, or Alt: never the Wall's.)
    expect(wallAct(letter("N", "KeyN", { shiftKey: true }), ctx())).toBeNull();
    expect(wallAct(letter("n", "KeyN", { altKey: true }), ctx())).toBeNull();
  });

  it("never while typing, but for Ctrl's zoom; never away from the Wall, but for the zoom and Esc", () => {
    for (const e of [letter("n"), key({ key: "Delete" }), key({ key: "Tab" }), key({ key: "ArrowLeft" }), key({ key: "+" }), key({ key: "Escape" }), letter("a", "KeyA", { ctrlKey: true })]) expect(wallAct(e, ctx({ typing: true, selected: 1 })), e.key).toBeNull();
    expect(wallAct(key({ key: "=", ctrlKey: true }), ctx({ typing: true }))).toEqual({ do: "zoom", by: 1 });
    expect(wallAct(key({ key: "0", code: "Digit0", ctrlKey: true }), ctx({ typing: true }))).toEqual({ do: "actual" });
    // (On the path bar, the corner: the zoom keys, and Esc, so a docked panel never hides from a
    // Wall; nothing else.)
    for (const e of [letter("n"), key({ key: "Tab" }), key({ key: "ArrowLeft" }), key({ key: "Delete" }), key({ key: "Enter" })]) expect(wallAct(e, ctx({ where: "away", selected: 1 })), e.key).toBeNull();
    expect(wallAct(key({ key: "-" }), ctx({ where: "away" }))).toEqual({ do: "zoom", by: -1 });
    expect(wallAct(key({ key: "!", code: "Digit1", shiftKey: true }), ctx({ where: "away" }))).toEqual({ do: "fit" });
    expect(wallAct(key({ key: "Escape" }), ctx({ where: "away" }))).toEqual({ do: "esc", step: "columns" });
  });

  it("a line focused in a card: its keys are the board's (Space, Enter, F2, Backspace, Delete, the arrows, Ctrl+↑ ↓)", () => {
    for (const k of [" ", "Enter", "F2", "Backspace", "Delete", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) expect(wallAct(key({ key: k }), ctx({ line: true, focus: true, selected: 1 })), k).toBeNull();
    expect(wallAct(key({ key: "ArrowUp", ctrlKey: true }), ctx({ line: true, focus: true, selected: 1 }))).toBeNull();
    // (Tab leaves the card for the next thing; Esc comes back out onto it; N still makes a note.)
    expect(wallAct(key({ key: "Tab" }), ctx({ line: true, focus: true }))).toEqual({ do: "walk", by: 1 });
    expect(wallAct(key({ key: "Escape" }), ctx({ line: true, focus: true, selected: 1 }))).toEqual({ do: "esc", step: "line" });
    expect(wallAct(letter("n"), ctx({ line: true, focus: true }))).toEqual({ do: "new", what: "note" });
  });

  it("the arrows: a nudge (1, Shift 10) with a selection, the view with none; Ctrl+arrows the size of one thing", () => {
    expect(wallAct(key({ key: "ArrowLeft" }), ctx({ selected: 2 }))).toEqual({ do: "nudge", x: -1, y: 0 });
    expect(wallAct(key({ key: "ArrowDown", shiftKey: true }), ctx({ selected: 1 }))).toEqual({ do: "nudge", x: 0, y: 10 });
    expect(wallAct(key({ key: "ArrowRight" }), ctx())).toEqual({ do: "pan", x: 1, y: 0, far: false });
    expect(wallAct(key({ key: "ArrowUp", shiftKey: true }), ctx({ thread: true }))).toEqual({ do: "pan", x: 0, y: -1, far: true });
    expect(wallAct(key({ key: "ArrowRight", ctrlKey: true }), ctx({ selected: 1 }))).toEqual({ do: "size", x: SIZE_STEP, y: 0 });
    expect(wallAct(key({ key: "ArrowUp", ctrlKey: true, shiftKey: true }), ctx({ selected: 1 }))).toEqual({ do: "size", x: 0, y: -SIZE_STEP * 5 });
    // (Two selected, or none: Ctrl+arrows do nothing here, never the board's first line picked
    // under the Wall.)
    expect(wallAct(key({ key: "ArrowDown", ctrlKey: true }), ctx({ selected: 2 }))).toEqual({ do: "held" });
    expect(wallAct(key({ key: "ArrowDown", ctrlKey: true }), ctx())).toEqual({ do: "held" });
    expect(PAN_STEP).toBeGreaterThan(0);
  });

  it("Tab and Shift+Tab walk the things; on the dock, Tab is the toolbar's; a control keeps Enter and Space", () => {
    expect(wallAct(key({ key: "Tab" }), ctx())).toEqual({ do: "walk", by: 1 });
    expect(wallAct(key({ key: "Tab", shiftKey: true }), ctx({ where: "card" }))).toEqual({ do: "walk", by: -1 });
    expect(wallAct(key({ key: "Tab" }), ctx({ where: "dock" }))).toBeNull();
    expect(wallAct(key({ key: "Tab", ctrlKey: true }), ctx())).toBeNull();
    for (const where of ["dock", "card"] as const) {
      expect(wallAct(key({ key: "Enter" }), ctx({ where, selected: 1 }))).toBeNull();
      expect(wallAct(key({ key: " " }), ctx({ where, selected: 1 }))).toBeNull();
    }
  });

  it("Enter and F2 on one thing or a thread; Delete or Backspace with a selection; with none, Backspace goes on (Back)", () => {
    expect(wallAct(key({ key: "Enter" }), ctx({ selected: 1 }))).toEqual({ do: "edit", key: "Enter" });
    expect(wallAct(key({ key: "F2" }), ctx({ thread: true }))).toEqual({ do: "edit", key: "F2" });
    expect(wallAct(key({ key: "Enter" }), ctx({ selected: 2 }))).toBeNull();
    expect(wallAct(key({ key: "Enter", shiftKey: true }), ctx({ selected: 1 }))).toBeNull();
    expect(wallAct(key({ key: "Delete" }), ctx({ selected: 3 }))).toEqual({ do: "remove" });
    expect(wallAct(key({ key: "Backspace" }), ctx({ thread: true }))).toEqual({ do: "remove" });
    expect(wallAct(key({ key: "Backspace" }), ctx())).toBeNull();
    expect(wallAct(key({ key: "Delete" }), ctx())).toBeNull();
  });

  it("Ctrl+A, Ctrl+D (AZERTY's too); Ctrl+Z and Ctrl+Shift+Z go on to Undo and Redo", () => {
    expect(wallAct(letter("a", "KeyA", { ctrlKey: true }), ctx())).toEqual({ do: "all" });
    expect(wallAct(letter("a", "KeyQ", { ctrlKey: true }), ctx())).toEqual({ do: "all" });
    expect(wallAct(letter("d", "KeyD", { ctrlKey: true }), ctx({ selected: 2 }))).toEqual({ do: "copy" });
    expect(wallAct(letter("z", "KeyZ", { ctrlKey: true }), ctx())).toBeNull();
    expect(wallAct(letter("Z", "KeyZ", { ctrlKey: true, shiftKey: true }), ctx())).toBeNull();
    expect(wallAct(letter("z", "KeyW", { ctrlKey: true }), ctx())).toBeNull();
  });

  it("Shift+F10 and the Menu key: the menu of what has the keyboard; with nothing, they go on", () => {
    expect(wallAct(key({ key: "F10", code: "F10", shiftKey: true }), ctx({ selected: 1 }))).toEqual({ do: "menu" });
    expect(wallAct(key({ key: "ContextMenu", code: "ContextMenu" }), ctx({ thread: true }))).toEqual({ do: "menu" });
    expect(wallAct(key({ key: "ContextMenu", code: "ContextMenu" }), ctx())).toBeNull();
    expect(wallAct(key({ key: "F10", code: "F10" }), ctx({ selected: 1 }))).toBeNull();
  });

  it("the zoom: + −, Ctrl too, Ctrl+0, Shift+1 by its place (AZERTY's ! key too); digits by their code", () => {
    expect(wallAct(key({ key: "+" }), ctx())).toEqual({ do: "zoom", by: 1 });
    expect(wallAct(key({ key: "-", code: "Digit6", ctrlKey: true }), ctx())).toEqual({ do: "zoom", by: -1 });
    expect(wallAct(key({ key: "à", code: "Digit0", ctrlKey: true }), ctx())).toEqual({ do: "actual" });
    expect(wallAct(key({ key: "1", code: "Digit1", shiftKey: true }), ctx())).toEqual({ do: "fit" });
    expect(wallAct(key({ key: "&", code: "Digit1" }), ctx())).toBeNull();
  });
});

describe("Esc's chain on the Wall (audit M6)", () => {
  it("a menu first (App's layers), then the line, a thing picked, the tool, the selection, then Back to the columns", () => {
    expect(wallAct(key({ key: "Escape" }), ctx({ layers: 1, line: true }))).toBeNull();
    const all = { line: true, focus: true, picked: true, tool: "thread" as const, selected: 2, thread: false };
    expect(escStep(all)).toBe("line");
    expect(escStep({ ...all, line: false, focus: false })).toBe("picked");
    expect(escStep({ ...all, line: false, focus: false, picked: false })).toBe("tool");
    expect(escStep({ ...all, line: false, focus: false, picked: false, tool: "select" })).toBe("selection");
    expect(escStep({ line: false, focus: false, picked: false, tool: "select", selected: 0, thread: true })).toBe("selection");
    expect(escStep({ line: false, focus: false, picked: false, tool: "hand", selected: 0, thread: false })).toBe("columns");
    // (Held down: no further than what it just did.)
    expect(escStep({ line: false, focus: false, picked: false, tool: "select", selected: 0, thread: false }, true)).toBe("held");
  });
  it("from wherever the keyboard is (but a field): the docked panel hides only from the columns", () => {
    for (const where of ["wall", "dock", "card", "away"] as const) expect(wallAct(key({ key: "Escape" }), ctx({ where }))?.do, where).toBe("esc");
    expect(wallAct(key({ key: "Escape", shiftKey: true }), ctx())).toBeNull();
  });
});

describe("Ctrl+Shift+W", () => {
  it("is the Wall's on any keyboard (AZERTY's W at QWERTY's Z); AZERTY's Z with Ctrl+Shift is Redo", () => {
    const e = (k: string, code: string, o: Partial<KeyboardEvent> = {}) => ({ key: k, code, ctrlKey: true, shiftKey: true, altKey: false, metaKey: false, ...o });
    expect(isWallKey(e("W", "KeyW"))).toBe(true);
    expect(isWallKey(e("W", "KeyZ"))).toBe(true);
    expect(isWallKey(e("Z", "KeyW"))).toBe(false);
    expect(isWallKey(e("W", "KeyW", { shiftKey: false }))).toBe(false);
    expect(isWallKey(e("W", "KeyW", { altKey: true }))).toBe(false);
  });
  it("in All or a folder: the tip, nothing else; over the Calendar, it closes; over a view, it turns as the view closes", () => {
    // (All and a folder have no Wall: `wallKeyOf` is null there.)
    expect(wallKeyOf("all", null)).toBeNull();
    expect(wallKeyOf("work", { id: 4, kind: "folder" })).toBeNull();
    for (const calendar of [false, true]) for (const covered of [false, true]) for (const on of [false, true]) expect(wallToggle({ board: null, on, calendar, covered })).toBe("tip");
    expect(wallToggle({ board: "main:work", on: false, calendar: false, covered: false })).toBe("wall");
    expect(wallToggle({ board: "7", on: true, calendar: false, covered: false })).toBe("columns");
    expect(wallToggle({ board: "7", on: true, calendar: true, covered: false })).toBe("uncover");
    expect(wallToggle({ board: "7", on: false, calendar: true, covered: true })).toBe("uncover");
    expect(wallToggle({ board: "7", on: false, calendar: false, covered: true })).toBe("wall");
    expect(wallToggle({ board: "7", on: true, calendar: false, covered: true })).toBe("uncover");
  });
});

describe("the walk Tab takes (wallA11y)", () => {
  const things = [
    { key: 1, x: 600, y: 10 },
    { key: "z", x: 0, y: 0 },
    { key: 2, x: 300, y: 300 },
    { key: "w", x: 10, y: 310 },
    { key: 3, x: 900, y: 40 },
  ];
  it("reading order, each thing's threads right after it (in the order of where they lead)", () => {
    const list = walkList<number | string>(things, [
      { id: "t2", from: 1, to: 2 },
      { id: "t1", from: 1, to: 3 },
      { id: "t3", from: "w", to: 1 },
      { id: "gone", from: 9, to: 1 },
    ]);
    expect(list.map((s) => (s.kind === "thing" ? s.key : `>${s.id}`))).toEqual(["z", 1, ">t1", ">t2", 3, "w", ">t3", 2]);
    expect(stopIndex(list, { kind: "thread", id: "t2" })).toBe(3);
    expect(stopIndex(list, { kind: "thing", key: 2 })).toBe(7);
    expect(stopIndex(list, null)).toBe(-1);
  });
  it("Tab from the Wall's own stop: the first thing in view (else the first); Shift+Tab from it leaves; past the ends: null", () => {
    expect(walkTo(5, -1, 1, (i) => i >= 2)).toBe(2);
    expect(walkTo(5, -1, 1, () => false)).toBe(0);
    expect(walkTo(5, -1, -1)).toBeNull();
    expect(walkTo(5, 0, 1)).toBe(1);
    expect(walkTo(5, 0, -1)).toBeNull();
    expect(walkTo(5, 4, 1)).toBeNull();
    expect(walkTo(0, -1, 1)).toBeNull();
  });
});

describe("what a screen reader hears (wallA11y)", () => {
  afterEach(() => void (i18n.choice = "system"));
  it("a thing: its name, a visitor's board, where its Then threads lead, Up next; a zone's count; a thread", () => {
    i18n.choice = "en";
    expect(thingLabel({ kind: "note", name: "Walkthrough", from: ["Work", "Clients"], leads: ["Delivery"], woken: true })).toBe("Walkthrough, visitor from Work › Clients, leads to Delivery, Up next");
    expect(thingLabel({ kind: "note", name: "Material", leads: ["Walkthrough", "Review", "Delivery"] })).toBe("Material, leads to Walkthrough and 2 more");
    expect(thingLabel({ kind: "zone", name: "", holds: "2 notes · 7 pictures" })).toBe("Zone with no name, 2 notes · 7 pictures");
    expect(thingLabel({ kind: "words", name: "Friday:\n  show the walkthrough" })).toBe("Friday: show the walkthrough");
    expect(threadLabel({ from: "Material", to: "Walkthrough", then: true, word: "next", waking: true })).toBe("From Material to Walkthrough, an arrow, its word: next, Up next");
    expect(threadLabel({ from: "Words", to: "Navmesh", then: false })).toBe("From Words to Navmesh, just a line");
    expect(movedWords(["Delivery"])).toBe("Delivery moved");
    expect(movedWords(["a", "b", "c"])).toBe("3 things moved");
    expect(movedWords([])).toBe("");
    expect(kindWord("words")).toBe("words");
    expect(kindWord("wall")).toBe("wall");
    expect(shortText("x".repeat(200)).length).toBe(140);
  });
  it("in French, each written for its readers (never « de {board} » nor « à {name} »)", () => {
    i18n.choice = "fr";
    const nb = " ";
    expect(thingLabel({ kind: "note", name: "Visite", from: ["Travail", "Clients"], leads: ["Livraison", "Revue"], woken: true })).toBe(`Visite, en visite, tableau d’origine${nb}: Travail › Clients, mène vers Livraison et 1 autre, À suivre`);
    expect(threadLabel({ from: "Matériaux", to: "Atelier", then: true })).toBe(`Départ${nb}: Matériaux, arrivée${nb}: Atelier, une flèche`);
    expect(movedWords(["Livraison"])).toBe(`Déplacement${nb}: Livraison`);
    expect(movedWords(["a", "b"])).toBe("2 éléments déplacés");
    expect(kindWord("words")).toBe("texte");
    expect(kindWord("picture")).toBe("image");
    expect(kindWord("thread")).toBe("fil");
    expect(kindWord("wall")).toBe("mur");
  });
});

describe("a size changed by the keys", () => {
  const box = { x: 10, y: 20, w: 260, h: 140 };
  it("a note's or words' width only, within their bounds; a zone's box; a picture's size, its shape kept", () => {
    const note = { kind: "note" as const, min: { w: 180, h: 0 }, max: { w: 720, h: 0 } };
    expect(keySize(box, 10, 0, note)).toEqual({ ...box, w: 270 });
    expect(keySize(box, 0, 10, note)).toEqual(box);
    expect(keySize({ ...box, w: 185 }, -10, 0, note).w).toBe(180);
    const zone = { kind: "zone" as const, min: { w: 160, h: 96 }, max: { w: 40000, h: 40000 } };
    expect(keySize(box, 0, -50, zone)).toEqual({ ...box, h: 96 });
    const pic = { kind: "picture" as const, min: { w: 24, h: 24 }, max: { w: 20000, h: 20000 } };
    const p = keySize({ x: 0, y: 0, w: 400, h: 200 }, 0, 40, pic);
    expect([p.w, p.h]).toEqual([440, 220]);
    expect(keySize({ x: 0, y: 0, w: 30, h: 30 }, -50, 0, pic).w).toBe(24);
  });
  it("one step once the keys rest; another thing writes the first's; refused, it is drawn back", async () => {
    vi.useFakeTimers();
    try {
      const shown: string[] = [];
      const writes: [string, number][] = [];
      let refuse = false;
      const k = new KeySizes<string>(
        {
          show: (id, b) => void shown.push(`${id}:${b.w}`),
          back: (id, b) => void shown.push(`back ${id}:${b.w}`),
          write: async (id, _f, to) => (writes.push([id, to.w]), !refuse),
        },
        450,
      );
      const grow = (b: typeof box) => ({ ...b, w: b.w + 10 });
      k.add("a", box, grow);
      k.add("a", box, grow);
      k.add("a", box, grow);
      expect(k.drawn("a")?.w).toBe(290);
      expect(writes).toEqual([]);
      await vi.advanceTimersByTimeAsync(460);
      expect(writes).toEqual([["a", 290]]);
      expect(shown).toEqual(["a:270", "a:280", "a:290"]);
      k.add("a", { ...box, w: 290 }, grow);
      k.add("b", box, grow);
      await vi.advanceTimersByTimeAsync(0);
      expect(writes).toEqual([
        ["a", 290],
        ["a", 300],
      ]);
      refuse = true;
      await k.commit();
      expect(shown.at(-1)).toBe("back b:260");
      expect(k.pending).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Delete: words, zones, pictures and visitors off the wall; the board's own notes never", () => {
  it("offTheWall", () => {
    const there = new Set(["w1", "p1"]);
    const visitors = new Map([[7, "row7"]]);
    expect(offTheWall(new Set<number | string>([7, 8, "w1", "p1", "gone"]), (id) => there.has(id), (n) => visitors.get(n) ?? null)).toEqual(["row7", "w1", "p1"]);
    expect(offTheWall([8, 9], () => true, () => null)).toEqual([]);
  });
});

describe("the tree's wall mark", () => {
  it("on a board or a main board that opens on its Wall; never a folder", () => {
    const opens = (k: string) => (k === "4" || k === "main:work" || k === "9" ? "wall" : "columns");
    expect(wallMarked({ kind: "board", key: "4" }, opens)).toBe(true);
    expect(wallMarked({ kind: "main", key: "main:work" }, opens)).toBe(true);
    expect(wallMarked({ kind: "board", key: "5" }, opens)).toBe(false);
    expect(wallMarked({ kind: "folder", key: "9" }, opens)).toBe(false);
  });
});

describe("W5 fix round", () => {
  afterEach(() => void (i18n.choice = "system"));
  it("the board's keyboard on a card's head (↓ past the last line of the card above): the arrows, Enter, Space, the menu keys are the board's, never a nudge (audit M1, M2)", () => {
    const head = ctx({ focus: true, selected: 1 });
    for (const k of ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Enter", "F2", " ", "Backspace"]) expect(wallAct(key({ key: k }), head), k).toBeNull();
    expect(wallAct(key({ key: "ArrowDown", repeat: true }), head)).toBeNull();
    expect(wallAct(key({ key: "ArrowDown", ctrlKey: true }), head)).toBeNull();
    // (Tab and Esc are still the Wall's: on to the next thing, or out onto the card.)
    expect(wallAct(key({ key: "Tab" }), head)).toEqual({ do: "walk", by: 1 });
    expect(wallAct(key({ key: "Escape" }), head)).toEqual({ do: "esc", step: "line" });
  });
  it("Shift+F10 and the Menu key on a focused line: the line's menu (the board's keys), never the note's (audit M2)", () => {
    for (const focus of [{ line: true, focus: true }, { line: false, focus: true }]) {
      expect(wallAct(key({ key: "F10", code: "F10", shiftKey: true }), ctx({ ...focus, selected: 1 }))).toBeNull();
      expect(wallAct(key({ key: "ContextMenu", code: "ContextMenu" }), ctx({ ...focus, selected: 1 }))).toBeNull();
    }
    expect(wallAct(key({ key: "F10", code: "F10", shiftKey: true }), ctx({ selected: 1 }))).toEqual({ do: "menu" });
  });
  it("a held arrow never starts a nudge: it goes on with a burst already going (audit M1)", () => {
    expect(wallAct(key({ key: "ArrowDown", repeat: true }), ctx({ selected: 1 }))).toEqual({ do: "held" });
    expect(wallAct(key({ key: "ArrowDown", repeat: true }), ctx({ selected: 1, nudging: true }))).toEqual({ do: "nudge", x: 0, y: 1 });
    expect(wallAct(key({ key: "ArrowDown" }), ctx({ selected: 1 }))).toEqual({ do: "nudge", x: 0, y: 1 });
    // (With nothing selected a held arrow still moves the view.)
    expect(wallAct(key({ key: "ArrowDown", repeat: true }), ctx())).toEqual({ do: "pan", x: 0, y: 1, far: false });
  });
  it("Ctrl+D held down: one copy, never one per repeat (audit M5)", () => {
    expect(wallAct(letter("d", "KeyD", { ctrlKey: true }), ctx({ selected: 1 }))).toEqual({ do: "copy" });
    expect(wallAct(letter("d", "KeyD", { ctrlKey: true, repeat: true }), ctx({ selected: 1 }))).toEqual({ do: "held" });
  });
  it("Shift+Tab from the dock: the last thing, whatever was selected (audit M3); Tab from a stop as before", () => {
    const n = 6;
    for (const at of [-1, 0, 4, 5]) expect(walkTo(n, walkFrom(at, n, -1, true), -1)).toBe(n - 1);
    expect(walkTo(n, n, -1)).toBe(n - 1);
    expect(walkFrom(2, n, 1, true)).toBe(2);
    expect(walkFrom(2, n, -1, false)).toBe(2);
    // (Nothing on the wall: nothing to go back to; the caller puts the keyboard on the Wall itself.)
    expect(walkTo(0, walkFrom(-1, 0, -1, true), -1)).toBeNull();
  });
  it("two stops take turns: each step moves the keyboard from one to the other (audit M4)", () => {
    expect(stopTurn(0, true)).toBe(1);
    expect(stopTurn(1, true)).toBe(0);
    // (The keyboard elsewhere (a line, the dock): the stop it is, a move all the same.)
    expect(stopTurn(1, false)).toBe(1);
    let turn = 0 as 0 | 1;
    const seen = [turn];
    for (let i = 0; i < 5; i++) seen.push((turn = stopTurn(turn, true)));
    expect(seen).toEqual([0, 1, 0, 1, 0, 1]);
  });
  it("after a Delete by keys: the next stop of the walk, the one before when it was the last, else the Wall itself (audit L3)", () => {
    const list: Stop<number | string>[] = [{ kind: "thing", key: 1 }, { kind: "thread", id: "a" }, { kind: "thing", key: "w" }, { kind: "thing", key: 2 }];
    const gone = (keys: (number | string)[], threads: string[] = []) => (s: Stop<number | string>) => (s.kind === "thing" ? keys.includes(s.key) : threads.includes(s.id));
    expect(nextStanding(list, 2, gone(["w"]))).toBe(3);
    // (The last: the one before it.)
    expect(nextStanding(list, 3, gone([2]))).toBe(2);
    // (A thing and its thread gone: past both.)
    expect(nextStanding(list, 0, gone([1], ["a"]))).toBe(2);
    expect(nextStanding(list, 1, gone([], ["a"]))).toBe(2);
    // (Several selected, the keyboard on none of them: from the first gone.)
    expect(nextStanding(list, -1, gone(["w", 2]))).toBe(1);
    expect(nextStanding(list, -1, gone([1, "w", 2], ["a"]))).toBe(-1);
    expect(nextStanding(list, -1, gone([]))).toBe(-1);
  });
  it("Delete on a card's head is the Wall's (a visitor off, a note says why); Backspace there and Delete in a line stay the board's (extra audit L1)", () => {
    expect(wallAct(key({ key: "Delete" }), ctx({ where: "card", focus: true, selected: 1 }))).toEqual({ do: "remove" });
    expect(wallAct(key({ key: "Delete" }), ctx({ focus: true, selected: 1 }))).toEqual({ do: "remove" });
    expect(wallAct(key({ key: "Backspace" }), ctx({ where: "card", focus: true, selected: 1 }))).toBeNull();
    expect(wallAct(key({ key: "Delete" }), ctx({ where: "card", line: true, focus: true, selected: 1 }))).toBeNull();
  });
  it("Page Up / Page Down never with the board's keyboard in a card: the line keeping the keys stays in view (extra audit L5)", () => {
    for (const k of ["PageUp", "PageDown"]) {
      expect(wallAct(key({ key: k }), ctx({ line: true, focus: true, selected: 1 })), k).toBeNull();
      expect(wallAct(key({ key: k }), ctx({ focus: true, selected: 1 })), k).toBeNull();
    }
  });
  it("Page Up / Page Down move the view; Home / End the first and the last thing, from the Wall's own keyboard only (audit L4)", () => {
    expect(wallAct(key({ key: "PageDown" }), ctx())).toEqual({ do: "page", by: 1 });
    expect(wallAct(key({ key: "PageUp" }), ctx({ selected: 2 }))).toEqual({ do: "page", by: -1 });
    expect(wallAct(key({ key: "PageDown" }), ctx({ where: "card" }))).toEqual({ do: "page", by: 1 });
    expect(wallAct(key({ key: "Home" }), ctx())).toEqual({ do: "end", last: false });
    expect(wallAct(key({ key: "End" }), ctx({ selected: 1 }))).toEqual({ do: "end", last: true });
    // (On the dock or a card's control, in a line, while typing, away: not the Wall's.)
    expect(wallAct(key({ key: "Home" }), ctx({ where: "dock" }))).toBeNull();
    expect(wallAct(key({ key: "End" }), ctx({ line: true, focus: true }))).toBeNull();
    expect(wallAct(key({ key: "PageDown" }), ctx({ typing: true }))).toBeNull();
    expect(wallAct(key({ key: "PageDown" }), ctx({ where: "away" }))).toBeNull();
    expect(wallAct(key({ key: "End", shiftKey: true }), ctx())).toBeNull();
  });
  it("the words: the tip's \"wall\" as the tree and the stage say it; Delete on the board's own notes says why (audit L2, L6)", () => {
    i18n.choice = "en";
    expect(t("Open a board, Work or Personal to see its wall.")).toBe("Open a board, Work or Personal to see its wall.");
    expect(t("Notes are deleted from their menu")).toBe("Notes are deleted from their menu");
    i18n.choice = "fr";
    expect(t("Open a board, Work or Personal to see its wall.")).toBe("Ouvrez un tableau, Travail ou Perso, pour voir son mur.");
    expect(t("Notes are deleted from their menu")).toBe("Une note se supprime depuis son menu");
    expect(t("Duplicated")).toBe("Dupliqué");
  });
});

describe("over the preview's mock", () => {
  let s: Awaited<ReturnType<typeof testStore>>;
  let wall: typeof import("./wall.svelte").wall;
  let wallUi: typeof import("./wallUi.svelte").wallUi;
  let wallKey: typeof import("./wallKeyRun").wallKey;
  let wallKeyUp: typeof import("./wallKeyRun").wallKeyUp;
  let wallKeysLost: typeof import("./wallKeyRun").wallKeysLost;
  let keys: typeof import("./keys");
  let board: string;
  beforeAll(async () => {
    s = await testStore("?boards=sample&wall=sample");
    ({ wall } = await import("./wall.svelte"));
    ({ wallUi } = await import("./wallUi.svelte"));
    ({ wallKey, wallKeyUp, wallKeysLost } = await import("./wallKeyRun"));
    keys = await import("./keys");
    board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chanel VR")!.id);
  });
  afterEach(() => {
    wallKeysLost();
    s.store.focus = null;
    wallUi.on = null;
    wallUi.hands = null;
    wallUi.tool = "select";
    wallUi.threadPicked = false;
  });
  const ev = (o: Partial<KeyboardEvent> & { key: string }) => ({ code: "", ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, repeat: false, ...o }) as KeyboardEvent;
  function hands(o: { selected?: number; notes?: number[] } = {}) {
    const h = { step: vi.fn(), actual: vi.fn(), fit: vi.fn(), stage: () => null, view: () => ({ x: 0, y: 0, zoom: 1 }), glideIn: async () => {}, glideOut: async () => {}, reveal: vi.fn(), revealNote: vi.fn(), pan: vi.fn(), nudge: vi.fn(() => true), selected: () => o.selected ?? 0, thread: () => false, deselect: vi.fn(() => !!o.selected), newNote: vi.fn(), put: async () => null, newWords: vi.fn(), newZone: vi.fn(), rightPress: vi.fn(), threadOff: vi.fn(() => false), remove: vi.fn(() => true), edit: vi.fn(() => true), paste: vi.fn(), pastePictures: async () => {}, dropPictures: async () => {}, pickPictures: vi.fn(async () => {}), walk: vi.fn(() => true), scroll: vi.fn(), size: vi.fn(), out: vi.fn(), menu: vi.fn(), selectAll: vi.fn(), copy: vi.fn(), page: vi.fn(), ends: vi.fn(() => true), nudging: vi.fn(() => false), notes: () => o.notes ?? [] };
    wallUi.hands = h;
    wallUi.on = board;
    return h;
  }

  it("Ctrl+D: the words and zones copied beside them, ONE step; Undo takes the copies off, Redo puts them back", async () => {
    const words = wall.itemsOf(board).find((r) => r.kind === "words")!;
    const zone = wall.itemsOf(board).find((r) => r.kind === "zone")!;
    const pic = wall.itemsOf(board).find((r) => r.kind === "picture")!;
    const before = wall.itemsOf(board).length;
    const made = await wall.copy([zone.id, words.id, pic.id], 24, 24);
    expect(made.map((r) => r.kind).sort()).toEqual(["words", "zone"]);
    const w2 = made.find((r) => r.kind === "words")!;
    expect([w2.x, w2.y, w2.text, w2.style]).toEqual([words.x + 24, words.y + 24, words.text, words.style]);
    expect(wall.itemsOf(board).length).toBe(before + 2);
    expect(await s.store.history.undo()).toBe("Duplicated");
    expect(wall.itemsOf(board).length).toBe(before);
    expect(await s.store.history.redo()).toBe("Duplicated");
    expect(wall.itemsOf(board).length).toBe(before + 2);
    await s.store.history.undo();
    expect(await wall.copy([pic.id], 24, 24)).toEqual([]);
  });

  it("the keys at work: each act to its hand; Tab's walk answered false goes on to the page", () => {
    const h = hands({ selected: 1 });
    for (const [e, hand] of [
      [ev({ key: "Tab" }), h.walk],
      [ev({ key: "ArrowRight", ctrlKey: true }), h.size],
      [ev({ key: "a", code: "KeyA", ctrlKey: true }), h.selectAll],
      [ev({ key: "d", code: "KeyD", ctrlKey: true }), h.copy],
      [ev({ key: "F10", code: "F10", shiftKey: true }), h.menu],
      [ev({ key: "p", code: "KeyP" }), h.pickPictures],
    ] as const) {
      expect(wallKey(e), e.key).toBe(true);
      expect(hand, e.key).toHaveBeenCalledTimes(1);
    }
    expect(wallKey(ev({ key: "Enter" }))).toBe(true);
    expect(h.edit).toHaveBeenCalledWith("Enter");
    h.walk.mockReturnValueOnce(false);
    expect(wallKey(ev({ key: "Tab", shiftKey: true }))).toBe(false);
    wallUi.tool = "select";
    expect(wallKey(ev({ key: "h", code: "KeyH" }))).toBe(true);
    expect(wallUi.tool).toBe("hand");
    expect(wallKey(ev({ key: "h", code: "KeyH" }))).toBe(true);
    expect(wallUi.tool).toBe("select");
    const none = hands();
    expect(wallKey(ev({ key: "ArrowUp", shiftKey: true }))).toBe(true);
    expect(none.scroll).toHaveBeenCalledWith(0, -1, true);
  });

  it("Esc out of a card's line: the card selected, the keyboard on it; with nothing left, Back to the columns (never the docked panel)", () => {
    const h = hands();
    const it = s.store.items.find((i) => i.note_id != null && !s.store.inboxIds.has(i.note_id))!;
    s.store.focus = { note: it.note_id, item: it.id };
    expect(wallKey(ev({ key: "Escape" }))).toBe(true);
    expect(s.store.focus).toBeNull();
    expect(h.out).toHaveBeenCalledWith(it.note_id);
    const pick = vi.fn();
    wallUi.pick = pick;
    expect(wallKey(ev({ key: "Escape" }))).toBe(true);
    expect(pick).toHaveBeenCalledWith("columns");
    // (A thing picked out of step with the Wall's: forgotten, never stuck.)
    wallUi.threadPicked = true;
    expect(wallKey(ev({ key: "Escape" }))).toBe(true);
    expect(wallUi.threadPicked).toBe(false);
  });

  it("on a Wall the board's keys walk its notes (its own and its visitors), never the Inbox strip", () => {
    const own = wall.homeNotes(board).map((n) => n.id);
    hands({ notes: own });
    wallUi.on = board;
    expect(keys.stops().map((x) => x.id)).toEqual(own);
    expect(keys.stops().some((x) => x.inbox)).toBe(false);
    wallUi.on = null;
    expect(keys.stops()[0].inbox).toBe(true);
  });

  it("↓ past a card's last line goes to the next card (its head, then its first line), never nudges it (audit M1)", () => {
    const own = wall.homeNotes(board).map((n) => n.id).filter((id) => keys.linesOf(id).length > 0);
    expect(own.length).toBeGreaterThan(1);
    const h = hands({ selected: 1, notes: own });
    const [a, b] = own;
    s.store.focus = { note: a, item: keys.linesOf(a)[0].id };
    const down = ev({ key: "ArrowDown", code: "ArrowDown" });
    // (Down through every line of the first card, then on: the Wall never takes the key.)
    for (let i = 0; i < keys.linesOf(a).length; i++) {
      expect(wallKey(down)).toBe(false);
      expect(keys.boardKey(down)).toBe(true);
    }
    expect(s.store.focus).toEqual({ note: b, item: null });
    expect(wallKey(down)).toBe(false);
    expect(wallKey(ev({ key: "ArrowDown", code: "ArrowDown", repeat: true }))).toBe(false);
    keys.boardKey(down);
    expect(s.store.focus).toEqual({ note: b, item: keys.linesOf(b)[0].id });
    expect(h.nudge).not.toHaveBeenCalled();
    // (↑ from the first line: its head, still the board's keys; Esc out onto the card.)
    keys.boardKey(ev({ key: "ArrowUp", code: "ArrowUp" }));
    expect(s.store.focus).toEqual({ note: b, item: null });
    expect(wallKey(ev({ key: "ArrowUp", code: "ArrowUp" }))).toBe(false);
    expect(wallKey(ev({ key: "Escape" }))).toBe(true);
    expect(h.out).toHaveBeenCalledWith(b);
    expect(h.nudge).not.toHaveBeenCalled();
  });

  it("Ctrl+D held, a held arrow with no burst, Page Up / Down, Home / End: to their hands (audit M1, M5, L4)", () => {
    const h = hands({ selected: 1 });
    expect(wallKey(ev({ key: "d", code: "KeyD", ctrlKey: true }))).toBe(true);
    for (let i = 0; i < 12; i++) expect(wallKey(ev({ key: "d", code: "KeyD", ctrlKey: true, repeat: true }))).toBe(true);
    expect(h.copy).toHaveBeenCalledTimes(1);
    expect(wallKey(ev({ key: "ArrowLeft", code: "ArrowLeft", repeat: true }))).toBe(true);
    expect(h.nudge).not.toHaveBeenCalled();
    h.nudging.mockReturnValue(true);
    expect(wallKey(ev({ key: "ArrowLeft", code: "ArrowLeft", repeat: true }))).toBe(true);
    expect(h.nudge).toHaveBeenCalledWith(-1, 0);
    expect(wallKey(ev({ key: "PageDown", code: "PageDown" }))).toBe(true);
    expect(h.page).toHaveBeenCalledWith(1);
    expect(wallKey(ev({ key: "End", code: "End" }))).toBe(true);
    expect(h.ends).toHaveBeenCalledWith(true);
    h.ends.mockReturnValueOnce(false);
    expect(wallKey(ev({ key: "Home", code: "Home" }))).toBe(false);
  });

  it("an arrow held on a selection nudges on at Windows' usual delay (500 ms, its repeats every 33 ms): ONE step for the hold (extra audit H1)", async () => {
    vi.useFakeTimers();
    try {
      const { Nudges, NUDGE_REST } = await import("./wallNudge");
      const write = vi.fn(async () => true);
      const nudges = new Nudges<number>({ show: () => {}, write });
      const h = hands({ selected: 1 });
      (h as { nudge: (x: number, y: number) => boolean }).nudge = vi.fn((x: number, y: number) => (nudges.add(new Set([7]), x, y), true));
      h.nudging.mockImplementation(() => nudges.busy);
      const hold = vi.fn((on: boolean) => nudges.hold(on));
      (h as typeof h & { nudgeHold: typeof hold }).nudgeHold = hold;
      const right = (repeat: boolean) => ev({ key: "ArrowRight", code: "ArrowRight", repeat });
      // (Each first delay Windows offers, up to its longest: the repeats always go on.)
      for (const delay of [250, 500, 750, 1000]) {
        write.mockClear();
        h.nudge.mockClear();
        expect(wallKey(right(false))).toBe(true);
        expect(hold).toHaveBeenLastCalledWith(true);
        await vi.advanceTimersByTimeAsync(delay);
        expect(write, `${delay}`).not.toHaveBeenCalled();
        for (let i = 0; i < 20; i++) {
          expect(wallKey(right(true))).toBe(true);
          await vi.advanceTimersByTimeAsync(33);
        }
        expect(h.nudge, `${delay}`).toHaveBeenCalledTimes(21);
        wallKeyUp({ key: "ArrowRight" });
        expect(hold).toHaveBeenLastCalledWith(false);
        await vi.advanceTimersByTimeAsync(NUDGE_REST + 10);
        expect(write, `${delay}`).toHaveBeenCalledTimes(1);
        expect(write).toHaveBeenLastCalledWith(new Set([7]), 21, 0);
        // (Let go and written: a repeat coming now (none should) starts nothing.)
        expect(wallKey(right(true))).toBe(true);
        expect(h.nudge).toHaveBeenCalledTimes(21);
      }
      // (A single press is written once the arrows rest, as before.)
      write.mockClear();
      wallKey(right(false));
      wallKeyUp({ key: "ArrowRight" });
      await vi.advanceTimersByTimeAsync(NUDGE_REST + 10);
      expect(write).toHaveBeenCalledTimes(1);
      // (The window losing the keyboard lets the arrow go too.)
      write.mockClear();
      wallKey(right(false));
      wallKeysLost();
      expect(hold).toHaveBeenLastCalledWith(false);
      await vi.advanceTimersByTimeAsync(NUDGE_REST + 10);
      expect(write).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("an arrow held through a card's lines, let go of by the board's keys, never nudges the card it lands on (audit M1, extra audit H1)", () => {
    const own = wall.homeNotes(board).map((n) => n.id).filter((id) => keys.linesOf(id).length > 0);
    const h = hands({ selected: 1, notes: own });
    const [a] = own;
    // (A nudge pressed here before: its arrow let go of as the board's keys take one.)
    expect(wallKey(ev({ key: "ArrowDown", code: "ArrowDown" }))).toBe(true);
    expect(h.nudge).toHaveBeenCalledTimes(1);
    s.store.focus = { note: a, item: keys.linesOf(a)[0].id };
    expect(wallKey(ev({ key: "ArrowDown", code: "ArrowDown", repeat: true }))).toBe(false);
    // (The board's keys leave the card under the held arrow: its repeats move nothing.)
    s.store.focus = null;
    for (let i = 0; i < 5; i++) expect(wallKey(ev({ key: "ArrowDown", code: "ArrowDown", repeat: true }))).toBe(true);
    expect(h.nudge).toHaveBeenCalledTimes(1);
  });

  it("Delete on a card's head over the mock: the Wall's remove (it says why for a note of the board), never nothing (extra audit L1)", () => {
    const own = wall.homeNotes(board).map((n) => n.id);
    const h = hands({ selected: 1, notes: own });
    s.store.focus = { note: own[0], item: null };
    expect(wallKey(ev({ key: "Delete", code: "Delete" }))).toBe(true);
    expect(h.remove).toHaveBeenCalledTimes(1);
    expect(wallKey(ev({ key: "Backspace", code: "Backspace" }))).toBe(false);
    expect(h.remove).toHaveBeenCalledTimes(1);
  });

  it("the start's toast for shortcuts moved: each names its shortcut; one pushed off its key says which has it now (extra audit L3)", async () => {
    const { shortcutMovedWords } = await import("./store.svelte");
    const moved = [
      { which: "toggle", from: "Ctrl+Shift+W", to: "Ctrl+Shift+Space", why: "in_app" },
      { which: "dump", from: "Ctrl+Shift+Space", to: "Ctrl+Shift+D", why: "taken", by: "toggle" },
      { which: "search", from: "Ctrl+Shift+D", to: "Ctrl+F", why: "taken", by: "dump" },
      { which: "dump", from: "Shift+A", to: "Ctrl+Shift+D", why: "typing" },
      { which: "toggle", from: "Shift+F10", to: "Ctrl+Shift+Space", why: "menu" },
    ] as const;
    try {
      i18n.choice = "en";
      expect(moved.map((m) => shortcutMovedWords(m))).toEqual([
        "Ctrl+Shift+W is used inside Dobo now: your shortcut to open or hide Dobo moved to Ctrl+Shift+Space",
        "Ctrl+Shift+Space is now the shortcut to open or hide Dobo: your Quick dump shortcut moved to Ctrl+Shift+D",
        "Ctrl+Shift+D is now the Quick dump shortcut: your search shortcut moved to Ctrl+F",
        "Shift+A would fire while you type: your Quick dump shortcut moved to Ctrl+Shift+D",
        "Shift+F10 is Windows’ menu key: your shortcut to open or hide Dobo moved to Ctrl+Shift+Space",
      ]);
      i18n.choice = "fr";
      expect(moved.map((m) => shortcutMovedWords(m))).toEqual([
        "Ctrl+Maj+W sert maintenant dans Dobo\u00a0: votre raccourci pour ouvrir ou masquer Dobo passe à Ctrl+Maj+Espace",
        "Ctrl+Maj+Espace est maintenant le raccourci pour ouvrir ou masquer Dobo\u00a0: votre raccourci de dépôt rapide passe à Ctrl+Maj+D",
        "Ctrl+Maj+D est maintenant le raccourci de dépôt rapide\u00a0: votre raccourci de recherche passe à Ctrl+F",
        "Maj+A se déclencherait quand vous écrivez\u00a0: votre raccourci de dépôt rapide passe à Ctrl+Maj+D",
        "Maj+F10 est la touche de menu de Windows\u00a0: votre raccourci pour ouvrir ou masquer Dobo passe à Ctrl+Maj+Espace",
      ]);
    } finally {
      i18n.choice = "system";
    }
  });

  it("Shift+F10 on a line of a wall card: the board's (the line's menu), never the Wall's note menu (audit M2)", () => {
    const h = hands({ selected: 1 });
    const it = s.store.items.find((i) => i.note_id != null && !s.store.inboxIds.has(i.note_id))!;
    s.store.focus = { note: it.note_id, item: it.id };
    expect(wallKey(ev({ key: "F10", code: "F10", shiftKey: true }))).toBe(false);
    expect(wallKey(ev({ key: "ContextMenu", code: "ContextMenu" }))).toBe(false);
    expect(h.menu).not.toHaveBeenCalled();
  });

  it("the stops a Wall's walk is given are Stop values a menu or a move can name", () => {
    const st: Stop<number | string>[] = [{ kind: "thing", key: 3 }, { kind: "thread", id: "x" }];
    expect(stopIndex(st, { kind: "thread", id: "x" })).toBe(1);
  });
});
