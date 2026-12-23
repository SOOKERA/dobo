// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A card's page beside its board, the round after its two audits (2026-12-23): where the keyboard is after each way
// in and out, a line that shows twice, what a card does as it takes another width. Where the page must be drawn, the
// source says how (App.svelte, Sheet.svelte, NoteCard.svelte, Board.svelte).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { clips } from "./cardWidth";
import { NARROW_HEAD, headWraps } from "./headFit";
import { page } from "./page.svelte";
import { rewrapped } from "./pageMoves";
import { askMenu, rightClick, askedHere, takeMenu } from "./rightclick.svelte";
import { PAGE_TOURS } from "./pageTours";
import { fr } from "./i18n/fr";

const RAW = import.meta.glob<string>(
  ["/src/App.svelte", "/src/components/{Board,NoteCard,ItemRow,IdeaRow,SizeControl,Search}.svelte", "/src/components/page/{Sheet,PagePaper,PageView,WritingHost,PageLines,PageTourBeside}.svelte", "/src/lib/{besideRoom,cardWidth,pageMoves}.ts", "/src/components/lists/drawList.ts"],
  { query: "?raw", import: "default", eager: true },
);
const src = (end: string) => RAW[Object.keys(RAW).find((k) => k.endsWith(`/${end}`))!];

let s: Awaited<ReturnType<typeof testStore>>["store"];
let besideUi: typeof import("./beside.svelte").besideUi;
let things: typeof import("./things.svelte");
let cards: number[];
beforeAll(async () => {
  ({ store: s } = await testStore("?vault=sample"));
  ({ besideUi } = await import("./beside.svelte"));
  things = await import("./things.svelte");
  page.configure({ refuse: (n) => s.inboxIds.has(n) || !s.notes.some((x) => x.id === n), ownNote: (p) => s.thingOfPlace(p)?.note_id ?? null });
});
/** As if its page held words (`holds`). */
const hold = (n: number, holds: number) => vi.spyOn(s, "pageOf").mockImplementation((x) => {
    const id = typeof x === "number" ? x : x.id;
    return { note: id, holds: id === n ? holds : 0 } as ReturnType<typeof s.pageOf>;
  });
beforeEach(async () => {
  await s.setSetting("card_page", {});
  await s.setView("work");
  s.goPlace(null);
  cards = s.boardNotes.filter((n) => !s.boardOfNote(n)).map((n) => n.id);
  besideUi.room = 1400;
  besideUi.ready = besideUi.toSheet = false;
  page.caret = null;
});
afterEach(async () => {
  vi.restoreAllMocks();
  await page.closeAside();
  await page.leave();
  besideUi.left(null);
  besideUi.staying = besideUi.opening = null;
  besideUi.hands = null;
  besideUi.room = 0;
});

