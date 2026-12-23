// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The screens used by hand, before 1.7.0: where the keyboard goes once a note or a board has left from a menu,
// the side a board comes back on, Back from a board opened by its card, the page beside a Wall, Dobo hidden and
// shown again as one writes, a small menu pressed twice, a new note and its line taken back as one.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorState } from "prosemirror-state";
import { testStore } from "./testStore";
import { page } from "./page.svelte";
import { escStep, wallAct, type WallKeyCtx } from "./wallKeys";
import { giveWay } from "./wallWriting";
import { inWriting } from "./keyboard";
import type { Item } from "./types";

const SRC = import.meta.glob<string>(
  ["/src/App.svelte", "/src/components/NoteMenu.svelte", "/src/components/WaitingRow.svelte", "/src/components/Tidy.svelte", "/src/components/lists/ListMenu.svelte", "/src/components/things/EndAsk.svelte", "/src/components/places/*.svelte", "/src/components/wall/WallCount.svelte", "/src/components/wall/WallView.svelte"],
  { query: "?raw", import: "default", eager: true },
);
const src = (path: string) => SRC[`/src/${path}`];
const part = (path: string, from: string, to: string) => {
  const s = src(path);
  const a = s.indexOf(from);
  expect(a, from).toBeGreaterThan(-1);
  return s.slice(a, s.indexOf(to, a));
};

let s: Awaited<ReturnType<typeof testStore>>["store"];
let way: typeof import("./trail.svelte");
let things: typeof import("./things.svelte");
let ui: typeof import("./calendarUi.svelte");
beforeAll(async () => {
  ({ store: s } = await testStore("?vault=sample"));
  way = await import("./trail.svelte");
  things = await import("./things.svelte");
  ui = await import("./calendarUi.svelte");
  page.configure({ refuse: (n) => s.inboxIds.has(n), ownNote: (p) => s.thingOfPlace(p)?.note_id ?? null });
});
const board = (name: string) => s.places.find((p) => p.name === name)!.id;
beforeEach(async () => {
  way.trail.clear();
  way.trail.hands = null;
  await page.leave();
  page.dropped = null;
  await s.setView("work");
  await s.goToPlace(board("Website"));
});
afterEach(() => vi.unstubAllGlobals());

describe("where the keyboard goes", () => {
  it("a note archived or deleted from its menu: looked for by its number, its card gone by then (H1)", () => {
    for (const f of ["components/NoteMenu.svelte", "components/WaitingRow.svelte"]) {
      const leave = part(f, "async function leave(", "\n  }\n");
      expect(leave.slice(leave.indexOf("await go()"))).not.toMatch(/\bnote\.id\b/);
    }
  });

  it("a board deleted from a menu: never in the entry line; a row's menu, back on its row or the one left (H5)", () => {
    // (What asked is gone with its menu, and gave the keyboard back to nothing else.)
    expect(src("components/things/EndAsk.svelte")).toMatch(/const restore = \(was: Element \| null\) => !!was\?\.isConnected && !isUnreachable\(was\);/);
    expect(src("components/things/EndAsk.svelte")).toContain('use:modal={{ initial: ".first", restore }}');
    expect(src("components/places/PlaceMenu.svelte")).toContain("openedFrom(el, was)");
    expect(src("components/places/TreePanel.svelte")).toMatch(/if \(d && b != null && d\.key === placeKey\(b\)\) d\.asks = asked = true;/);
  });

  it("Dobo shown again while a page is written on: still in it (H9)", () => {
    const app = src("App.svelte");
    expect(part("App.svelte", "function appear()", "function hide()")).toContain("if (!writingOnPage() &&");
    expect(app).toMatch(/const writingOnPage = \(\) => \{[^]*?inWriting\(a\)[^]*?\[data-page\], \[data-beside\]/);
  });

  it("Alt+Left and Alt+Right go from the writing, never from a one-line field (H4)", () => {
    const el = (o: { editable?: boolean; writing?: boolean }) => ({ isContentEditable: !!o.editable, closest: (q: string) => (q === ".writing" && o.writing ? {} : null) }) as unknown as Element;
    expect([el({ editable: true, writing: true }), el({ writing: true }), el({ editable: true }), null].map(inWriting)).toEqual([true, false, false, false]);
    // (The words typed while the page is still opening: the same.)
    expect(inWriting({ matches: (q: string) => q === "[data-typed-ahead]", closest: () => null } as unknown as Element)).toBe(true);
    const nav = part("App.svelte", "function navKey(", "\n  }\n");
    expect(nav).toContain("(!typing() || inWriting(document.activeElement))");
    expect(nav.indexOf('"ArrowLeft"')).toBeLessThan(nav.indexOf("if (typing() || !alone) return false;"));
  });
});

describe("the way back", () => {
  it("the Calendar over a board on its page gives the page back as it closes (H2)", async () => {
    vi.stubGlobal("document", { activeElement: null, querySelector: () => null });
    await page.openBoard(board("Website"));
    s.openCalendar();
    // (As App does: the page goes under it, the side kept.)
    page.side = board("Website");
    ui.shutCalendar();
    expect([s.calendar.open, page.side]).toEqual([false, board("Website")]);
    // (A note's page over it goes, the side stays.)
    s.openCalendar();
    page.side = board("Website");
    await page.openPage(s.notes.find((n) => n.title === "Dune")!.id, "menu");
    ui.shutCalendar();
    expect([page.open, page.side]).toEqual([false, board("Website")]);
  });

  it("from a board opened by its card, to the board that card is on, as it was scrolled, and so on up (H6)", async () => {
    const show = vi.fn(async (stop: { place: number | null }) => void (await s.goToPlace(stop.place!)));
    way.trail.hands = { here: () => ({ scroll: 240, beside: false }), show };
    const card = s.noteOfBoard(board("Photos"))!;
    for (const side of [undefined, "page"] as const) {
      things.openCard(card.id, "mark", side);
      await vi.waitFor(() => expect(way.trail.name).toBe("Website"));
      expect(s.openPlace?.id).toBe(board("Photos"));
      expect(way.trail.back()).toBe(true);
      await vi.waitFor(() => expect(s.openPlace?.id).toBe(board("Website")));
      expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ place: board("Website"), side: "columns", scroll: 240, page: null }));
      await page.leave();
    }
    // (A plain note's page: the board waits under it, as ever.)
    things.openCard(s.notes.find((n) => n.title === "Launch")!.id, "mark");
    expect([page.open, way.trail.name]).toEqual([true, null]);
  });
});

