// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The page beside, kept for each board (`board_sheet`): out or not, how wide; shown only once the
// page holds something; and the board asked for again under a note's page keeps its side.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { page } from "./page.svelte";
import { wallUi } from "./wallUi.svelte";

let s: Awaited<ReturnType<typeof testStore>>["store"];
let besideUi: typeof import("./beside.svelte").besideUi;
beforeAll(async () => {
  ({ store: s } = await testStore("?vault=sample"));
  ({ besideUi } = await import("./beside.svelte"));
  page.configure({ refuse: (n) => s.inboxIds.has(n), ownNote: (p) => s.thingOfPlace(p)?.note_id ?? null });
});
const board = (name: string) => s.places.find((p) => p.name === name)!.id;
beforeEach(async () => {
  await s.setSetting("board_sheet", {});
  besideUi.room = 1440;
});
afterEach(async () => {
  await besideUi.save();
  await page.leave();
  besideUi.room = 0;
});

describe("the page beside a board", () => {
  it("scrolled, then given the whole place at once: kept where it is before the whole one is asked for", async () => {
    const raw = import.meta.glob<string>(["/src/App.svelte", "/src/components/page/PagePaper.svelte", "/src/components/page/Sheet.svelte"], { query: "?raw", import: "default", eager: true });
    const app = raw["/src/App.svelte"];
    const at = app.indexOf("remember: () => {");
    expect(app.slice(at, app.indexOf("beforePage = {", at))).toContain("besideUi.hands?.keep();");
    expect(raw["/src/components/page/Sheet.svelte"]).toContain("keep: () => paper?.keepSoon(),");
    expect(raw["/src/components/page/PagePaper.svelte"]).toMatch(/export function keepSoon\(\) \{\s*if \(scrollRest === undefined\) return;\s*clearTimeout\(scrollRest\);\s*keepRested\(\);/);
  });
  it("is kept for each board, out or not and how wide; an odd value reads as tucked", async () => {
    const [web, photos] = [board("Website"), board("Photos")];
    expect(besideUi.isOut(web)).toBe(false);
    await besideUi.keep(web, { out: true, w: 610 });
    expect(s.settings.board_sheet).toEqual({ [web]: { out: true, w: 610 } });
    expect([besideUi.isOut(web), besideUi.isOut(photos), besideUi.widthOf(web)]).toEqual([true, false, 610]);
    await besideUi.keep(web, { out: false });
    expect(besideUi.widthOf(web)).toBe(610);
    await s.setSetting("board_sheet", { [web]: "out", [photos]: { out: 1, w: "wide" } });
    expect([besideUi.isOut(web), besideUi.isOut(photos), besideUi.widthOf(photos)]).toEqual([false, false, 532]);
  });
  it("shows at once, and is saved once the sheet has landed (or at once as Dobo hides), as it is then", async () => {
    const web = board("Website");
    const set = vi.spyOn(s.backend, "setSetting");
    const saves = () => set.mock.calls.filter(([k]) => k === "board_sheet").map(([, v]) => v);
    await besideUi.keep(web, { out: true, w: 600 });
    expect([besideUi.isOut(web), saves().length]).toEqual([true, 0]);
    await besideUi.keep(web, { out: false });
    await besideUi.save();
    expect(saves()).toEqual([{ [web]: { out: false, w: 600 } }]);
    // (Nothing waits any more.)
    await besideUi.save();
    expect(saves().length).toBe(1);
    set.mockRestore();
  });
  it("knows a width pulled into the board's last column by hand; an older Dobo's \"shown\" mark is let go", async () => {
    const web = board("Website");
    besideUi.room = 848;
    await besideUi.keep(web, { out: true, w: 520 });
    expect(besideUi.shownAt(web)).toBe(520);
    besideUi.room = 1440;
    await besideUi.keep(web, { out: true, w: 700 });
    besideUi.room = 848;
    expect(besideUi.shownAt(web)).toBe(448);
    // (Its edge once slid out by itself, marked "shown"; the page beside's tour does it now.)
    s.settings.board_sheet = { ...(s.settings.board_sheet as object), shown: true };
    await besideUi.keep(web, { out: false });
    expect(s.settings.board_sheet).not.toHaveProperty("shown");
    expect("hinted" in besideUi || "hint" in besideUi).toBe(false);
  });
  it("leaves the Wall's tools their room, whatever the hand took on the columns", async () => {
    const web = board("Website");
    besideUi.room = 848;
    await besideUi.keep(web, { out: true, w: 520 });
    expect([besideUi.shownAt(web), besideUi.most]).toEqual([520, 534]);
    wallUi.on = String(web);
    expect([besideUi.shownAt(web), besideUi.most]).toEqual([448, 448]);
    wallUi.on = null;
    expect(besideUi.shownAt(web)).toBe(520);
  });
  it("forgets boards that are gone for good, never one it still has", async () => {
    const web = board("Website");
    await s.setSetting("board_sheet", { "99999": { out: true, w: 500 }, [web]: { out: true, w: 500 } });
    await besideUi.keep(board("Photos"), { out: true });
    expect(Object.keys(s.settings.board_sheet as object).sort()).toEqual([String(board("Photos")), String(web)].sort());
  });
  const bare = () => s.places.find((p) => p.kind === "board" && !s.thingOfPlace(p.id)?.note_id)!.id;
  it("can come out on any board the person made, where there is room; its edge waits only once it holds something", () => {
    const web = board("Website");
    expect([besideUi.can(web), besideUi.shows(web), besideUi.tuckOf(web)]).toEqual([true, true, 20]);
    besideUi.room = 420;
    expect([besideUi.can(web), besideUi.shows(web)]).toEqual([false, false]);
    besideUi.room = 1440;
    expect([besideUi.can(bare()), besideUi.shows(bare()), besideUi.tuckOf(bare())]).toEqual([true, false, 0]);
    // (A main board, All: none. A folder: none.)
    expect([besideUi.can(null), besideUi.shows(null)]).toEqual([false, false]);
    expect(besideUi.can(s.places.find((p) => p.kind === "folder")!.id)).toBe(false);
  });
  it("holding nothing: out and away again, and nothing of it is kept", async () => {
    const none = bare();
    const [sheet, notes, pages] = [JSON.stringify(s.settings.board_sheet ?? null), s.notes.length, s.pages.length];
    besideUi.toggle(none);
    expect([besideUi.isOut(none), besideUi.shows(none), besideUi.opening]).toEqual([true, true, none]);
    besideUi.toggle(none);
    // (There until it has slid off, then gone.)
    expect([besideUi.isOut(none), besideUi.shows(none), besideUi.opening]).toEqual([false, true, null]);
    besideUi.letGo(none);
    expect(besideUi.shows(none)).toBe(false);
    // (Its board left while it is out: gone too. Let go of only once it is away.)
    besideUi.toggle(none);
    besideUi.letGo(none);
    expect(besideUi.shows(none)).toBe(true);
    besideUi.left(none);
    expect(besideUi.isOut(none)).toBe(true);
    besideUi.left(board("Website"));
    expect([besideUi.isOut(none), besideUi.shows(none)]).toEqual([false, false]);
    await besideUi.save();
    expect([JSON.stringify(s.settings.board_sheet ?? null), s.notes.length, s.pages.length]).toEqual([sheet, notes, pages]);
  });
  it("its first words in, that it is out is kept from then on; a page that holds something is never waited for by the keyboard", async () => {
    const none = bare();
    besideUi.toggle(none);
    await s.placeLine(none, "A first task", "task");
    expect([besideUi.isOut(none), besideUi.tuckOf(none)]).toEqual([true, 20]);
    besideUi.hold(none);
    expect((s.settings.board_sheet as Record<string, unknown>)[none]).toEqual({ out: true });
    besideUi.left(board("Website"));
    expect(besideUi.isOut(none)).toBe(true);
    besideUi.toggle(none);
    besideUi.toggle(none);
    expect(besideUi.opening).toBe(null);
  });
});

describe("the board already open, asked for again (the tree, the path)", () => {
  it("under a note's page, its Page side is there again; another board leaves it", async () => {
    const web = board("Website");
    await s.setView("work");
    await s.goToPlace(web);
    await page.openBoard(web);
    const note = s.boardNotes[0].id;
    await page.openPage(note, "menu");
    expect(page.place).toBeNull();
    s.goPlace(web);
    expect([page.open, page.place, page.side]).toEqual([true, web, web]);
    s.goPlace(board("Photos"));
    expect([page.open, page.side]).toEqual([false, null]);
  });
  it("never keeps the page of another board: one just made a note again, the board behind it already open", async () => {
    await s.setView("work");
    await s.goToPlace(board("Website"));
    await page.openBoard(board("Photos"));
    s.goPlace(board("Website"));
    expect([page.open, page.side]).toEqual([false, null]);
  });
});
