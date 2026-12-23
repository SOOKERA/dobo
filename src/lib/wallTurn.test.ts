// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The turn between the columns and the Wall (owner, 2026-12-16): an Inbox open in the columns is
// folded on the Wall and open again back there; the notes going back are, on their way, the notes
// they are in the columns, and go to where those are now.
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { columnBox, columnsCamera, foldedAway, glideTransform, landsAs, screenBox, type BoardSpots } from "./wallView";
import { testStore } from "./testStore";

const SRC = import.meta.glob(["/src/App.svelte", "/src/components/Board.svelte", "/src/components/InboxStrip.svelte", "/src/components/wall/WallView.svelte"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const code = (p: string) => SRC[p].replace(/\r\n/g, "\n");

describe("the Inbox on a Wall", () => {
  let s: Awaited<ReturnType<typeof testStore>>;
  let ui: typeof import("./wallUi.svelte").wallUi;
  beforeAll(async () => {
    s = await testStore("?boards=sample");
    ({ wallUi: ui } = await import("./wallUi.svelte"));
  });
  afterEach(async () => {
    ui.on = null;
    ui.under = false;
    s.store.inboxOpen = s.store.inboxWall = false;
    s.store.inboxComes(true);
    await s.store.setView("work");
    await s.store.setSetting("inbox_pinned", false);
  });

  it("open in the columns, it is folded there, and open again back", () => {
    s.store.toggleInbox();
    expect(s.store.inboxShown).toBe(true);
    ui.on = "main:work";
    expect(s.store.inboxShown).toBe(false);
    ui.on = null;
    expect(s.store.inboxShown).toBe(true);
  });

  it("pinned, the same; opened and folded on the Wall, the pin stays", () => {
    s.store.setInboxPinned(true);
    ui.on = "main:work";
    expect(s.store.inboxShown).toBe(false);
    s.store.toggleInbox();
    expect(s.store.inboxShown).toBe(true);
    s.store.toggleInbox();
    expect(s.store.inboxShown).toBe(false);
    ui.on = null;
    expect(s.store.inboxPinned).toBe(true);
    expect(s.store.inboxShown).toBe(true);
  });

  it("opened on the Wall, it is not left open in the columns, nor at the next turn", () => {
    ui.on = "main:work";
    s.store.toggleInbox();
    ui.on = null;
    expect(s.store.inboxShown).toBe(false);
    s.store.inboxComes(true);
    ui.on = "main:work";
    expect(s.store.inboxShown).toBe(false);
  });

  it("a jump to one of its lines opens it on the side the jump ends on, the other left as it was", () => {
    const line = s.store.items.find((i) => s.store.inboxIds.has(i.note_id) && s.store.spaceNotes.some((n) => n.id === i.note_id && n.space === "work"))!;
    // On the Wall, staying there.
    ui.on = "main:work";
    s.store.showLine(line);
    expect([s.store.inboxWall, s.store.inboxOpen]).toEqual([true, false]);
    // From the other space's Wall to a place in its columns.
    s.store.inboxWall = false;
    void s.store.setView("personal");
    s.store.showLine(line);
    expect(s.store.view).toBe("work");
    s.store.inboxComes(false);
    ui.on = null;
    expect([s.store.inboxWall, s.store.inboxOpen]).toEqual([false, true]);
    // From the other space's columns, folded, to a place on its Wall.
    s.store.inboxOpen = false;
    void s.store.setView("personal");
    s.store.showLine(line);
    s.store.inboxComes(true);
    expect([s.store.inboxWall, s.store.inboxOpen]).toEqual([true, false]);
    // Another place later, no jump: folded.
    s.store.inboxComes(true);
    expect(s.store.inboxWall).toBe(false);
  });

  it("a jump that stays where it is has no say in a board opened just after: its Wall has the Inbox folded, the columns keep it open", async () => {
    const line = s.store.items.find((i) => s.store.inboxIds.has(i.note_id) && s.store.spaceNotes.some((n) => n.id === i.note_id && n.space === "work"))!;
    s.store.showLine(line);
    expect(s.store.inboxOpen).toBe(true);
    s.store.inboxComes(true);
    expect([s.store.inboxWall, s.store.inboxOpen]).toEqual([false, true]);
    // (Nor one whose own place has come and gone.)
    s.store.inboxOpen = false;
    void s.store.setView("personal");
    s.store.showLine(line);
    await new Promise((r) => setTimeout(r));
    s.store.inboxComes(true);
    expect([s.store.inboxWall, s.store.inboxOpen]).toEqual([false, true]);
  });

  it("the keyboard goes back to the line it was on if the Inbox still has it, else to its head", async () => {
    const { keysBack } = await import("./inbox");
    const lines = [{ id: 4 }, { id: 7 }];
    expect(keysBack({ note: 1, item: 7 }, lines)).toEqual({ note: 1, item: 7 });
    // (Undone, deleted, or put in a note meanwhile.)
    expect(keysBack({ note: 1, item: 9 }, lines)).toEqual({ note: 1, item: null });
    expect(keysBack({ note: 1, item: 7 }, [])).toEqual({ note: 1, item: null });
    expect(keysBack({ note: 1, item: null }, lines)).toEqual({ note: 1, item: null });
  });

  it("the Calendar over the Wall changes nothing of it: it never unfolds as the Calendar slides in", () => {
    s.store.toggleInbox();
    ui.on = "main:work";
    ui.under = true;
    expect(s.store.inboxShown).toBe(false);
    s.store.toggleInbox();
    expect([s.store.inboxWall, s.store.inboxOpen]).toEqual([true, true]);
  });

  it("no pin on the Wall; its lines' room goes and comes at once as the board turns", () => {
    const strip = code("/src/components/InboxStrip.svelte");
    expect(strip).toMatch(/\{#if !wallSide\}\s*<button\s*class="small pin"/);
    expect(strip).toMatch(/if \(!turning\(\)\) \{[^}]*\}\s*for \(const a of node\.getAnimations\(\)\) a\.cancel\(\);\s*return \{ duration: 0 \};/);
    expect(strip).toMatch(/const linesIn = [^;]*atOnce\(node, /);
    const app = code("/src/App.svelte");
    expect(app).toMatch(/if \(store\.inboxShown && !unseen\) inboxGhost\(\);\s*store\.inboxWall = false;/);
    expect(app.match(/store\.inboxComes\((true|false)\)/g)).toEqual(["store.inboxComes(true)", "store.inboxComes(false)"]);
    // (Open on both sides: its share's ease never runs under the notes going back. Audit M1.)
    expect(strip).toMatch(/if \(el && from != null && !turning\(\)\) untrack\(\(\) => easeShare/);
  });
});

describe("a board's first Wall, an Inbox open in its columns", () => {
  const stage = { left: 0, top: 246 };
  /** The first note's top on the Wall just opened, the board seen in the columns at `y`. */
  const first = (y: number, lost: number) => screenBox(columnsCamera({ origin: { x: 24, y }, z: 1 }, stage, lost), { x: 0, y: 0, w: 286 }, 200).y;
  /** The columns: the head of the strip at 200, 48 px, the notes 18 px under it. */
  const top = (lines: number, scroll = 0) => 200 + 48 + lines + 18 - scroll;

  it("has its notes where they are with the Inbox folded, however long it is", () => {
    const folded = first(top(0), 0);
    for (const lines of [120, 420, 700, 1400]) expect(first(top(lines), foldedAway({ lines, pinned: true, scroll: 0, seen: true }))).toBe(folded);
    // (Too long for the top that stays, it scrolls with the notes: some of it scrolled away, the
    // notes' top still in sight.)
    for (const scroll of [0, 60, 500, 730]) expect(first(top(700, scroll), foldedAway({ lines: 700, pinned: false, scroll, seen: true }))).toBe(folded);
  });

  it("and where they were seen when none of the Inbox was: scrolled past, or the notes scrolled under the top that stays", () => {
    expect(foldedAway({ lines: 700, pinned: false, scroll: 900, seen: false })).toBe(0);
    // (Scrolled 150 under it: 150 under the folded one too.)
    expect(first(top(420, 150), foldedAway({ lines: 420, pinned: true, scroll: 150, seen: false }))).toBe(first(top(0, 150), 0));
  });
});

describe("the notes going back to the columns", () => {
  const pos = new Map([[1, { x: 0, y: 0, w: 502, h: 342 }], [2, { x: 0, y: 360, w: 502, h: 290 }]]);
  const sp = (at: (id: number) => { x: number; y: number } | null = () => null): BoardSpots => ({ origin: { x: 24, y: 310 }, z: 1.15, pos, at });

  it("each goes to where it will be, not to where a glide of the board's has it", () => {
    const moving = sp(() => ({ x: 0, y: 900 }));
    expect(columnBox(moving, 2, { left: 24, top: 300 })!.y).toBeCloseTo(10 + 900 * 1.15);
    expect(columnBox(moving, 2, { left: 24, top: 300 }, true)!.y).toBeCloseTo(10 + 360 * 1.15);
  });

  it("and to where the board itself will be, opened a moment ago and still sliding in", () => {
    const sliding: BoardSpots = { ...sp(), origin: { x: 24 + 32, y: 310 }, slide: { x: 32, y: 0 } };
    expect(columnBox(sliding, 2, { left: 24, top: 300 }, true)).toEqual(columnBox(sp(), 2, { left: 24, top: 300 }, true));
    // (The way in starts from where they are seen; the camera it opens is the board's at rest.)
    expect(columnBox(sliding, 2, { left: 24, top: 300 })!.x).toBe(32);
    expect(columnsCamera(sliding, { left: 24, top: 300 })).toEqual(columnsCamera(sp(), { left: 24, top: 300 }));
  });

  it("another width there: the column's own width, as wide on screen as it was when it leaves, at the note size when it lands", () => {
    const spot = { x: 40, y: 60, w: 300 };
    const cam = { x: 5, y: 7, zoom: 0.7 };
    const l = landsAs(sp(), 1, spot, 743)!;
    expect(l.w).toBe(502);
    expect(l.w * l.s).toBeCloseTo(spot.w);
    const box = columnBox(sp(), 1, { left: 24, top: 300 }, true)!;
    const end = glideTransform(box, l, cam);
    expect(end.s * cam.zoom).toBeCloseTo(1.15);
    // (Blown up from the Wall's width instead, it landed 1.67 times too tall.)
    expect(glideTransform(box, spot, cam).s / end.s).toBeCloseTo(502 / 300);
  });

  it("another height only (its foot): drawn as there, the same width; the same size: nothing to change", () => {
    expect(landsAs(sp(), 1, { w: 502 }, 312)).toEqual({ w: 502, s: 1 });
    expect(landsAs(sp(), 1, { w: 502 }, 342.4)).toBeNull();
    expect(landsAs(sp(), 9, { w: 502 }, 342)).toBeNull();
  });

  it("the columns are measured as they are now before the notes leave for them, and don't glide under the Wall", () => {
    const app = code("/src/App.svelte");
    const back = app.slice(app.indexOf("async function toColumns"), app.indexOf("function wallBack"));
    expect(back.indexOf("settle?.()")).toBeGreaterThan(back.indexOf("boardAway(false)"));
    expect(back.indexOf("settle?.()")).toBeLessThan(back.indexOf("spots?.()"));
    const board = code("/src/components/Board.svelte");
    expect(board).toMatch(/const underWall = !!place && \(place\.hasAttribute\("data-away"\) \|\| place\.style\.opacity === SEE_THROUGH\);/);
    expect(board).toMatch(/if \(live \|\| underWall \|\| unseenRound \|\| pageOver\) \{\s*stopSlot\(id, true\);\s*continue;/);
  });

  it("the widths and the fading copies go with the glide, however it ends; a landing height is never the Wall's", () => {
    const view = code("/src/components/wall/WallView.svelte");
    const stop = view.slice(view.indexOf("function stopGlides()"), view.indexOf("function stageRect()"));
    expect(stop).toMatch(/for \(const g of ghosts\) g\.remove\(\);\s*ghosts = \[\];\s*if \(landW\.size\) landW = new Map\(\);/);
    expect(view).toMatch(/if \(landW\.has\(id\)\) continue;/);
  });
});
