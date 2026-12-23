// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A board's sides and the way back, over the preview's sample world: whether a board has a page, the
// side it opens on and the one kept; a note that is a board shown on that board, whoever asks for its
// page; a link's stops, what Back is called, and when they are forgotten; the Page side kept under a
// note's page and the Calendar, left for what is to be seen on the board.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { page } from "./page.svelte";

let s: Awaited<ReturnType<typeof testStore>>["store"];
let sides: typeof import("./sides.svelte");
let way: typeof import("./trail.svelte");
let wall: typeof import("./wall.svelte").wall;
beforeAll(async () => {
  ({ store: s } = await testStore("?vault=sample"));
  sides = await import("./sides.svelte");
  way = await import("./trail.svelte");
  ({ wall } = await import("./wall.svelte"));
  page.configure({ refuse: (n) => s.inboxIds.has(n), ownNote: (p) => s.thingOfPlace(p)?.note_id ?? null });
});
const board = (name: string) => s.places.find((p) => p.name === name)!.id;
const note = (title: string) => s.notes.find((n) => n.title === title && !s.boardOfNote(n))!.id;
/** A board with no note of its own. */
const bare = () => s.places.find((p) => p.kind === "board" && s.thingOfPlace(p.id)?.note_id == null)!.id;

beforeEach(async () => {
  way.trail.clear();
  way.trail.hands = null;
  sides.sides.asked = sides.sides.turned = null;
  await page.leave();
  page.dropped = null;
  await s.setSetting("wall_sides", {});
  await s.setView("work");
  await s.goToPlace(board("Website"));
});

describe("a board's sides", () => {
  it("has Page whatever its page holds, on every board the person made, never on a folder", async () => {
    expect([sides.pageHolds(board("Website")), sides.sides.has(board("Website"))]).toEqual([true, true]);
    const b = bare();
    expect([sides.pageHolds(b), sides.sides.has(b)]).toEqual([false, true]);
    expect(sides.sides.has(s.places.find((p) => p.kind === "folder")!.id)).toBe(false);
    await page.openBoard(b);
    expect([sides.sides.has(b), sides.sides.now]).toEqual([true, "page"]);
  });

  it("opens on the side left last, never on a page that holds nothing", async () => {
    const [web, none] = [board("Website"), bare()];
    expect(sides.opensOn(web)).toBe("columns");
    await sides.keepSide(web, "page");
    expect(sides.opensOn(web)).toBe("page");
    await sides.keepSide(web, "wall");
    expect(sides.opensOn(web)).toBe("wall");
    await sides.keepSide(web, "columns");
    expect(sides.opensOn(web)).toBe("columns");
    await sides.keepSide(none, "page");
    expect(sides.opensOn(none)).toBe("columns");
  });

  it("an empty page only looked at never becomes the side a board opens on, whatever is written beside it later", async () => {
    const none = s.places.filter((p) => p.kind === "board" && s.thingOfPlace(p.id)?.note_id == null)[1].id;
    await sides.keepSide(none, "page");
    expect(s.settings.wall_sides).toEqual({});
    sides.sideWritten(none, true);
    await s.placeLine(none, "Some plan", "task");
    sides.sideWritten(none);
    expect(sides.opensOn(none)).toBe("columns");
    expect(s.settings.wall_sides).toEqual({});
  });
  it("...but written in while its Page side shows, it is that side from then on; another side picked, that one", async () => {
    const [, , a, b] = s.places.filter((p) => p.kind === "board" && s.thingOfPlace(p.id)?.note_id == null).map((p) => p.id);
    await sides.keepSide(a, "page");
    await s.placeLine(a, "In it", "task");
    sides.sideWritten(a);
    expect(sides.opensOn(a)).toBe("page");
    await sides.keepSide(b, "page");
    await sides.keepSide(b, "columns");
    await s.placeLine(b, "Beside", "task");
    sides.sideWritten(b);
    expect(sides.opensOn(b)).toBe("columns");
    // (Told as its words come, and as it is left, once they are saved.)
    const app = Object.values(import.meta.glob<string>("/src/App.svelte", { query: "?raw", import: "default", eager: true }))[0];
    expect(app).toMatch(/const id = page\.side;\s+if \(id == null\) return;\s+if \(pageHolds\(id\)\) untrack\(\(\) => sideWritten\(id\)\);\s+return \(\) => void desk\.flush\(\)\.then\(\(\) => page\.side !== id && sideWritten\(id, true\)\);/);
  });

  it("“always their columns” holds for the page too", async () => {
    await sides.keepSide(board("Website"), "page");
    const was = vi.spyOn(wall, "openOn", "get").mockReturnValue("columns");
    expect(sides.opensOn(board("Website"))).toBe("columns");
    was.mockRestore();
  });

  it("a board's other sides kept are left as they are", async () => {
    await sides.keepSide(board("Website"), "page");
    await sides.keepSide(bare(), "wall");
    await sides.keepSide(bare(), "columns");
    expect(s.settings.wall_sides).toEqual({ [String(board("Website"))]: "page" });
  });
});

