// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A card's page beside its board (lib/beside.svelte.ts `openCard`; owner, 2026-12-23): when it comes there and
// when it is whole, one page at a time over the board's own, what is there again once it is put away, its width,
// the way the person prefers, and what takes it away: its place left, its note gone. (Its words: cardWords.test.ts.)
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { CARD_LEAST, CARD_ROOM, FIRST, ROOMY, landing, mostBeside, twoColumns, widthOfCard } from "./beside";
import { DOCK_PRESETS } from "./dock";
import { page } from "./page.svelte";
import { wallUi } from "./wallUi.svelte";

let s: Awaited<ReturnType<typeof testStore>>["store"];
let besideUi: typeof import("./beside.svelte").besideUi;
let things: typeof import("./things.svelte");
let way: typeof import("./trail.svelte");
beforeAll(async () => {
  ({ store: s } = await testStore("?vault=sample"));
  ({ besideUi } = await import("./beside.svelte"));
  things = await import("./things.svelte");
  way = await import("./trail.svelte");
  page.configure({ refuse: (n) => s.inboxIds.has(n) || !s.notes.some((x) => x.id === n), ownNote: (p) => s.thingOfPlace(p)?.note_id ?? null });
});
/** A board whose page holds something, its cards that aren't boards themselves; and one with no page. */
let made: number;
let cards: number[];
let bare: number;
const plain = () => s.boardNotes.filter((n) => !s.boardOfNote(n)).map((n) => n.id);
beforeEach(async () => {
  await s.setSetting("board_sheet", {});
  await s.setSetting("card_page", {});
  await s.setView("work");
  const { pageHolds } = await import("./sides.svelte");
  const boards = s.places.filter((p) => p.kind === "board" && p.space === "work");
  for (const b of boards) {
    await s.goToPlace(b.id);
    if (pageHolds(b.id) && plain().length > 1) made = b.id;
  }
  bare = s.places.find((p) => p.kind === "board" && !s.thingOfPlace(p.id)?.note_id)!.id;
  s.goPlace(null);
  cards = plain();
  expect(cards.length).toBeGreaterThan(1);
  besideUi.room = 1400;
});
afterEach(async () => {
  await page.closeAside();
  await page.leave();
  besideUi.left(null);
  besideUi.staying = besideUi.opening = null;
  await besideUi.save();
  besideUi.room = 0;
  wallUi.on = null;
  way.trail.clear();
});

describe("where there is room for it", () => {
  it("the panel at Wide and more, any window as wide; whole under that", () => {
    const by = Object.fromEntries(DOCK_PRESETS.map(([w, name]) => [name, w >= CARD_ROOM]));
    expect(by).toEqual({ Narrow: false, Medium: false, Wide: true, Wider: true, Widest: true });
    for (const [room, beside] of [[720, false], [CARD_ROOM - 1, false], [CARD_ROOM, true], [1920, true]] as const) {
      besideUi.room = room;
      things.openHere(cards[0], "mark", "page");
      expect([page.aside, page.open], `${room}`).toEqual(beside ? [cards[0], false] : [null, true]);
      void page.closeAside();
      void page.leave();
    }
  });
  it("the panel at Wide: one column of 400, the page 480, as beside a Wall; with small notes, two columns still", () => {
    const at = (zoom: number, stage = 880, wall = false) => widthOfCard(undefined, stage, { zoom, wall });
    expect([at(1), at(1.15), at(1, 880, true)]).toEqual([480, 480, 480]);
    expect(at(0.88)).toBe(371);
    expect(880 - at(0.88)).toBeGreaterThanOrEqual(twoColumns(0.88));
    // (Pulled by hand, as pulled: narrower or wider, there and after.)
    expect(widthOfCard(400, 880, { zoom: 1, wall: false })).toBe(400);
    expect(widthOfCard(560, 880, { zoom: 1, wall: false, tight: true })).toBe(560);
    expect(landing({ x: 372, v: 0, out: true, w: 480, most: mostBeside(880), stage: 880, least: CARD_LEAST })).toEqual({ to: "out", w: 372 });
  });
  it("the board keeps two columns where the page has its least width besides, and always its bar", () => {
    for (const zoom of [0.88, 1, 1.15])
      for (const [stage] of DOCK_PRESETS.filter(([w]) => w >= CARD_ROOM)) {
        const w = widthOfCard(undefined, stage, { zoom, wall: false });
        expect(w).toBeGreaterThanOrEqual(CARD_LEAST);
        expect(w).toBeLessThanOrEqual(FIRST);
        expect(stage - w, `${stage} at ${zoom}`).toBeGreaterThanOrEqual(ROOMY);
        if (stage - CARD_LEAST >= twoColumns(zoom)) expect(stage - w).toBeGreaterThanOrEqual(twoColumns(zoom));
      }
    // (Pulled wider by hand: the board's last column stays.)
    expect(widthOfCard(900, 1120, { zoom: 1, wall: false, tight: true })).toBe(mostBeside(1120));
    expect(widthOfCard(900, 1120, { zoom: 1, wall: true, tight: true })).toBe(1120 - ROOMY);
  });
  it("on Work, All and any board; never over the Calendar, nor from what opens a page elsewhere", () => {
    for (const go of [() => s.goPlace(null), () => s.goPlace(made)]) {
      go();
      expect(besideUi.takes).toBe(true);
    }
    s.openCalendar();
    expect(besideUi.takes).toBe(false);
    s.closeCalendar();
    things.openCard(cards[0], "menu");
    expect([page.open, page.aside]).toEqual([true, null]);
  });
});

