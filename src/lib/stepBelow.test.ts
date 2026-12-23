// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// "Add a step below" (owner, 2026-12-21): a task's step not done opens its task's steps' field right
// under it, from a button beside its ⋯, the first item of its menu, or Ctrl+Enter on it.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { addsBelow } from "./noteAdd";
import { askSteps, rightClick, takeSteps } from "./rightclick.svelte";
import { FRAMES } from "./wordLabels";
import { fr } from "./i18n/fr";

let K: typeof import("./keys");
let st: Awaited<ReturnType<typeof testStore>>["store"];
beforeAll(async () => {
  st = (await testStore("?boards=sample")).store;
  K = await import("./keys");
});
afterEach(() => {
  rightClick.ask = null;
  vi.unstubAllGlobals();
});

const SOURCES = import.meta.glob<string>("/src/components/**/*.svelte", { query: "?raw", import: "default", eager: true });
const src = (name: string): string => SOURCES[`/src/components/${name}`];
const key = (k: string, more: Partial<KeyboardEvent> = {}) => ({ key: k, code: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...more }) as KeyboardEvent;
function page() {
  const body = { tagName: "BODY" };
  vi.stubGlobal("document", { activeElement: body, body, documentElement: {}, hasFocus: () => true, querySelector: () => null, querySelectorAll: () => [] });
}

describe("which lines offer it (addsBelow)", () => {
  it("a task's step not done, in a row that can open its task's field", () => {
    expect(addsBelow({ parent_id: 4, done_at: null }, true)).toBe(true);
    // (Done, a task itself, or an idea's step / the Calendar: no field to open there.)
    expect(addsBelow({ parent_id: 4, done_at: 1 }, true)).toBe(false);
    expect(addsBelow({ parent_id: null, done_at: null }, true)).toBe(false);
    expect(addsBelow({ parent_id: 4, done_at: null }, false)).toBe(false);
  });
});

describe("its task's field asked for under a step (askSteps `after`)", () => {
  it("is taken by the task with the step it opens under; a task's own ask has none", () => {
    askSteps(7, 1, "", 12);
    expect(takeSteps(12)).toBeUndefined();
    expect(takeSteps(7)).toEqual({ text: "", after: 12 });
    askSteps(7, 1, "Wa");
    expect(takeSteps(7)).toEqual({ text: "Wa" });
  });
});

describe("Ctrl+Enter on a selected line", () => {
  it("on a step: its task's field right under it; on the task: where Add steps opens it", () => {
    page();
    const step = st.items.find((i) => i.text === "List the crates to move")!;
    const task = st.items.find((i) => i.id === step.parent_id)!;
    st.focus = { note: step.note_id, item: step.id };
    expect(K.boardKey(key("Enter", { ctrlKey: true }))).toBe(true);
    expect(rightClick.ask).toMatchObject({ kind: "steps", id: task.id, after: step.id });
    rightClick.ask = null;
    st.focus = { note: task.note_id, item: task.id };
    expect(K.boardKey(key("Enter", { ctrlKey: true }))).toBe(true);
    expect(rightClick.ask).toMatchObject({ kind: "steps", id: task.id });
    expect(rightClick.ask!.after).toBeUndefined();
    // (Held down, it never asks again.)
    rightClick.ask = null;
    st.focus = { note: step.note_id, item: step.id };
    K.boardKey(key("Enter", { ctrlKey: true, repeat: true }));
    expect(rightClick.ask).toBeNull();
  });
});

describe("Ctrl+Enter where the button isn't (release 1.6.0 audit S2)", () => {
  it("on a done step, or a step of a done task: the field at the end of the steps, as before", () => {
    page();
    const done = st.items.find((i) => i.parent_id != null && i.done_at != null)!;
    st.focus = { note: done.note_id, item: done.id };
    expect(K.boardKey(key("Enter", { ctrlKey: true }))).toBe(true);
    expect(rightClick.ask).toMatchObject({ kind: "steps", id: done.parent_id });
    expect(rightClick.ask!.after).toBeUndefined();
    rightClick.ask = null;
    // (A step still to do under a ticked task.)
    const step = st.items.find((i) => i.text === "List the crates to move")!;
    const task = st.items.find((i) => i.id === step.parent_id)!;
    st.items = st.items.map((i) => (i.id === task.id ? { ...i, done_at: 1 } : i));
    st.focus = { note: step.note_id, item: step.id };
    expect(K.boardKey(key("Enter", { ctrlKey: true }))).toBe(true);
    expect(rightClick.ask!.after).toBeUndefined();
    st.items = st.items.map((i) => (i.id === task.id ? { ...i, done_at: null } : i));
  });
});

describe("its button and its menu's item (ItemRow, ItemMenu)", () => {
  const row = src("ItemRow.svelte");
  const menu = src("ItemMenu.svelte");
  it("a step's button: a task's look and icon, beside its ⋯, its tip with Ctrl+Enter, the field under it", () => {
    expect(row).toMatch(/let below = \$derived\(nested && taskOpen && addsBelow\(item, !!onNextStep\)\);/);
    expect(row).toMatch(/\{:else if near && below\}<button class="act" data-tip-key="Add a step below" data-tip-keys="Ctrl\+Enter" aria-labelledby=\{framed\("Add a step below “\{name\}”", textId\)\} onmousedown=\{\(e\) => e\.preventDefault\(\)\} onclick=\{\(\) => onNextStep\?\.\(\)\}\s*><Icon name="add-steps" size=\{15\} \/>/);
    // (An idea's steps are given no `onNextStep`: no button, no item.)
    expect(src("IdeaRow.svelte")).toMatch(/<ItemRow item=\{s\} nested tint \{lined\} \/>/);
    expect(row).toMatch(/onStepBelow=\{below \? onNextStep : undefined\}/);
    // (Under a done task, as on it, neither: audit L1.)
    expect(row).toMatch(/<ItemRow item=\{s\} nested \{tint\} \{lined\} taskOpen=\{item\.done_at == null\} onNextStep=/);
    expect(row).toMatch(/openSteps\(steps\.text, steps\.after \?\? null\);/);
  });
  it("its menu's item closes the menu, then opens the field; only where it is given (not the Calendar's)", () => {
    expect(menu).toMatch(/\{#if onStepBelow && item\.parent_id != null\}\s*<button\s+class="item"\s+onclick=\{\(\) => \{\s*onClose\(\);\s*onStepBelow\(\);\s*\}\}><span>\{t\("Add a step below"\)\}<\/span>/);
    // (Above "Copy text".)
    expect(menu.indexOf('t("Add a step below")')).toBeLessThan(menu.indexOf('t("Copy text")'));
    expect(src("calendar/LineMenu.svelte")).toMatch(/<ItemMenu \{item\}/);
    expect(src("calendar/LineMenu.svelte")).not.toMatch(/onStepBelow/);
  });
  it("its words are said in French", () => {
    expect(FRAMES).toContain("Add a step below “{name}”");
    expect(fr["Add a step below"]).toBe("Ajouter une étape en dessous");
    expect(fr["Add a step below “{name}”"]).toBe("Ajouter une étape sous « {name} »");
  });
});
