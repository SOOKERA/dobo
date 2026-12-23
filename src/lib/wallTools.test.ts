// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// W7: each of a picture's tools, as the Wall's bar writes it (wallCrop's geometry through
// `wall.setStyle`), is ONE Undo step, and its Undo and Redo put the picture back exactly; Alt +
// drag's copy, the bar in the Wall's markup, the free turn on Shift + a corner, the outline above
// the rest, and every word the bar shows in French.
import { beforeAll, describe, expect, it } from "vitest";
import { testStore } from "./testStore";
import { isKey, tIn, type Key } from "./i18n.svelte";
import { actualSpot, alignTo, cropEnd, cropStart, flipSeen, quarterTurn, resetSpot, shelfPack, spotAt, turnedBox, uncropSpot } from "./wallCrop";
import { pictureLook } from "./wallStyle";
import type { WallItem, WallSpot } from "./types";

// (The store's own, written here: wall.svelte.ts is loaded only once the test store is made.)
const spotOf = (r: WallSpot): WallSpot => ({ x: r.x, y: r.y, w: r.w, h: r.h, rotation: r.rotation });
const raw = import.meta.glob<string>(["/src/components/wall/*.svelte"], { query: "?raw", import: "default", eager: true });
const src = (p: string) => raw[p] ?? "";