describe("one page there at a time", () => {
  it("another card's takes its place; the same one asked again is put away", () => {
    things.openHere(cards[0], "mark", "page", true);
    expect([page.aside, besideUi.outNow("main"), besideUi.shows("main"), besideUi.opening]).toEqual([cards[0], true, true, "main"]);
    things.openHere(cards[1], "mark", "page", true);
    expect(page.aside).toBe(cards[1]);
    things.openHere(cards[1], "mark", "page", true);
    expect(page.aside).toBeNull();
    // (The sheet stays until it has slid off, then there is none on Work.)
    expect(besideUi.shows("main")).toBe(true);
    besideUi.letGo("main");
    expect(besideUi.shows("main")).toBe(false);
    // ("Open as a page" in its menu never puts it away.)
    things.openHere(cards[0], "menu", "page");
    things.openHere(cards[0], "menu", "page");
    expect(page.aside).toBe(cards[0]);
  });
  it("over the board's own page, tucked or out: as it was once the card's is put away", async () => {
    await s.goToPlace(made);
    const [card] = plain();
    for (const out of [false, true]) {
      await besideUi.keep(made, { out, w: 610 });
      const width = besideUi.shownAt(made);
      things.openHere(card, "mark", "page");
      expect([besideUi.outNow(made), besideUi.isOut(made)]).toEqual([true, out]);
      // (The sheet stays as it is: no jump of its width.)
      if (out) expect(besideUi.widthNow(made)).toBe(width);
      await page.closeAside();
      expect([besideUi.outNow(made), besideUi.isOut(made), besideUi.widthOf(made)]).toEqual([out, out, 610]);
    }
  });
  it("the board's own button brings its page in the place of the card's; Work has none", async () => {
    await s.goToPlace(made);
    things.openHere(plain()[0], "mark", "page");
    besideUi.toggle(made);
    expect([page.aside, besideUi.isOut(made)]).toEqual([null, true]);
    await s.goToPlace(bare);
    expect(besideUi.shows(bare)).toBe(false);
  });
  it("a card that is a board opens that board, as ever", async () => {
    await s.goToPlace(made);
    const board = s.places.find((p) => s.noteOfBoard(p.id) && p.id !== made)!;
    things.openHere(s.noteOfBoard(board.id)!.id, "mark");
    await vi.waitFor(() => expect(s.openPlace?.id).toBe(board.id));
    expect(page.aside).toBeNull();
  });
});

