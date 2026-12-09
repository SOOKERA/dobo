// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Smoothness round (integrator, G7's note): the note sizes at the board's corner step aside while a
// menu over the board is open, said by a count the menus hold instead of `.under:has(.menu-open)`
// (which had each restyle of the corner look through the whole board).
import { describe, expect, it } from "vitest";
import { asideCorner, cornerAside, holdCorner } from "./cornerAside.svelte";

const onBoard = { closest: (s: string) => (s === ".under" ? {} : null) } as unknown as Element;
const elsewhere = { closest: () => null } as unknown as Element;

describe("the corner steps aside while a menu over the board is open", () => {
  it("counts menus on the board only, each let go once", () => {
    expect(cornerAside.on).toBe(false);
    const a = holdCorner(onBoard);
    const b = asideCorner(onBoard);
    expect(cornerAside.on).toBe(true);
    a();
    a();
    expect(cornerAside.on).toBe(true);
    b.destroy();
    expect(cornerAside.on).toBe(false);
    holdCorner(elsewhere);
    holdCorner(undefined);
    expect(cornerAside.on).toBe(false);
  });

  const raw = import.meta.glob<string>(
    [
      "/src/components/SizeControl.svelte",
      "/src/components/Board.svelte",
      "/src/components/ItemRow.svelte",
      "/src/components/WhenCard.svelte",
      "/src/components/calendar/CalendarBar.svelte",
      "/src/components/calendar/FilterMenu.svelte",
      "/src/components/calendar/ShowMenu.svelte",
    ],
    { query: "?raw", import: "default", eager: true },
  );
  it("the corner reads the count, never the whole board", () => {
    const sc = raw["/src/components/SizeControl.svelte"];
    expect(sc).toMatch(/class:aside=\{cornerAside\.on\}/);
    expect(sc.replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/:has\(/);
  });
  it("every menu that said `menu-open` on the board holds it", () => {
    expect(raw["/src/components/Board.svelte"]).toMatch(/if \(menuFor != null\) return holdCorner\(boardEl\);/);
    expect(raw["/src/components/ItemRow.svelte"]).toMatch(/if \(menuOpen \|\| cardOpen != null\) return holdCorner\(rowEl\);/);
    for (const f of ["WhenCard.svelte", "calendar/CalendarBar.svelte", "calendar/FilterMenu.svelte", "calendar/ShowMenu.svelte"])
      expect(raw[`/src/components/${f}`], f).toMatch(/class="(pop|card) menu-open"\s+use:asideCorner/);
  });
});

describe("holding the corner from an effect (the browser's runtime)", () => {
  it("never wakes the effect that holds it", async () => {
    const { clientModule } = await import("./testClient");
    const src = import.meta.glob<string>("/src/lib/cornerAside.svelte.ts", { query: "?raw", import: "default", eager: true })["/src/lib/cornerAside.svelte.ts"];
    const { mod, $ } = await clientModule<typeof import("./cornerAside.svelte")>(src, "cornerAside.svelte.ts");
    let runs = 0;
    const stop = $.effect_root(() => {
      $.user_effect(() => {
        runs++;
        return mod.holdCorner(onBoard);
      });
    });
    $.flush();
    expect(runs).toBe(1);
    expect(mod.cornerAside.on).toBe(true);
    stop();
    expect(mod.cornerAside.on).toBe(false);
  });
});