describe("a picture's tools, each ONE step, its Undo and Redo exact", () => {
  let wall: typeof import("./wall.svelte").wall;
  let s: Awaited<ReturnType<typeof testStore>>;
  let board: string;
  beforeAll(async () => {
    s = await testStore("?wall=sample");
    ({ wall } = await import("./wall.svelte"));
    board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
  });
  const pictures = () => wall.itemsOf(board).filter((r) => r.kind === "picture");
  const row = (id: string) => wall.byId.get(id)!;
  const look = (r: WallItem) => ({ x: r.x, y: r.y, w: r.w, h: r.h, rotation: r.rotation, style: r.style });
  /** A tool's step: written, then undone (as it was), then redone (as it was made), then undone. */
  async function oneStep(ids: string[], label: string, write: () => Promise<boolean>) {
    const before = ids.map((id) => look(row(id)));
    expect(await write(), label).toBe(true);
    const after = ids.map((id) => look(row(id)));
    expect(after, label).not.toEqual(before);
    expect(await s.store.history.undo()).toBe(label);
    expect(ids.map((id) => look(row(id))), label).toEqual(before);
    expect(await s.store.history.redo()).toBe(label);
    expect(ids.map((id) => look(row(id))), label).toEqual(after);
    expect(await s.store.history.undo()).toBe(label);
    return after;
  }

  it("actual size: the file's own pixels, its middle kept", async () => {
    const p = pictures()[0];
    const [after] = await oneStep([p.id], "Set to actual size", () => wall.setStyle("actual", [{ id: p.id, spot: actualSpot(spotOf(p), { w: p.px_w!, h: p.px_h! }, null) }]));
    expect([after.w, after.h]).toEqual([p.px_w, p.px_h]);
    expect(after.x + after.w / 2).toBeCloseTo(p.x + p.w / 2, 6);
  });

  it("a quarter turn, and a free one", async () => {
    const p = pictures()[1];
    const [a] = await oneStep([p.id], "Rotated", () => wall.setStyle("rotate", [{ id: p.id, spot: { rotation: quarterTurn(p.rotation) } }]));
    expect(a.rotation).toBe(90);
    const [b] = await oneStep([p.id], "Rotated", () => wall.setStyle("rotate", [{ id: p.id, spot: { rotation: 22.5 } }]));
    expect([b.x, b.y, b.w, b.h]).toEqual([p.x, p.y, p.w, p.h]);
  });

  it("a flip as seen, on a turned picture: its flip and its turn in ONE step", async () => {
    const p = pictures()[2];
    await wall.setStyle("rotate", [{ id: p.id, spot: { rotation: 30 } }]);
    const r = row(p.id);
    const f = flipSeen(pictureLook(r.style), r.rotation, "x");
    const [after] = await oneStep([p.id], "Flipped", () => wall.setStyle("flip", [{ id: p.id, style: { flip_x: f.flip_x || null, flip_y: f.flip_y || null }, spot: { rotation: f.rotation } }]));
    expect(after.rotation).toBe(-30);
    expect(after.style.flip_x).toBe(true);
    await s.store.history.undo();
    expect(row(p.id).rotation).toBe(0);
  });

  it("a crop (the original kept), the whole picture back, both undone exactly", async () => {
    const p = pictures()[3];
    const l = pictureLook(p.style);
    const f = cropStart(p, l.crop, l);
    const out = cropEnd(spotOf(p), { full: f.full, rect: { x: 10, y: 5, w: p.w / 2, h: p.h / 2 } }, l);
    const [after] = await oneStep([p.id], "Cropped", () => wall.setStyle("crop", [{ id: p.id, style: { crop: out.crop }, spot: out.spot }]));
    expect(after.style.crop).toEqual(out.crop);
    expect(row(p.id).path).toBe(p.path);
    await wall.setStyle("crop", [{ id: p.id, style: { crop: out.crop }, spot: out.spot }]);
    const c = row(p.id);
    const [whole] = await oneStep([p.id], "Whole picture back", () => wall.setStyle("uncrop", [{ id: p.id, style: { crop: null }, spot: uncropSpot(spotOf(c), pictureLook(c.style).crop, pictureLook(c.style)) }]));
    expect("crop" in whole.style).toBe(false);
    expect(whole.w).toBe(p.w);
    expect(whole.x).toBe(p.x);
    expect(await s.store.history.undo()).toBe("Cropped");
    expect(look(row(p.id))).toEqual(look(p));
  });

  it("greys, colour back and see-through", async () => {
    const p = pictures()[4];
    await oneStep([p.id], "Made grey", () => wall.setStyle("grey", [{ id: p.id, style: { grey: true } }]));
    await wall.setStyle("grey", [{ id: p.id, style: { grey: true } }]);
    await oneStep([p.id], "Back in colour", () => wall.setStyle("colour", [{ id: p.id, style: { grey: null } }]));
    await s.store.history.undo();
    const [st] = await oneStep([p.id], "See-through changed", () => wall.setStyle("see-through", [{ id: p.id, style: { opacity: 0.4 } }]));
    expect(st.style.opacity).toBe(0.4);
  });

  it("reset: every look taken out, upright, its own shape", async () => {
    const p = pictures()[5];
    await wall.setStyle("flip", [{ id: p.id, style: { flip_x: true, grey: true, opacity: 0.5, crop: { x: 0, y: 0, w: 0.5, h: 1 } }, spot: { rotation: 45, w: p.w / 2 } }]);
    const r = row(p.id);
    const [after] = await oneStep([p.id], "Picture reset", () =>
      wall.setStyle("reset", [{ id: p.id, style: { flip_x: null, flip_y: null, crop: null, grey: null, opacity: null }, spot: resetSpot(spotOf(r), pictureLook(r.style).crop, { w: r.px_w!, h: r.px_h! }) }]),
    );
    expect(after.rotation).toBe(0);
    expect(after.style).toEqual(p.style);
    expect(after.w / after.h).toBeCloseTo(p.px_w! / p.px_h!, 6);
    await s.store.history.undo();
    expect(look(row(p.id))).toEqual(look(p));
  });

  it("pack and align: the selection moved as ONE step, a turned picture by its upright box", async () => {
    const list = pictures().slice(0, 4);
    await wall.setStyle("rotate", [{ id: list[0].id, spot: { rotation: 90 } }]);
    const things = list.map((r) => {
      const now = row(r.id);
      return { id: r.id, row: now, box: turnedBox(now, now.rotation) };
    });
    const write = (to: Map<string, { x: number; y: number }>, tool: "pack" | "align") =>
      wall.setStyle(
        tool,
        things.map(({ id, row: r }) => {
          const s2 = spotAt(spotOf(r), r.rotation, to.get(id)!);
          return { id, spot: { x: Math.round(s2.x), y: Math.round(s2.y) } };
        }),
      );
    const packed = await oneStep(
      list.map((r) => r.id),
      "Packed",
      () => write(shelfPack(things), "pack"),
    );
    // (The turned one's upright box landed where the packing put it.)
    const pk = shelfPack(things).get(list[0].id)!;
    const tb = turnedBox({ ...packed[0] }, 90);
    expect(Math.abs(tb.x - pk.x)).toBeLessThanOrEqual(0.5);
    const aligned = await oneStep(
      list.map((r) => r.id),
      "Aligned",
      () => write(alignTo(things, "top"), "align"),
    );
    const tops = aligned.map((a, i) => turnedBox(a, list[i].id === list[0].id ? 90 : 0).y);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(0.5);
    await s.store.history.undo();
  });

  it("Alt + drag: a copy of each picture carried, the same file, ONE step", async () => {
    const two = pictures().slice(0, 2).map((r) => r.id);
    const n = pictures().length;
    const made = await wall.copy(two, 120, 80, "drag");
    expect(made.length).toBe(2);
    expect(made.map((r) => r.path).sort()).toEqual(two.map((id) => row(id).path).sort());
    expect(pictures().length).toBe(n + 2);
    expect(await s.store.history.undo()).toBe("Copy made");
    expect(pictures().length).toBe(n);
  });
});

