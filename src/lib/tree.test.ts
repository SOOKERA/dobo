// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The tree pushing the board or over it: never pushed before the stage is measured (launch), and
// open over the board only until there's room to push again.
import { beforeAll, describe, expect, it } from "vitest";
import { testStore } from "./testStore";

let T: typeof import("./tree.svelte");
let st: Awaited<ReturnType<typeof testStore>>["store"];
beforeAll(async () => {
  st = (await testStore("?boards=sample")).store;
  T = await import("./tree.svelte");
});

describe("pushing or over the board", () => {
  it("over under 520 px of board, never before it is measured", () => {
    expect(T.overFor(0)).toBe(false);
    expect(T.overFor(420)).toBe(true);
    expect(T.overFor(T.TREE_W + T.MIN_BOARD - 1)).toBe(true);
    expect(T.overFor(T.TREE_W + T.MIN_BOARD)).toBe(false);
  });
  it("at launch (not measured yet) the remembered push waits", async () => {
    const { tree } = T;
    await st.setSetting("tree_open", true);
    tree.setRoom(0);
    expect(tree.canPush).toBe(false);
    tree.setRoom(1440);
    expect(tree.canPush).toBe(true);
    expect(tree.open).toBe(true);
    tree.setRoom(420);
    expect(tree.canPush).toBe(false);
    expect(tree.open).toBe(false);
  });
  it("open over the board is forgotten once there's room again: it never comes back by itself", () => {
    const { tree } = T;
    tree.setRoom(700);
    tree.toggle();
    expect(tree.overOpen).toBe(true);
    tree.setRoom(1440);
    expect(tree.overOpen).toBe(false);
    tree.setRoom(700);
    expect(tree.open).toBe(false);
  });
});
