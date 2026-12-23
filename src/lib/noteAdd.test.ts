// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A task and its steps written from the keyboard: which key stays at a level and which changes it,
// and the steps asked of a line (lib/noteAdd.ts, rightclick.svelte.ts `askSteps`).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterPress, isLevelKey, keepStep, keptStep, stepEnter, takeStep } from "./noteAdd";
import { openKept } from "./keptWords";
import { askMenu, askSteps, rightClick, takeMenu, takeSteps } from "./rightclick.svelte";
import { forgetWords, keepWords, keptWords } from "./addField";
import row from "../components/ItemRow.svelte?raw";
import idea from "../components/IdeaRow.svelte?raw";
import field from "../components/AddField.svelte?raw";

const key = (o: Partial<KeyboardEvent> = {}) => ({ key: "Enter", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...o });

describe("Enter stays at a level, Ctrl+Enter changes it", () => {
  it("Ctrl+Enter alone is the level key (never AltGr's, nor with Shift)", () => {
    expect(isLevelKey(key({ ctrlKey: true }))).toBe(true);
    expect(isLevelKey(key())).toBe(false);
    expect(isLevelKey(key({ ctrlKey: true, altKey: true }))).toBe(false);
    expect(isLevelKey(key({ ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isLevelKey(key({ key: "a", ctrlKey: true }))).toBe(false);
  });
  it("in a step: Enter for the next step, Ctrl+Enter or an empty Enter for the next task", () => {
    expect(stepEnter(key(), "Wash the windows")).toBe("more");
    expect(stepEnter(key({ ctrlKey: true }), "Wash the windows")).toBe("next");
    expect(stepEnter(key({ ctrlKey: true }), "")).toBe("next");
    expect(stepEnter(key(), "  ")).toBe("next");
    expect(stepEnter(key({ key: "Tab" }), "")).toBeNull();
  });
  it("held down, it never runs through the levels by itself", () => {
    expect(stepEnter(key({ repeat: true }), "")).toBeNull();
    expect(stepEnter(key({ repeat: true, ctrlKey: true }), "x")).toBeNull();
    expect(field).toMatch(/if \(isLevelKey\(e\)\) \{\s+e\.preventDefault\(\);\s+(?:\/\/[^\n]*\n\s+)*if \(!e\.repeat\) void \(kind === "task" \? addSteps\(\) : add\(kind\)\);/);
  });
});

describe("a task's steps asked for", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    rightClick.ask = null;
    forgetWords(1);
  });
  it("are taken once, by that task, with what was typed meanwhile; a menu's ask isn't theirs", () => {
    askSteps(7, 1, "Wa");
    expect(takeSteps(8)).toBeUndefined();
    expect(takeMenu("line", 7)).toBeUndefined();
    expect(takeSteps(7)).toEqual({ text: "Wa" });
    expect(takeSteps(7)).toBeUndefined();
    askMenu("line", 7, null);
    expect(takeSteps(7)).toBeUndefined();
  });
  it("not taken, are forgotten, and the words typed wait in the note's + Add", () => {
    askSteps(7, 1, "Wash");
    vi.advanceTimersByTime(300);
    expect(takeSteps(7)).toBeUndefined();
    expect(keptWords(1)).toEqual({ text: "Wash", kind: "task" });
  });
});

describe("a line's buttons sit on the row as it shows", () => {
  it("nothing is painted under them, whatever the paper: the words fade out before them", () => {
    for (const [src, hand] of [[row, "--row-acts"], [idea, "--idea-acts"]] as const) {
      const acts = src.slice(src.indexOf("\n  .acts {"), src.indexOf("}", src.indexOf("\n  .acts {")));
      expect(acts).not.toMatch(/background/);
      expect(src).toMatch(new RegExp(`--words-cut: var\\(${hand}, 0\\);`));
      expect(src).toMatch(/mask:\s+linear-gradient\(to right, #000 calc\(100% - var\(--cut\) - 14px\)/);
    }
    const act = row.slice(row.indexOf("\n  .act {"), row.indexOf("}", row.indexOf("\n  .act {")));
    expect(act).toMatch(/background: transparent;/);
    // (Only a line pointed at, its menu open or the keyboard on its buttons is masked.)
    expect(row).toMatch(/class:cut=\{cut > 0\}/);
  });
});

describe("words kept for a field (keptWords.ts)", () => {
  it("are written down, and back after Dobo is opened again; a tour's sample line's aren't", () => {
    let disk: unknown = null;
    openKept(null, (v) => (disk = structuredClone(v)));
    keepStep(7, "half a st");
    keepStep(7, "ep");
    keepStep(-3, "a sample's");
    keepWords(2, "a line", "idea");
    expect(disk).toEqual({ notes: { 2: { text: "a line", kind: "idea" } }, steps: { 7: "half a st ep" } });
    openKept(JSON.parse(JSON.stringify(disk)), (v) => (disk = v));
    expect(keptWords(2)).toEqual({ text: "a line", kind: "idea" });
    expect(takeStep(7)).toBe("half a st ep");
    expect(takeStep(7)).toBe("");
    expect(disk).toEqual({ notes: { 2: { text: "a line", kind: "idea" } }, steps: {} });
    // (Its words stay on disk while its field is open, and go with a line deleted for good.)
    keepStep(7, "again");
    expect(keptStep(7)).toBe("again");
    expect(takeStep(7, "other words kept since")).toBe("");
    expect(disk).toMatchObject({ steps: { 7: "again" } });
    openKept(JSON.parse(JSON.stringify(disk)), (v) => (disk = v), { note: (id) => id === 2, task: () => false });
    expect(disk).toEqual({ notes: { 2: { text: "a line", kind: "idea" } }, steps: {} });
    for (const odd of ["x", 3, { notes: { 1: 5 }, steps: { 2: {} } }, []]) expect(() => openKept(odd, () => {})).not.toThrow();
    expect(keptWords(1)).toBeNull();
  });
});

it("a field is closed at once with no button down (a press: once it is up, in the browser's run)", () => {
  const f = vi.fn();
  afterPress(f);
  expect(f).toHaveBeenCalledOnce();
});

describe("a step added right after the one edited", () => {
  it("goes between that step and the next, as they are sorted", async () => {
    const { stepSortBefore, stepAfterBySort } = await import("./noteAdd");
    const steps = [
      { id: 1, sort: 0 },
      { id: 2, sort: 1 },
      { id: 3, sort: 2 },
    ];
    expect(stepSortBefore(steps, 2)).toBe(0.5);
    expect(stepSortBefore(steps, 1)).toBe(-1);
    expect(stepSortBefore([...steps, { id: 4, sort: 0.5 }], 2)).toBe(0.75);
    expect(stepSortBefore(steps, 9)).toBeNull();
    // (No room: the same place, or halved too often.)
    expect(stepSortBefore([{ id: 1, sort: 1 }, { id: 2, sort: 1 }], 2)).toBe("tight");
    expect(stepSortBefore([{ id: 1, sort: 1 }, { id: 2, sort: 1 + 1e-7 }], 2)).toBe("tight");
    // (The one after, as saved, whatever order they show in.)
    expect(stepAfterBySort([{ id: 5, sort: 3 }, { id: 1, sort: 0 }, { id: 2, sort: 1 }], 2)).toBe(5);
    expect(stepAfterBySort(steps, 3)).toBeNull();
  });
});