describe("a board's own page", () => {
  it("its note asked for anywhere shows the board on its Page side", async () => {
    const own = s.noteOfBoard(board("Website"))!.id;
    await s.goToPlace(board("Photos"));
    await page.openPage(own, "menu");
    expect(s.openPlace?.id).toBe(board("Website"));
    expect(sides.sides.asked).toEqual({ place: board("Website"), side: "page", scroll: 0 });
    expect(page.open).toBe(false);
  });

  it("stays the side under a note's page: Back comes to it, then leaves it", async () => {
    const web = board("Website");
    await page.openBoard(web);
    await page.openPage(note("Dune"), "menu");
    expect([page.side, page.place, sides.sides.now]).toEqual([web, null, "page"]);
    await page.back();
    expect([page.open, page.place, page.noteId, page.way]).toEqual([true, web, s.noteOfBoard(web)!.id, -1]);
    await page.back();
    expect([page.open, page.side]).toEqual([false, null]);
  });

  it("goes with what is to be seen on the board; the board asked for itself keeps it", async () => {
    const web = board("Website");
    await page.openBoard(web);
    await page.openPage(note("Dune"), "menu");
    await page.leave(true);
    expect([page.open, page.place, page.side]).toEqual([true, web, web]);
    await page.leave();
    expect([page.open, page.side, page.dropped]).toEqual([false, null, web]);
    await page.openBoard(web);
    await page.cover();
    expect([page.open, page.side]).toEqual([false, web]);
  });
});

describe("the way back", () => {
  it("is named after a link, and each stop after the one before", async () => {
    expect(way.trail.name).toBeNull();
    expect(await way.openThing({ note: note("Dune") }, "link")).toBe(true);
    expect(way.trail.name).toBe("Website");
    expect(await way.openThing({ place: board("Photos") }, "link")).toBe(true);
    expect(way.trail.name).toBe("Dune");
  });

  it("shows the stop exactly as it was left", async () => {
    const show = vi.fn(async () => {});
    way.trail.hands = { here: () => ({ scroll: 240, beside: true }), show };
    await way.openThing({ place: board("Photos") }, "link");
    expect(way.trail.back()).toBe(true);
    expect(show).toHaveBeenCalledWith({ view: "work", place: board("Website"), side: "columns", scroll: 240, beside: true, page: null, aside: false, calendar: false });
    expect(way.trail.back()).toBe(false);
  });

  it("plain elsewhere: no link, nothing kept; gone by another way, forgotten", async () => {
    await way.openThing({ note: note("Dune") }, "menu");
    expect(way.trail.name).toBeNull();
    await page.leave();
    await way.openThing({ note: note("Dune") }, "link");
    await page.leave();
    await s.goToPlace(board("Photos"));
    way.trail.arrived();
    expect([way.trail.name, way.trail.back()]).toEqual([null, false]);
  });

  it("a link to what isn't there any more leads nowhere, and keeps nothing", async () => {
    expect(await way.openThing({ address: "f".repeat(32) }, "link")).toBe(false);
    expect(way.trail.name).toBeNull();
  });
});