describe("a Wall and the page beside it", () => {
  const free = { line: false, focus: false, picked: false, tool: "select" as const, selected: 0, thread: false };
  it("Esc puts the page away first, then leaves the Wall; a selection or a tool before both; held, no further (H8)", () => {
    expect(escStep({ ...free, beside: true })).toBe("beside");
    expect(escStep(free)).toBe("columns");
    expect(escStep({ ...free, beside: true, selected: 1 })).toBe("selection");
    expect(escStep({ ...free, beside: true, tool: "thread" })).toBe("tool");
    expect(escStep({ ...free, beside: true }, true)).toBe("held");
    const ctx = { ...free, typing: false, where: "wall", layers: 0, beside: true } as WallKeyCtx;
    expect(wallAct({ key: "Escape", code: "Escape", ctrlKey: false, altKey: false, metaKey: false, shiftKey: false }, ctx)).toEqual({ do: "esc", step: "beside" });
  });

  it("the view gives way for what is written: whole in the room left, further back only as far as it reads, else no room (H7)", () => {
    const cam = { x: 0, y: 0, zoom: 1 };
    const box = { x: 700, y: 100, w: 260, h: 300 };
    expect(giveWay(cam, box, 1200, 200)).toBeNull();
    expect(giveWay(cam, box, 800, 200)).toEqual({ x: -176, y: 0, zoom: 1 });
    // (Off at the left already: it comes back in.)
    expect(giveWay({ ...cam, x: -720 }, box, 800, 200)).toEqual({ x: -684, y: 0, zoom: 1 });
    // (Too wide for it: smaller, the line written staying at its height.)
    const c = giveWay({ x: 0, y: 0, zoom: 2 }, { x: 100, y: 100, w: 260, h: 300 }, 432, 300);
    expect(c).not.toBe("none");
    const v = c as { x: number; y: number; zoom: number };
    expect(v.zoom).toBeCloseTo(400 / 260);
    expect([v.x + 100 * v.zoom, v.y + 150 * v.zoom].map(Math.round)).toEqual([16, 300]);
    expect(giveWay(cam, { ...box, w: 900 }, 432, 300)).toBe("none");
    // (Seen from far already: never smaller still.)
    expect(giveWay({ ...cam, zoom: 0.5 }, { ...box, w: 900 }, 400, 300)).toBe("none");
  });

  it("asked as the page comes out; with no room, the writing is over first (H7)", () => {
    const go = part("components/wall/WallView.svelte", "function asideForPage(", "\n  }\n");
    expect(go).toMatch(/if \(to === "none"\) \{\s+if \(writer\) endWrite\(true\);\s+else a!\.blur\(\);/);
    expect(src("components/wall/WallView.svelte")).toContain("if (mine && page.beside) untrack(() => asideForPage());");
  });

  it("the switch's count lets go of its card a moment after its button does, never as that is taken down", () => {
    expect(src("components/wall/WallCount.svelte")).toMatch(/const blur = \(\) => queueMicrotask\(hide\);[^]*addEventListener\("blur", blur\)/);
  });
});

describe("a list's small menu, pressed twice (H3)", () => {
  it("on its way out it does nothing more, and keeps its presses for itself", () => {
    const menu = src("components/lists/ListMenu.svelte");
    expect(menu).toMatch(/const away = \(e: PointerEvent\) => !isOff\(el\) &&/);
    expect(menu).not.toMatch(/away = [^\n]*\bby\.contains/);
    expect(menu).toContain("use:quietOut");
  });
});

describe("a line made a note", () => {
  const line = async (): Promise<Item> => (await s.addLine(s.notes.find((n) => n.title === "Launch")!.id, "Ring the printer", "task"))!;
  it("“Make a new note of it”: Open beside Undo once a first page exists, its page (H10)", async () => {
    const it = await line();
    const n = (await s.noteFromLine(it, "work"))!;
    expect((s.toast!.more!.label as () => string)()).toBe("Open");
    s.toast!.more!.run();
    expect([page.open, page.noteId]).toEqual([true, n.id]);
    await page.leave();
    await s.undo();
    expect([s.noteById(n.id), s.items.find((x) => x.id === it.id)?.note_id]).toEqual([undefined, it.note_id]);
    await s.redo();
    expect(s.items.find((x) => x.id === it.id)?.note_id).toBe(n.id);
    await s.undo();
    await s.undo();
  });

  it("Tidy's “+ New note”: one Undo takes the note and gives the line back, one Redo does both again", async () => {
    const it = await line();
    const before = s.notes.map((n) => n.id);
    const n = await s.moveToNewNote(it, "Printer", { kind: "task", text: "Ring the printer at noon", dueAt: null });
    const now = () => s.items.find((x) => x.id === it.id)!;
    expect([now().note_id, now().text, s.noteById(n.id)?.board_id]).toEqual([n.id, "Ring the printer at noon", board("Website")]);
    await s.undo();
    expect([now().note_id, now().text]).toEqual([it.note_id, "Ring the printer"]);
    expect(s.notes.map((x) => x.id)).toEqual(before);
    await s.redo();
    expect([now().note_id, now().text, s.noteById(n.id)?.title]).toEqual([n.id, "Ring the printer at noon", "Printer"]);
    await s.undo();
    await s.undo();
    expect(s.items.some((x) => x.id === it.id)).toBe(false);
  });

  it("Tidy: a time it can't read keeps the line there, and says so", () => {
    const put = part("components/Tidy.svelte", "async function putAway()", "\n  }\n");
    expect(put).toMatch(/if \(kind === "task" && when\.trim\(\) && !due\?\.due\) \{\s+unread = when;/);
    expect(put.indexOf("unread = when")).toBeLessThan(put.indexOf("store.move"));
  });
});

describe("the writing's keys with Caps Lock on", () => {
  it("Ctrl+Shift+A and B are the Calendar's and the boards', never Ctrl+A or bold; the others as ever", async () => {
    const { keys } = await import("./writing/keys");
    const { fromJSON } = await import("./writing/json");
    const plugins = keys({});
    const doc = fromJSON({ format: 1, type: "doc", content: [{ type: "paragraph", attrs: { id: "a" }, content: [{ type: "text", text: "one two" }] }] });
    const press = (e: Partial<KeyboardEvent>) => {
      const v = { state: EditorState.create({ doc, plugins }), endOfTextblock: () => false, dispatch: () => {} };
      const ev = { ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, ...e } as KeyboardEvent;
      return plugins.some((p) => p.props.handleKeyDown?.call(p, v as never, ev));
    };
    // (Caps Lock and Shift: the small letter.)
    expect([press({ key: "a", keyCode: 65, shiftKey: true }), press({ key: "b", keyCode: 66, shiftKey: true })]).toEqual([false, false]);
    expect([press({ key: "A", keyCode: 65, shiftKey: true }), press({ key: "B", keyCode: 66, shiftKey: true })]).toEqual([false, false]);
    // (Ctrl+A, with Caps Lock and without.)
    expect([press({ key: "a", keyCode: 65 }), press({ key: "A", keyCode: 65 })]).toEqual([true, true]);
  });
});
