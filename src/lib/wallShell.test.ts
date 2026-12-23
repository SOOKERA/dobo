// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W1a, its shell: the size keys and Ctrl + wheel zoom the Wall and never write the note
// size while it shows; the side and the view saved only on an action (the switch, a gesture
// settled), never at mount; the board away under its Wall the Calendar's way (so no note has two
// live cards, and its own guards see it away) and its scroll back where it was; a Wall made ready
// out of sight out of reach; the switch only for a board and a space's main board; the texture's
// tile for the Wall's paper. (Read from the source where the page itself would be needed.)
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { BACKGROUNDS, type Look } from "./looks";

const src = (path: string) => (import.meta.glob<string>(["/src/App.svelte", "/src/components/**/*.svelte"], { query: "?raw", import: "default", eager: true })[path] ?? "").replace(/\r\n/g, "\n");

let wallUi: typeof import("./wallUi.svelte").wallUi;
let wallKey: typeof import("./wallKeyRun").wallKey;
let tileOf: typeof import("./paint.svelte").tileOf;
let LIVE: string;
beforeAll(async () => {
  await testStore("?wall=sample");
  ({ LIVE } = await import("./keys"));
  ({ wallUi } = await import("./wallUi.svelte"));
  ({ wallKey } = await import("./wallKeyRun"));
  ({ tileOf } = await import("./paint.svelte"));
});
afterEach(() => {
  vi.restoreAllMocks();
  wallUi.on = null;
  wallUi.hands = null;
});