describe("where the keyboard is", () => {
  it("opened by hand, written in: in its writing, where one left it, else at its first words", () => {
    hold(cards[0], 9);
    things.openHere(cards[0], "mark", "page", true, true);
    expect([besideUi.ready, page.caret]).toEqual([true, { anchor: 0, head: 0 }]);
    page.caret = null;
    page.keepCaret(cards[0], { anchor: 7, head: 9 });
    void page.closeAside();
    things.openHere(cards[0], "mark", "page", true, true);
    expect(page.caret).toEqual({ anchor: 7, head: 9 });
  });
  it("opened by O, written in: on the card still; holding nothing, in the page as ever", () => {
    hold(cards[0], 9);
    things.openHere(cards[0], "key", undefined, true);
    expect([page.aside, besideUi.ready, besideUi.toSheet, page.caret]).toEqual([cards[0], false, false, null]);
    things.openHere(cards[1], "key", undefined, true);
    expect([page.aside, besideUi.ready]).toEqual([cards[1], true]);
  });
  it("words found in the page that is out: there, at their block, the keyboard in the sheet; another's, whole", () => {
    hold(cards[0], 9);
    const take = vi.fn();
    things.openHere(cards[0], "key", undefined, true);
    besideUi.hands = { take } as unknown as typeof besideUi.hands;
    things.openAtWords(cards[0], "b7");
    expect([page.open, page.aside, page.asideAsks.block, take.mock.calls]).toEqual([false, cards[0], "b7", [[null]]]);
    things.openAtWords(cards[1], "b8");
    expect([page.open, page.noteId, page.block]).toEqual([true, cards[1], "b8"]);
  });
  it("the caret of one page never goes to the next: let go as its page is put away", () => {
    page.openAside(cards[0], "work|");
    page.caret = { anchor: 5, head: 5 };
    void page.closeAside();
    expect(page.caret).toBeNull();
  });
  it("whole from the sheet by O, then Back: on the card; by hand: on its dot", () => {
    expect(src("App.svelte")).toMatch(/const byKey = page\.from === "key";\s+void page\.openPage\(n, "beside"\);[\s\S]{0,160}beforePage = byKey \? \{ el: null, place: \{ note: n, item: null \} \} : \{ el: document\.querySelector/);
  });
  it("beside again over its own sheet: in it, where one was writing", () => {
    const app = src("App.svelte");
    expect(app).toMatch(/const again = page\.aside === n;/);
    expect(app).toMatch(/if \(again\) besideUi\.hands\?\.take\(page\.caret\);\s+besideUi\.landing = keep;\s+page\.wholeGone\(\);/);
  });
  it("after a link, or the way back along it, in the sheet, which had it", () => {
    expect(src("Sheet.svelte")).toMatch(/if \(at === "out" && k != null && !under && root\.contains\(document\.activeElement\)\) besideUi\.toSheet = true;/);
  });
  it("Esc in the entry line: there, no card rings", () => {
    expect(src("App.svelte")).toMatch(/if \(a\?\.matches\?\.\("input, textarea, \[contenteditable='true'\]"\) && !a\.closest\("\[data-beside\]"\)\) return;\s+if \(keys && !store\.focus/);
  });
  it("a space on a dot pressed by hand before never puts the page away", () => {
    expect(src("NoteCard.svelte")).toMatch(/const strayKey = \(e: MouseEvent\) => !e\.detail && aside && !\(e\.currentTarget as Element \| null\)\?\.matches\(":focus-visible"\);/);
  });
  it("the very first page out: its caret waits for the page to be made", () => {
    expect(src("Sheet.svelte")).toMatch(/if \(!page\.caret \|\| page\.open \|\| !alive \|\| !paper\) return;\s+paper\.startAt\(page\.caret\);/);
  });
  it("the window narrowed on the way beside: what is typed waits for the page that shows, one come back to included", () => {
    expect(src("PageView.svelte")).toMatch(/page\.caret != null \|\| !info\?\.holds \|\| ahead\.isFor\(whose\);/);
    expect(src("WritingHost.svelte")).toMatch(/if \(view\) \{[\s\S]{0,140}if \(!readOnly && ahead\.isFor\(whose\(\)\)\) takeTyped\(view, true\);/);
    expect(src("App.svelte")).toMatch(/if \(!c \|\| !page\.open \|\| page\.noteId !== n\) return;[\s\S]{0,140}page\.caret = null;\s+pageView\?\.take\(c\);/);
  });
  it("the window narrowed just as the page lands beside: what waits to be written goes whole with it, no letter at the page's end", () => {
    const app = src("App.svelte");
    const whole = app.slice(app.indexOf("function asideWhole("), app.indexOf("function laidUnder("));
    expect(whole).toContain("if (!keep) page.asideGone();");
    expect(whole).not.toContain("closeAside");
  });
  it("narrowed and widened at once: looked at again as the page lands, never left whole", () => {
    expect(src("App.svelte")).toMatch(/function turnEnds\(\) \{\s+sheetTurns = page\.caret = null;\s+turned\+\+;/);
    expect(src("App.svelte")).toMatch(/void turned;\s+untrack\(\(\) => \{[\s\S]{0,320}if \(!room \|\| sheetTurns\) return;/);
  });
});

describe("a card made a board while its page is out", () => {
  it("its dot opens that board, never only puts the page away", async () => {
    things.openHere(cards[0], "mark", "page");
    const board = s.places.find((p) => p.kind === "board" && s.noteOfBoard(p.id))!;
    const made = vi.spyOn(s, "boardOfNote").mockImplementation((n) => (n.id === cards[0] ? board : undefined));
    things.openHere(cards[0], "mark", undefined, true);
    await vi.waitFor(() => expect(s.openPlace?.id).toBe(board.id));
    made.mockRestore();
  });
});

describe("a line on its card and in its page", () => {
  const el = (beside: boolean) => ({ closest: () => (beside ? {} : null) }) as unknown as Element;
  it("its menu opens in the one pressed; from the keyboard, on the card", () => {
    askMenu("line", 7, { x: 970, y: 300 }, true);
    expect([askedHere(el(false)), askedHere(el(true))]).toEqual([false, true]);
    expect(takeMenu("line", 7)).toEqual({ at: { x: 970, y: 300 } });
    askMenu("line", 7, null);
    expect([askedHere(el(false)), askedHere(el(true))]).toEqual([true, false]);
    rightClick.ask = null;
    expect(src("App.svelte")).toContain('askMenu(on.kind, on.id, keys ? null : { x: e.clientX, y: e.clientY }, !!t.closest("[data-beside]"));');
    expect(src("ItemRow.svelte")).toContain('rowEl.closest("[data-away]") || !askedHere(rowEl)) return;');
  });
  it("asked by the keyboard from its line in the page, there too", () => {
    askMenu("line", 7, null, true);
    expect([askedHere(el(false)), askedHere(el(true))]).toEqual([false, true]);
    rightClick.ask = null;
    expect(src("App.svelte")).not.toContain('!keys && !!t.closest("[data-beside]")');
  });
  it("the board's keyboard ring is on the card alone, the drop's mark under the pointer alone", () => {
    for (const f of ["ItemRow.svelte", "IdeaRow.svelte"]) {
      expect(src(f), f).toContain("store.focus?.item === item.id && !inPage()");
      expect(src(f), f).toContain("itemDrag.target.id === item.id && !!itemDrag.target.beside === inPage()");
    }
  });
});

describe("a card as the board makes room", () => {
  it("another width is never taken in one frame: its right edge goes there, wider or narrower", () => {
    const wider = clips(262, 342);
    expect(wider.was).toBeNull();
    expect(wider.card![0]).toContain(" 80px ");
    expect(wider.card![1]).toContain(" -30px ");
    const back = clips(342, 262);
    expect(back.card).toBeNull();
    expect(back.was![0]).toContain(" -30px ");
    expect(back.was![1]).toContain(" 80px ");
  });
  it("its handle to widen it waits until its edge is there", () => {
    expect(src("NoteCard.svelte")).toMatch(/\.card:global\(\[data-easing\]\) \.grip,\s+:global\(\[data-easing\]\) \.card \.grip \{\s+opacity: 0;\s+transition: none;/);
    const width = src("cardWidth.ts");
    expect(width.indexOf('toggleAttribute("data-easing", true)')).toBeGreaterThan(width.indexOf("slot.append(was)"));
    expect(width.slice(width.indexOf("const end = "))).toContain('removeAttribute("data-easing")');
  });
  it("the one pressed is over the others, both ways, until they have landed", () => {
    expect(src("Board.svelte")).toMatch(/overOthers\(makingRoom\.card\);/);
    expect(src("Board.svelte")).toMatch(/above\.style\.zIndex = "3";/);
  });
  it("its name is measured again for as long as it is pointed at, whatever its width does", () => {
    expect(src("NoteCard.svelte")).toMatch(/if \(!head \|\| !\(inIt \|\| keyed \|\| menuOpen\)\) return;[\s\S]{0,300}new ResizeObserver\(measureCut\)/);
  });
  it("a name too long for its line has the count under it, in a wide card too", () => {
    expect(headWraps("Workshop", 442, true)).toBe(false);
    expect(headWraps("Workshop and everything that goes on its long shelves", 442, true)).toBe(true);
    // (Without its lines mark, "⋯" and the arrow keep more room.)
    expect(headWraps("Workshop, tools and the wood", 342, true)).toBe(false);
    expect(headWraps("Workshop, tools and the wood", 342, false)).toBe(true);
    expect(NARROW_HEAD).toBe(320);
  });
  it("Up next, it still says whose page is out", () => {
    const css = src("NoteCard.svelte").split("<style>")[1];
    expect(css.indexOf(".card.woke.turned {")).toBeGreaterThan(css.indexOf("  .card.woke {"));
  });
});

describe("the whole page back beside, by its button", () => {
  it("its writing goes with it: the sheet's editor waits until it has landed, but never when the window did it", () => {
    expect(src("App.svelte")).toMatch(/besideUi\.landing = keep;\s+page\.wholeGone\(\);/);
    expect(src("Sheet.svelte")).toMatch(/if \(!besideUi\.landing\) return void twoFrames\(wakes\);[\s\S]{0,300}setTimeout\(wakes, reduced\(\) \? 160 : 340\);\s+return \(\) => clearTimeout\(t\);/);
  });
  it("a line on more lines there than here fades, never drawn over the next one", () => {
    expect([rewrapped({ offsetHeight: 28 }, { offsetHeight: 50 }), rewrapped({ offsetHeight: 28 }, { offsetHeight: 28 }), rewrapped({ offsetHeight: 30 }, { offsetHeight: 28 })]).toEqual([true, false, false]);
    expect(src("pageMoves.ts")).toMatch(/if \(beside && on && rewrapped\(on, row\)\) apart\.push\(row\);\s+pair\(row, on\);/);
  });
});

describe("the sheet and what is round it", () => {
  it("its edge is pulled clear of the page's “+”", () => {
    const css = src("Sheet.svelte").split("<style>")[1];
    const [left, width] = [/\.is-out \.edge \{\s+left: (-?\d+)px;/.exec(css)![1], /\.is-out \.edge \{[^}]*width: (\d+)px;/.exec(css)![1]].map(Number);
    const beside = src("PagePaper.svelte").split(".beside .sheet {")[1];
    const [pad, room, size] = [/padding: 24px (\d+)px/.exec(beside)![1], /--plus-room: (\d+)px/.exec(beside)![1], /--plus-size: (\d+)px/.exec(beside)![1]].map(Number);
    expect(left + width).toBeLessThan(pad - room);
    expect(pad - room + size).toBeLessThanOrEqual(pad);
    expect(width).toBeGreaterThanOrEqual(14);
  });
  it("no card's words show through the note sizes; the way to the Archive gives its place beside a column or two", () => {
    expect(src("SizeControl.svelte")).not.toMatch(/opacity: 0\.\d/);
    expect(src("App.svelte")).toMatch(/\.stage\.board-tight ~ :global\(\.corner > \.to-archive\) \{\s+opacity: 0;/);
  });
  it("a Wall's bar goes straight to what it is once narrow, its chips out of its way first", () => {
    expect(src("besideRoom.ts")).toContain('p.col.toggleAttribute("data-chips-off", true);');
    expect(src("App.svelte")).toMatch(/data-chips-off\]\):not\(\.inbox-open\) \.top > \.zoom \{\s+grid-column: 1;/);
  });
  it("the board under a page takes its other width near the notes in sight only", () => {
    expect(src("App.svelte")).toMatch(/function laidUnder\(\) \{\s+store\.board\?\.still\?\.\(\);\s+store\.board\?\.farAhead\?\.\(\);/);
  });
  it("its last step says where the button is, in both languages", () => {
    const body = PAGE_TOURS.card.words.whole.body;
    expect(body).toContain("at the top right");
    expect((fr as unknown as Record<string, string>)[body]).toContain("en haut à droite");
  });
});