describe("how it opens, and how wide, are kept", () => {
  it("whole once asked so, beside again once asked so; the very sheet that is out still takes the next one", async () => {
    besideUi.whole = true;
    things.openHere(cards[0], "mark", "page");
    expect([page.open, page.aside]).toEqual([true, null]);
    await page.leave();
    besideUi.whole = false;
    things.openHere(cards[0], "mark", "page");
    expect([page.open, page.aside]).toEqual([false, cards[0]]);
    besideUi.whole = true;
    things.openHere(cards[1], "mark", "page");
    expect([page.open, page.aside]).toEqual([false, cards[1]]);
    await besideUi.save();
    expect(s.settings.card_page).toEqual({ whole: true });
  });
  it("its width by hand: the next card's, and that board's own", async () => {
    things.openHere(cards[0], "mark", "page");
    besideUi.keepWidth("main", 640);
    expect(besideUi.widthNow("main")).toBe(640);
    await s.goToPlace(made);
    things.openHere(plain()[0], "mark", "page");
    expect(besideUi.widthNow(made)).toBe(640);
    besideUi.keepWidth(made, 700);
    // (Its board's page isn't out for that.)
    expect([besideUi.isOut(made), besideUi.widthOf(made)]).toEqual([false, 700]);
    // (Wider than leaves two columns: as the hand had it.)
    besideUi.keepWidth(made, 950);
    expect(besideUi.widthNow(made)).toBe(950);
  });
  it("an odd value in the settings reads as beside, at the first width", async () => {
    for (const v of ["whole", 3, { whole: "yes", w: "wide" }, null]) {
      await s.setSetting("card_page", v);
      expect([besideUi.whole, besideUi.widthNow("main")]).toEqual([false, FIRST]);
    }
  });
});

describe("what takes it away", () => {
  it("its place left; never what only shows over it", async () => {
    things.openHere(cards[0], "mark", "page");
    await page.openPage(cards[1], "search");
    besideUi.left(besideUi.here);
    await page.leave();
    s.openCalendar();
    besideUi.left(besideUi.here);
    s.closeCalendar();
    expect(page.aside).toBe(cards[0]);
    s.goPlace(made);
    besideUi.left(besideUi.here);
    expect(page.aside).toBeNull();
  });
  it("its note deleted or gone elsewhere: saved first, then away; another note's leaving changes nothing", async () => {
    const { desk } = await import("./desk.svelte");
    const saved = vi.spyOn(desk, "flush");
    things.openHere(cards[0], "mark", "page");
    await page.leaveThese((n) => n === cards[1]);
    expect([page.aside, saved.mock.calls.length]).toEqual([cards[0], 0]);
    await page.leaveThese((n) => n === cards[0]);
    expect([page.aside, saved.mock.calls.length > 0]).toEqual([null, true]);
    saved.mockRestore();
  });
  it("a backup put back: away without a word saved into the notes put back", async () => {
    const { desk } = await import("./desk.svelte");
    things.openHere(cards[0], "mark", "page");
    const saved = vi.spyOn(desk, "flush");
    page.closeUnsaved();
    expect([page.aside, saved.mock.calls.length]).toEqual([null, 0]);
    saved.mockRestore();
    desk.again();
  });
  it("whole, it is beside no more, and the other way round: one place at a time, nothing saved in between", async () => {
    const { desk } = await import("./desk.svelte");
    things.openHere(cards[0], "mark", "page");
    await page.openPage(cards[0], "beside");
    const saved = vi.spyOn(desk, "flush");
    page.asideGone();
    expect([page.open, page.noteId, page.aside, page.showing]).toEqual([true, cards[0], null, cards[0]]);
    page.openAside(cards[0], "work|");
    page.wholeGone();
    expect([page.open, page.aside, page.showing]).toEqual([false, cards[0], cards[0]]);
    // (What is typed on the way waits for the one coming: a save here would put it at the page's end.)
    expect(saved).not.toHaveBeenCalled();
    saved.mockRestore();
    // (Another page over it: neither goes for the other.)
    await page.openPage(cards[1], "search");
    page.asideGone();
    page.wholeGone();
    expect([page.open, page.aside]).toEqual([true, cards[0]]);
  });
});

