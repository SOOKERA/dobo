// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The board's rules from the whole-app audit's fix round (fixer C): a step stays a step (board M1),
// Delete on a task with steps leaves the keyboard on the line after them (board M3).
import { beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";

let K: typeof import("./keys");
let st: Awaited<ReturnType<typeof testStore>>["store"];
beforeAll(async () => {
  st = (await testStore("?boards=sample")).store;
  K = await import("./keys");
});

const key = (k: string) => ({ key: k, code: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false }) as KeyboardEvent;
/** Just enough of a page: the keyboard nowhere (the board's own keys), nothing measured. */
function page() {
  const body = { tagName: "BODY" };
  vi.stubGlobal("document", { activeElement: body, body, documentElement: {}, hasFocus: () => true, querySelector: () => null, querySelectorAll: () => [] });
}
const SOURCES = import.meta.glob<string>("/src/components/*.svelte", { query: "?raw", import: "default", eager: true });
const src = (name: string): string => SOURCES[`/src/components/${name}`];

describe("a step stays a step (board M1)", () => {
  it("the store refuses to make a step an idea, and still makes a step saved as an idea a task", async () => {
    const step = st.items.find((i) => i.text === "List the crates to move")!;
    expect(step.parent_id).not.toBeNull();
    await st.flipKind(step);
    expect(st.items.find((i) => i.id === step.id)!.kind).toBe("task");
    // (An idea under a task, saved by the old menu: it can be made a task again.)
    (st as unknown as { replaceItem: (it: typeof step) => void }).replaceItem({ ...step, kind: "idea" });
    expect(st.items.find((i) => i.id === step.id)!.kind).toBe("idea");
    await st.flipKind(st.items.find((i) => i.id === step.id)!);
    expect(st.items.find((i) => i.id === step.id)!.kind).toBe("task");
  });
  it("the menu offers “Make it an idea” only for a line of its own, and a step's Backspace in its field doesn't flip it", () => {
    const menu = src("ItemMenu.svelte");
    expect(menu).toMatch(/\{#if item\.parent_id == null\}\s*<button\s+class="item"\s+onclick=\{\(\) => \{\s*\/\/ \(From the Calendar/);
    const row = src("ItemRow.svelte");
    expect(row).toMatch(/e\.key === "Backspace" && !nested &&/);
  });
});

describe("Delete on a task with steps (board M3)", () => {
  it("the keyboard goes to the line after its steps, not to a step gone with it", () => {
    page();
    const task = st.items.find((i) => i.text === "Migrate the Lindwick stock to Barn 2")!;
    const lines = K.linesOf(task.note_id);
    const at = lines.findIndex((l) => l.id === task.id);
    const next = lines.slice(at + 1).find((l) => l.parent_id !== task.id)!;
    expect(lines[at + 1].parent_id).toBe(task.id);
    st.focus = { note: task.note_id, item: task.id };
    expect(K.boardKey(key("Delete"))).toBe(true);
    expect(st.focus).toEqual({ note: task.note_id, item: next.id });
  });
});
