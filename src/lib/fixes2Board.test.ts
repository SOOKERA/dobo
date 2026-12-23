// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Pre-release fix round, the board (design audit fixes2 board M1–M3, store's missing test):
// - every note of the board's lists has its `noteById` cell, the note as it is now, after each
//   kind of write (Board's `noteOf` and Peek have no fallback);
// - the size observer of a place leaving takes nothing (its far notes' 0 px boxes kept in
//   `lastHeights` made the next board for that place make every note at once: M1);
// - the glow over the Calendar's way back waits for the board at rest, never timed against its
//   hold's scroll write (M2);
// - a jump's glow aims at the line the keyboard was put on when the glow carries none (Search over
//   the Calendar: M3).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const NOW = new Date(2026, 11, 14, 10, 30);
const raw = import.meta.glob<string>(["/src/App.svelte", "/src/components/Board.svelte", "/src/components/NoteCard.svelte", "/src/components/calendar/CalendarReturn.svelte", "/src/lib/boardReturn.svelte.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const src = (p: string) => raw[p].replace(/\r\n/g, "\n");

async function start(search = "?boards=sample&calendar=sample") {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  const { testStore } = await import("./testStore");
  const s = await testStore(search);
  await s.store.setView("all");
  return s;
}

describe("every note of the board's lists has its `noteById` cell (store's missing test)", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("after a load, a new note, a delete, Undo / Redo, an archive, a board move, a reload and the tour's sample", async () => {
    const { store } = await start();
    const { tour } = await import("./tour.svelte");
    const seen: string[] = [];
    /** Every note of the four lists: its cell, and the very note `notes` holds now. */
    const check = (when: string) => {
      const lists = [...store.stripNotes, ...store.boardNotes, ...store.visibleNotes, ...store.spaceNotes];
      expect(lists.length, when).toBeGreaterThan(0);
      const missing = lists.filter((n) => store.noteById(n.id) !== store.notes.find((x) => x.id === n.id) || !store.noteById(n.id)).map((n) => n.id);
      expect(missing, when).toEqual([]);
      seen.push(when);
    };
    check("load");

    const made = await store.newNote("Fresh one", "work", null);
    expect(store.spaceNotes.some((n) => n.id === made.id)).toBe(true);
    check("new note");

    const gone = store.noteById(store.boardNotes.find((n) => n.id !== made.id)!.id)!;
    await store.deleteNote(gone);
    expect(store.spaceNotes.some((n) => n.id === gone.id)).toBe(false);
    check("delete");
    await store.undo();
    expect(store.spaceNotes.some((n) => n.id === gone.id)).toBe(true);
    check("delete, Undo");
    await store.redo();
    expect(store.spaceNotes.some((n) => n.id === gone.id)).toBe(false);
    check("delete, Redo");
    await store.undo();
    check("delete, Undo again");

    const put = store.noteById(store.boardNotes.find((n) => n.id !== made.id && n.id !== gone.id)!.id)!;
    await store.archive(put);
    expect(store.spaceNotes.some((n) => n.id === put.id)).toBe(false);
    check("archive");
    await store.undo();
    expect(store.spaceNotes.some((n) => n.id === put.id)).toBe(true);
    check("archive, Undo");

    // (To a board of its space, and the board opened: the board's own list.)
    const board = store.places.find((p) => p.kind === "board" && p.space === made.space)!;
    expect(board).toBeTruthy();
    expect(await store.moveNoteTo(store.noteById(made.id)!, { space: made.space, board: board.id })).toBe(true);
    check("board move");
    store.openAt(board.id);
    expect(store.boardNotes.some((n) => n.id === made.id)).toBe(true);
    check("board move, its board open");
    await store.undo();
    check("board move, Undo");
    store.openAt(null);
    check("back on the main board");

    await store.reload();
    check("reload");

    // The tour's sample in and out, in each space; and in one with no Inbox, which gets a sample
    // one (its Inbox archived for the while).
    const inbox = store.inboxOf("personal")!;
    expect(inbox).toBeTruthy();
    store.notes = store.notes.map((n) => (n.id === inbox.id ? { ...n, archived: true } : n));
    check("an Inbox archived");
    let madeInbox = false;
    for (const space of ["work", "personal"] as const) {
      await store.setView(space);
      tour.start();
      tour.addSample();
      expect(tour.sample).not.toBeNull();
      if (tour.sample!.note) madeInbox = true;
      check(`tour's sample in (${space})`);
      tour.addParent();
      tour.nestSample(true);
      check(`tour's sample nested (${space})`);
      tour.close();
      expect(tour.sample).toBeNull();
      check(`tour's sample out (${space})`);
    }
    expect(madeInbox).toBe(true);
    await store.reload();
    check("reload, the Inbox back");
    await store.setView("all");
    check("all again");
    expect(seen.length).toBe(22);
  });
});

describe("the size observer of a place leaving takes nothing (board M1)", () => {
  it("returns before any size is kept while the board's place is `data-leaving`", () => {
    const b = src("/src/components/Board.svelte");
    const body = b.slice(b.indexOf("const sizes = new ResizeObserver("), b.indexOf("/** The notes whose lines are still coming"));
    const guard = body.indexOf('if (boardEl?.closest("[data-leaving]")) return;');
    expect(guard).toBeGreaterThan(0);
    // (First thing: before the deliveries are read, and before `lastHeights` or `heights` is written.)
    expect(guard).toBeLessThan(body.indexOf("lastHeights.set"));
    expect(guard).toBeLessThan(body.indexOf("for (const entry of entries)"));
    expect(guard).toBeLessThan(body.indexOf("heights = next"));
    // (The leaving rule it answers is kept: it saves the slide's paint.)
    expect(b).toMatch(/:global\(\[data-leaving\]\) \.slot:global\(\[data-far-ready\]\) > \[data-measure\] \{\s*content-visibility: hidden;/);
  });
});

describe("the glow over the Calendar's way back waits for the board at rest (board M2)", () => {
  it("App's return says when it starts and ends, through lib/boardReturn", () => {
    const a = src("/src/App.svelte");
    expect(a).toContain('import { boardReturn } from "./lib/boardReturn.svelte";');
    expect(a).toContain("const returning = boardReturn;");
    // (No local flag left that the glow couldn't see.)
    expect(a).not.toMatch(/let returning\b/);
    expect(a).not.toMatch(/[^.]\breturning = (true|false)/);
    // Set as the Calendar starts going; over when the hold is let go into the scroll (its `kept`),
    // or with the slide when there is no hold; and over when the Calendar opens again.
    expect(a).toContain("returning.on = true;");
    expect(a).toContain("holdBoard(b, follow ?? boardY, true, () => (returning.on = false))");
    expect(a).toContain("(hold ? hold(true) : (returning.on = false))");
    // (The hold's `kept` runs in the same task as its last scroll write: the glow's own frame
    // always comes after it.)
    const stop = a.slice(a.indexOf("const stop = (keep = true) => {"), a.indexOf("frame();\n    return stop;"));
    expect(stop.indexOf("kept?.()")).toBeLessThan(stop.indexOf("s.scrollTop = letGo("));
    expect(stop).not.toMatch(/await|setTimeout|requestAnimationFrame\(/);
  });

  it("CalendarReturn glows a frame after the return is over, never on a timer racing it", () => {
    const c = src("/src/components/calendar/CalendarReturn.svelte");
    const fx = c.slice(c.indexOf("// ---- The glow, once the board is back ----"), c.indexOf("</script>"));
    expect(c).toContain('import { boardReturn } from "../../lib/boardReturn.svelte";');
    expect(fx).toContain("if (!boardReturn.on) return (glow(), () => cancelAnimationFrame(f));");
    // (The old 340 ms timer is gone; the only timer left is the late safety net, well after the
    // 0.32 s slide.)
    expect(fx).not.toMatch(/\b340\b/);
    const late = fx.match(/setTimeout\(glow, reduced\(\) \? (\d+) : (\d+)\)/);
    expect(late).not.toBeNull();
    expect(Number(late![2])).toBeGreaterThanOrEqual(1000);
    // (The glow itself in a frame of its own.)
    expect(fx).toMatch(/const glow = \(\) =>\s*\(f = requestAnimationFrame\(/);
  });

  it("the flag is shared state, off at the start", async () => {
    vi.resetModules();
    const { boardReturn } = await import("./boardReturn.svelte");
    expect(boardReturn.on).toBe(false);
    expect(src("/src/lib/boardReturn.svelte.ts")).toMatch(/on = \$state\(false\)/);
  });
});

describe("a jump's glow aims at the keyboard's line when it carries none (board M3)", () => {
  it("NoteCard takes the line as Board's `aimAgain` does, untracked", () => {
    const n = src("/src/components/NoteCard.svelte");
    const fx = n.slice(n.indexOf("const GLOW_FRESH_MS"), n.indexOf("let editingTitle"));
    expect(fx).toContain("const f = untrack(() => store.focus);");
    expect(fx).toContain("const line = g.line ?? (f?.note === note.id ? f.item : null);");
    expect(fx).toContain('cardEl.querySelector<HTMLElement>(`[data-line="${line}"]`)');
    // (It never lights the line: only CalendarReturn does, for a glow that carries one.)
    expect(fx).not.toContain("lightLine");
    const b = src("/src/components/Board.svelte");
    expect(b).toContain("const line = g.line ?? (f?.note === g.id ? f.item : null);");
  });
});

describe("a change of the window's width counts as one big change (coordinator's width drag)", () => {
  const b = () => src("/src/components/Board.svelte");
  const block = () => {
    const s = b();
    return s.slice(s.indexOf("// A change of the window's width (a drag of its edge"), s.indexOf("/** Where the board is in its scroll (px"));
  };

  it("arms the far notes on the window's `resize`, before the page is laid out at the new width", () => {
    const fx = block();
    expect(fx).toContain('window.addEventListener("resize", resized);');
    expect(fx).toContain('return () => window.removeEventListener("resize", resized);');
    // (A width that changed only: a height change lays nothing out across.)
    expect(fx).toMatch(/if \(window\.innerWidth === w\) return;\s*w = window\.innerWidth;/);
    // (Not while it waits under the Calendar.)
    expect(fx).toContain('boardEl.closest(".board-place[data-away]")');
    // (Synchronously, in the event: the far notes are marked before the frame's style and layout.)
    expect(fx).toMatch(/armFar\(\);\s*\};/);
    expect(fx).not.toMatch(/await|setTimeout|requestAnimationFrame/);
  });

  it("the notes set aside keep their last height, a note holding the keyboard is never one, and all come back once calm", () => {
    const s = b();
    // (Their box keeps its last measured height.)
    expect(s).toMatch(/\.slot:global\(\.far\):not\(:global\(\[data-raised\]\)\) > \[data-measure\] \{\s*content-visibility: hidden;\s*contain-intrinsic-height: auto var\(--far-h\);/);
    // (The note the keyboard is in, and the one `store.focus` is on, are kept drawn.)
    expect(s).toMatch(/const keep = new Set<number \| null \| undefined>\(\[[^\]]*focusIn, store\.focus\?\.note/);
    // (Armed only until the board is calm: no placing round for FAR_CALM_MS, then every note drawn.)
    expect(s).toMatch(/const want = farArmed \? firstOf\(ready, farCap\) : NO_FAR;/);
    const calm = Number(s.match(/const FAR_CALM_MS = (\d+);/)?.[1]);
    expect(calm).toBeGreaterThanOrEqual(400);
    expect(calm).toBeLessThanOrEqual(1500);
  });
});