describe("links and the way back", () => {
  it("one followed in it opens there; back and forward again, there too", async () => {
    besideUi.whole = true;
    page.openAside(cards[0], "work|");
    besideUi.staying = "main";
    way.trail.arrived();
    besideUi.pressed = true;
    expect(await way.openThing({ note: cards[1] }, "link")).toBe(true);
    besideUi.pressed = false;
    expect([page.aside, page.open]).toEqual([cards[1], false]);
    expect(way.trail.name).toBeTruthy();
    expect(way.trail.back()).toBe(true);
    await vi.waitFor(() => expect(page.aside).toBe(cards[0]));
    expect(way.trail.name).toBeNull();
    await vi.waitFor(() => expect(way.trail.forward()).toBe(true));
    await vi.waitFor(() => expect(page.aside).toBe(cards[1]));
  });
  it("in a whole page, whole", async () => {
    await page.openPage(cards[0], "menu");
    await way.openThing({ note: cards[1] }, "link");
    expect([page.open, page.noteId, page.aside]).toEqual([true, cards[1], null]);
  });
});

describe("App.svelte and the sheet", () => {
  const raw = import.meta.glob<string>(["/src/App.svelte", "/src/components/page/Sheet.svelte", "/src/components/Board.svelte"], { query: "?raw", import: "default", eager: true });
  const app = raw["/src/App.svelte"];
  const sheet = raw["/src/components/page/Sheet.svelte"];
  it("a page archived or deleted while it is out goes; one opened from the Archive stays to be read", () => {
    expect(app).toMatch(/const was = asideLive === id;\s+asideLive = live \? id : null;[\s\S]{0,120}const board = !!n && !!store\.boardOfNote\(n\);\s+if \(!n \|\| board \|\| \(was && !live\)\) untrack\(\(\) => void page\.closeAside\(\)\);/);
  });
  it("narrowed past its room, it takes the whole place with the caret; widened, beside again", () => {
    expect(app).toMatch(/if \(beside && free && !roomy\) \{\s+squeezed = true;\s+asideWhole\(false\);\s+\} else if \(squeezed && can && !beside\) \{\s+squeezed = false;\s+void wholeAside\(false\);/);
    expect(app).toMatch(/page\.caret = besideUi\.hands\?\.caret\(\) \?\? null;\s+besideUi\.hands\?\.keep\(\);\s+besideUi\.hands\?\.goes\(\);/);
    // (Neither is what the person prefers: only a button says it.)
    expect(app).toContain("if (keep) besideUi.whole = true;");
    expect(app).toContain("if (keep) besideUi.whole = false;");
  });
  it("another page in the sheet: the one there gives up its words and the keyboard first", () => {
    expect(sheet).toMatch(/function turnTo\(k: Leaf \| null\) \{\s+if \(k === leaf\) return;[\s\S]{0,260}\n    leaveIt\(\);/);
    expect(sheet).toMatch(/if \(writes\) void ahead\.leave\(whose\(\)\);\s+void desk\.flush\(\);/);
  });
  it("the card whose page comes or goes is the one that stays where it is seen", () => {
    expect(sheet).toContain('makingRoom.card = typeof leaf === "number" ? leaf : null;');
    expect(raw["/src/components/Board.svelte"]).toMatch(/const card = makingRoom\.card;[\s\S]*?topHeld = \{ id: card!, until: makingRoom\.until \}/);
  });
  it("and stays there when its place changes twice in one moment (a note measured at its new width), and near the board's foot", () => {
    const board = raw["/src/components/Board.svelte"];
    // (From where the first round put the scroll, whose own event is still to come; never past the foot to come.)
    expect(board).toMatch(/const from = s && heldPut\?\.saw === s \? heldPut\.top : \(s\?\.top \?\? 0\);/);
    expect(board).toMatch(/Math\.max\(Math\.min\(n\.y - a\.y, most\), -from \/ z\)/);
    // (What is in sight is told by that scroll too, and a glide on its way to the first place stops.)
    expect(board).toMatch(/const topNow = sNow && \(heldPut\?\.saw === sNow \? heldPut\.top : sNow\.top\);/);
    expect(board).toMatch(/const end = heldBy \? glideOf\(id\)\?\.track\.at\(-1\) : null;/);
  });
});