describe("the size keys and the wheel on a Wall", () => {
  const key = (k: Partial<KeyboardEvent>) => ({ key: "", code: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...k }) as KeyboardEvent;
  function hands() {
    const h = { step: vi.fn(), actual: vi.fn(), fit: vi.fn(), stage: () => null, view: () => ({ x: 0, y: 0, zoom: 1 }), glideIn: async () => {}, glideOut: async () => {}, reveal: vi.fn(), revealNote: vi.fn(), pan: vi.fn(), nudge: () => false, selected: () => 0, deselect: () => false, newNote: vi.fn(), put: async () => null, newWords: vi.fn(), newZone: vi.fn(), threadOff: () => false, rightPress: () => {}, remove: () => false, edit: () => false, paste: vi.fn(), pastePictures: async () => {}, dropPictures: async () => {}, pickPictures: async () => {} };
    wallUi.hands = h;
    return h;
  }

  it("zoom the Wall: + and − (Ctrl too), Ctrl+0 for 100 %, Shift+1 to fit", () => {
    const h = hands();
    wallUi.on = "main:work";
    expect(wallKey(key({ key: "=", ctrlKey: true }))).toBe(true);
    expect(wallKey(key({ key: "-", ctrlKey: true }))).toBe(true);
    expect(wallKey(key({ key: "+" }))).toBe(true);
    expect(wallKey(key({ key: "-" }))).toBe(true);
    expect(h.step.mock.calls.map((c) => c[0])).toEqual([1, -1, 1, -1]);
    expect(wallKey(key({ key: "0", code: "Digit0", ctrlKey: true }))).toBe(true);
    expect(h.actual).toHaveBeenCalledTimes(1);
    expect(wallKey(key({ key: "!", code: "Digit1", shiftKey: true }))).toBe(true);
    expect(h.fit).toHaveBeenCalledTimes(1);
    // (Anything else goes on to the board's keys; the arrows with nothing selected move the view
    // since W5.)
    expect(wallKey(key({ key: "Enter" }))).toBe(false);
    expect(wallKey(key({ key: "z", code: "KeyZ", ctrlKey: true }))).toBe(false);
  });

  it("take nothing with no Wall showing; while typing, only Ctrl's", () => {
    const h = hands();
    expect(wallKey(key({ key: "=", ctrlKey: true }))).toBe(false);
    wallUi.on = "7";
    const was = globalThis.document;
    vi.stubGlobal("document", { ...was, activeElement: { tagName: "INPUT" } });
    expect(wallKey(key({ key: "-" }))).toBe(false);
    expect(wallKey(key({ key: "!", code: "Digit1", shiftKey: true }))).toBe(false);
    expect(h.step).not.toHaveBeenCalled();
    expect(wallKey(key({ key: "=", ctrlKey: true }))).toBe(true);
    expect(h.step).toHaveBeenCalledWith(1);
    vi.stubGlobal("document", was);
  });

  it("never change the note size while it shows: the size keys and Ctrl + wheel stop there", () => {
    const app = src("/src/App.svelte");
    expect(app).toMatch(/function stepSize\(dir: -1 \| 0 \| 1\) \{\n(?:\s*\/\/.*\n)*\s*if \(store\.over \|\| onboarding \|\| termsOpen \|\| wallUi\.shows\) return;/);
    expect(app).toMatch(/const wheel = \(e: WheelEvent\) => \{\n\s*if \(!e\.ctrlKey \|\| wallUi\.shows\) return;\n\s*stepSize/);
    // (The Wall's keys come first, the size keys after them.)
    expect(app.indexOf("wallKey(e)")).toBeGreaterThan(0);
    expect(app.indexOf("wallKey(e)")).toBeLessThan(app.indexOf("const size = (e.ctrlKey || e.metaKey) && !e.altKey ? sizeKey(e) : null;"));
    // (A Wall's own wheel: never the page's, never passive.)
    expect(src("/src/components/wall/WallView.svelte")).toMatch(/addEventListener\("wheel", on, \{ passive: false \}\)/);
  });
});

describe("saved only on an action", () => {
  it("the side: by the switch only (App's toWall and toColumns); the notes' first rows: by the switch only", () => {
    const app = src("/src/App.svelte");
    expect(app.match(/wall\.setSide\(/g)).toHaveLength(2);
    expect(app).toMatch(/async function toWall\(save = true, unseen = false\) \{[\s\S]*?if \(save\) void wall\.setSide\(key, "wall"\);[\s\S]*?void wall\.open\(key/);
    expect(app).toMatch(/async function toColumns\(glide = true, save = true\) \{[\s\S]*?if \(save\) void wall\.setSide\(key, "columns"\);/);
    expect(app.match(/void wall\.open\(/g)).toHaveLength(1);
    // (The tour turns a Wall back at once, never as a side picked.)
    expect(app).toMatch(/if \(wallUi\.on\) void toColumns\(false, false\);/);
  });

  it("the view: once a gesture of yours rests, never at mount", () => {
    const view = src("/src/components/wall/WallView.svelte");
    expect(view).not.toMatch(/setSide|wall\.open\(|setSetting/);
    // (The fourth: a move still waiting to be saved as the Wall's own tour starts, saved then, so
    // the tour's own moves never are: `tourCamera.flush`.)
    expect(view.match(/wall\.saveCamera\(/g)).toHaveLength(4);
    expect(view).toMatch(/flush: \(\) => \{\n\s*if \(saveTimer === undefined\) return;\n\s*clearTimeout\(saveTimer\);\n\s*saveTimer = undefined;\n\s*void wall\.saveCamera\(board, cam\);/);
    // (Else only the first opening's camera, the switch's.)
    expect(view).toMatch(/if \(first\) \{\n[^\n]*\n\s*else void wall\.saveCamera\(board, cam\);/);
    expect(view).toMatch(/function moveTo\(c: Camera, save = true\) \{[\s\S]*?saveTimer = setTimeout\(\(\) => \{\n\s*saveTimer = undefined;\n\s*void wall\.saveCamera\(board, cam\);\n\s*\}, 400\);/);
    // (A move still waiting to be saved as the Wall goes (another place within 400 ms): saved then,
    // only that one; nothing for a Wall that was only rehearsed or made ready.)
    expect(view).toMatch(/onDestroy\(\(\) => \{[\s\S]*?if \(saveTimer !== undefined\) void wall\.saveCamera\(board, cam\);/);
    // (Its hands go on `wallUi` only while it is the Wall showing; its camera at mount is read, not
    // written.)
    expect(view).toMatch(/\$effect\(\(\) => \{\n\s*if \(!live\) return;\n\s*wallUi\.hands = hands;/);
    expect(view).toMatch(/let cam = \$state\.raw<Camera>\(untrack\(\(\) => wall\.camera\(board\) \?\? homeCamera\(/);
  });

  it("rehearsed off the page with the big views", () => {
    const app = src("/src/App.svelte");
    expect(app).toMatch(/\[WallView, \{ board: "main:work" \}\]/);
    expect(app).toMatch(/\[WallBar, \{ space: "work" \}\]/);
  });
});

describe("the board under its Wall", () => {
  it("goes away the Calendar's way, out of reach, its scroll kept and given back", () => {
    const app = src("/src/App.svelte");
    expect(app).toMatch(/function boardAway\(on: boolean\) \{[\s\S]*?wallScroll = scroller\?\.scrollTop \?\? 0;[\s\S]*?b\.setAttribute\("data-away", ""\);\n\s*setShield\(b, true\);/);
    expect(app).toMatch(/boardAway\(false\);\n\s*await tick\(\);\n\s*if \(scroller\) scroller\.scrollTop = wallScroll;/);
    // (The CSS that takes a place out of reach is the board's own, `.board-place[data-away]`.)
    expect(app).toMatch(/\.board-place:global\(\[data-away\]\),\n\s*\.calendar-place:global\(\[data-away\]\) \{/);
  });

  it("so a note never has two live cards: the board's away, a Wall not showing is away too", () => {
    expect(LIVE).toContain("[data-away] *");
    const app = src("/src/App.svelte");
    expect(app).toMatch(/class="wall-host looks"[\s\S]*?data-away=\{wallLive \? null : ""\}/);
    // (Board's own guards look for `.board-place[data-away]`: its spots are read only once back, and never from one on its way out.)
    expect(src("/src/components/Board.svelte")).toMatch(/spots: \(\) => \{\n\s*if \(!boardEl\?\.isConnected \|\| width <= 0 \|\| boardEl\.closest\("\.board-place\[data-away\], \.place\[data-leaving\]"\)\) return null;/);
    // (A card out of sight never glows nor takes a new note's title.)
    const card = src("/src/components/NoteCard.svelte");
    expect(card).toMatch(/if \(cardEl\.closest\("\[data-away\]"\)\) return;/);
    expect(card).toMatch(/if \(cardEl\?\.closest\("\[data-away\]"\)\) return;/);
  });

  it("a Wall made ready out of sight is out of reach (`setShield`) and never under the notes' size", () => {
    const app = src("/src/App.svelte");
    expect(app).toMatch(/if \(h\) setShield\(h, !wallLive\);/);
    // (The Wall and the notes' scroll share one box; the Wall is not inside `.scroll > .zoom`.)
    expect(app).toMatch(/<div class="board-box" class:menus-up=\{wallUi\.menusUp && !!wallUi\.on\} bind:this=\{boardBox\}>\n\s*<div class="scroll"/);
    const scrollEnd = app.indexOf("<!-- The board's Wall: over the notes");
    expect(scrollEnd).toBeGreaterThan(app.indexOf('<div class="board-box"'));
  });
});

describe("the switch", () => {
  it("only for a board (never a folder) and a space's main board (never All; wallShellFix: `stripSwitch`)", () => {
    expect(src("/src/components/places/PlaceBar.svelte")).toMatch(/let board = \$derived\(place\.kind === "board"\);[\s\S]*\{#if board\}\n\s*<span class="side" data-tour=\{onPage \? null : "wall"\}[^>]*><WallSwitch on=\{onWall\} page=\{pageOn\} level=\{fits\.level\} board=\{placeKey\(place\.id\)\} \/><\/span>/);
    expect(src("/src/components/InboxStrip.svelte")).toMatch(/let mainSwitch = \$derived\(stripSwitch\(\{ view: store\.view, open: !!store\.openPlace, wall: onWall, calendar: store\.calendar\.open \}\)\);/);
  });

  it("its level from the bar's own width (`barFit`), never from a Wall's last width", () => {
    for (const path of ["/src/components/places/PlaceBar.svelte", "/src/components/wall/WallBar.svelte"]) {
      const bar = src(path);
      expect(bar, path).toMatch(/barFit\(\{ bar: barW(,| - \(onPage \? TOOLS : 0\) - \(besideBtn \? 30 \+ BAR_GAP : 0\),)/);
      expect(bar, path).not.toMatch(/wallUi\.narrow/);
    }
  });
});

describe("the Wall's paper", () => {
  it("each texture has its tile (its size never scaled); plain, watercolour and a photo have none", () => {
    const sizes: Record<string, number> = { paper: 256, dotted: 18, cork: 256, kraft: 512, terrazzo: 280, blueprint: 100, felt: 256, linen: 512, plaster: 512 };
    for (const b of BACKGROUNDS) {
      const l: Look = { bg: b.key, colour: b.palette[0]?.name ?? "", held: "auto" } as Look;
      const t = tileOf(l);
      if (b.key === "plain" || b.key === "watercolour" || b.key === "picture") expect(t, b.key).toBeNull();
      else expect(t?.size, b.key).toBe(sizes[b.key]);
    }
  });
});