describe("the bar and the gestures in the Wall", () => {
  const view = src("/src/components/wall/WallView.svelte");
  const pic = src("/src/components/wall/WallPicture.svelte");
  const bar = src("/src/components/wall/PictureBar.svelte");
  it("the bar drawn over the stage at 100 %, never in a picture (never under the zoom, never covered)", () => {
    expect(view).toMatch(/<div class="pic-bar"[^\n]*data-wall-bar[^\n]*>\s*<PictureBar /);
    expect(pic).not.toMatch(/<PictureBar|barShows/);
    // (It waits while things move by hand, and the walk goes into it from its picture.)
    expect(view).toMatch(/if \(!list\.length \|\| !barOn \|\| busy \|\|/);
    // (As it goes, it is drawn where it was: its way out never reads a bar gone. W7.)
    expect(view).toMatch(/let barPlace = \$derived\(picBar \? \(barLast = picBar\) : barLast\);/);
    expect(view).not.toMatch(/picBar\.(at|below)/);
    expect(view).toMatch(/by > 0 && isStop\(a\) && k\?\.kind === "thing" && picBar/);
    expect(bar).toMatch(/role="toolbar"/);
  });
  it("a picture turns about its middle in its box; its outline over the rest, turned the same", () => {
    expect(pic).toMatch(/<div class="turn"[^\n]*style:transform=\{row\.rotation \? `rotate\(\$\{row\.rotation\}deg\)` : null\}/);
    expect(view).toMatch(/<div class="sel-turn" style:transform=\{r\.rotation \? `rotate\(\$\{r\.rotation\}deg\)` : null\}>/);
    // (Shift + a corner turns it; Alt as it goes, sized freely; Alt + drag on a picture copies.)
    expect(view).toMatch(/if \(e\.shiftKey\) return turnGrab\(e, id\);/);
    expect(view).toMatch(/free: ev\.altKey/);
    expect(view).toMatch(/const copying = e\.altKey && !isNote\(id\) && wall\.byId\.get\(id\)\?\.kind === "picture";/);
    expect(view).toMatch(/const alone = e\.altKey && !copying;/);
  });
});

describe("the bar's words", () => {
  it("every one in French, no word left in English", () => {
    const keys: Key[] = [
      "Picture tools",
      "Actual size",
      "Rotate a quarter turn",
      "Shift + drag a corner to turn it freely",
      "Flip left to right",
      "Flip upside down",
      "Crop",
      "Drag its edges to crop it. Enter keeps it, Esc leaves it as it was.",
      "Show the whole picture",
      "Grey",
      "See-through",
      "Open in the Viewer",
      "More tools",
      "Pack the selection",
      "Align",
      "Align left",
      "Align right",
      "Align top",
      "Align bottom",
      "Reset the picture",
      "Alt + drag to copy",
      "Cropped. The original is kept",
    ];
    for (const k of keys) {
      expect(isKey(k), k).toBe(true);
      expect(tIn("fr", k), k).not.toBe(k);
    }
    expect(tIn("fr", "See-through: {n}%", { n: 35 }).replace(/[  ]/g, " ")).toBe("Transparence : 35 %");
  });
});
