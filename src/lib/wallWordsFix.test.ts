// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W2a fix round (design/canvas/audit/W2a.md): the rules that lived in WallView and
// WallWords, now pure helpers in wallLoose.ts, tested as they behave (M6): typing never lost when
// the Wall goes (H1), the keys that end typing, what a burst of nudges carries (M1), the hint on an
// empty Wall (M2), where T, Z and a paste put what they make and the bar over what is typed (M3),
// what Delete takes, Z (M7), a card's guessed height (L2); and, read from the source, how the
// components use them (a selected zone's outline above the cards, M4; the menus' room, M5; the
// lifted words, L1; the glow, L4; Search's headings, L5; the zone tool called off, L6; the menu's
// focus, L8).
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { Nudges } from "./wallNudge";
import { placeMenu } from "./contextmenu";
import { freeNear } from "./wallPick";
import { CARD_HEAD, CARD_LINE, WORDS_ROOM, ZONE_MIN, ZONE_PAD, ZONE_SIZE, barSpot, cardGuessH, carried, heldBurst, looseToRemove, spotInView, typingEnds, typingKey, wallBare, zoneAround, zoneSpot, type KeyLike } from "./wallLoose";
import type { Box } from "./arrange";

const src = (path: string) => (import.meta.glob<string>(["/src/App.svelte", "/src/components/**/*.svelte"], { query: "?raw", import: "default", eager: true })[path] ?? "").replace(/\r\n/g, "\n");
const key = (k: Partial<KeyLike>): KeyLike => ({ key: "", shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...k });

describe("H1: typing in place is never lost", () => {
  /** A box typed in: what is written, and its ends. */
  function box(kind: "heading" | "note" | "plain" | "zone" = "plain", focused = true) {
    const node = new EventTarget();
    let text = "";
    const ends: string[] = [];
    const t = typingEnds(node, { kind: () => kind, read: () => text, onEnd: (x) => ends.push(x), windowHasFocus: () => focused });
    return { node, t, ends, type: (x: string) => (text = x) };
  }
  const press = (node: EventTarget, k: Partial<KeyLike>) => {
    const e = Object.assign(new Event("keydown", { cancelable: true }), key(k));
    node.dispatchEvent(e);
    return e;
  };

  it("the box going with the Wall (a change of place that moves no focus) ends it, with what is written", async () => {
    const b = box("plain", false);
    b.type("Unsaved words");
    // (The window in the back: its blur is no end.)
    b.node.dispatchEvent(new Event("blur"));
    expect(b.ends).toEqual([]);
    b.t.destroy();
    expect(b.ends).toEqual(["Unsaved words"]);
  });

  it("ends once: Enter on a heading, then the box going, writes it once", async () => {
    const b = box("heading");
    b.type("Moodboard");
    const e = press(b.node, { key: "Enter" });
    expect(e.defaultPrevented).toBe(true);
    b.t.destroy();
    b.t.end();
    await Promise.resolve();
    expect(b.ends).toEqual(["Moodboard"]);
  });

  it("a click away (the window in front) ends it; another app in front does not", () => {
    const b = box("zone");
    b.type("Ideas");
    b.node.dispatchEvent(new Event("blur"));
    expect(b.ends).toEqual(["Ideas"]);
    const c = box("zone", false);
    c.node.dispatchEvent(new Event("blur"));
    expect(c.ends).toEqual([]);
  });

  it("ended from outside (WallView's `typingEnd`, the Wall no longer the one showing): once", async () => {
    const b = box();
    b.type("Later");
    b.t.end();
    b.t.end();
    b.t.destroy();
    await Promise.resolve();
    expect(b.ends).toEqual(["Later"]);
  });

  it("both boxes end through it, and WallView ends only the one typed in now (by its id)", () => {
    for (const f of ["/src/components/wall/WallWords.svelte", "/src/components/wall/WallZone.svelte"]) {
      const s = src(f);
      expect(s, f).toMatch(/const typing = typingEnds\(node, \{/);
      expect(s, f).toMatch(/onTyping\?\.\(typing\.end\);\n\s*return typing;/);
    }
    const v = src("/src/components/wall/WallView.svelte");
    expect(v).toMatch(/if \(!e \|\| e\.kind !== kind \|\| e\.id !== id \|\| e === endedEdit\) return;\n\s*endedEdit = e;/);
    // (Its state changed a moment later, out of the page's teardown, and only if no other edit
    // started meanwhile.)
    expect(v).toMatch(/await Promise\.resolve\(\);\n\s*if \(edit === e\) \{\n\s*edit = null;/);
    expect(v).toMatch(/if \(!mine && edit\)\n\s*untrack\(\(\) => \{[\s\S]{0,200}typingEnd\?\.\(\);/);
  });
});

describe("the keys that end typing in place", () => {
  it("Esc and Ctrl+Enter end any; Enter ends a heading and a zone's name, and is a new line in an aside or plain words", () => {
    for (const kind of ["heading", "note", "plain", "zone"] as const) {
      expect(typingKey(key({ key: "Escape" }), kind), kind).toBe("end");
      expect(typingKey(key({ key: "Enter", ctrlKey: true }), kind), kind).toBe("end");
      expect(typingKey(key({ key: "Enter", metaKey: true }), kind), kind).toBe("end");
      expect(typingKey(key({ key: "Enter", altKey: true }), kind), kind).toBeNull();
      expect(typingKey(key({ key: "a" }), kind), kind).toBeNull();
    }
    expect(typingKey(key({ key: "Enter" }), "heading")).toBe("end");
    expect(typingKey(key({ key: "Enter" }), "zone")).toBe("end");
    expect(typingKey(key({ key: "Enter" }), "note")).toBeNull();
    expect(typingKey(key({ key: "Enter" }), "plain")).toBeNull();
    // (Shift+Enter: a new line in words, a heading too; a zone's name has one line.)
    expect(typingKey(key({ key: "Enter", shiftKey: true }), "heading")).toBeNull();
    expect(typingKey(key({ key: "Enter", shiftKey: true }), "plain")).toBeNull();
    expect(typingKey(key({ key: "Enter", shiftKey: true }), "zone")).toBe("end");
  });
  it("never a key a composition takes (a dead key, an IME)", () => {
    expect(typingKey(key({ key: "Enter", isComposing: true }), "heading")).toBeNull();
    expect(typingKey(key({ key: "Escape", keyCode: 229 }), "zone")).toBeNull();
  });
});

describe("M1: a burst of nudges carries what it carried as it started", () => {
  const zone: Box = { x: 0, y: 0, w: 400, h: 300 };
  const inZone: Box = { x: 20, y: 60, w: 100, h: 80 };
  /** A card to the right that the zone, nudged right, comes to hold whole. */
  const beside: Box = { x: 430, y: 60, w: 100, h: 80 };

  it("a zone nudged 40 × 10 px over a card never picks it up, and it is ONE step", async () => {
    const off = new Map<string, { x: number; y: number }>();
    const writes: { ids: string[]; dx: number }[] = [];
    const nudges = new Nudges<string>(
      {
        show: (id, dx, dy) => off.set(id, { x: dx, y: dy }),
        write: async (ids, dx) => (writes.push({ ids: [...ids].sort(), dx }), true),
      },
      10_000,
    );
    const boxOf = (id: string, b: Box) => ({ id, box: { ...b, x: b.x + (off.get(id)?.x ?? 0), y: b.y + (off.get(id)?.y ?? 0) } });
    const held = (sel: ReadonlySet<string>) => carried(sel, [boxOf("zone", zone)], [boxOf("a", inZone), boxOf("b", beside)], false);
    const sel = new Set(["zone"]);
    let burst = null as ReturnType<typeof heldBurst<string>> | null;
    for (let i = 0; i < 40; i++) {
      burst = heldBurst(burst, sel, nudges.pending, held);
      nudges.add(burst.ids, 10, 0);
    }
    // (By now the zone, 400 px on, holds "b" whole: worked out again each time, it was picked up.)
    expect(held(sel).has("b")).toBe(true);
    await nudges.commit();
    expect(writes).toEqual([{ ids: ["a", "zone"], dx: 400 }]);
  });

  it("worked out again for a new burst (nothing waiting) and for another selection", () => {
    let n = 0;
    const held = (s: ReadonlySet<string>) => (n++, new Set([...s, `held${n}`]));
    const a = heldBurst(null, new Set(["z"]), false, held);
    expect(heldBurst(a, new Set(["z"]), true, held)).toBe(a);
    expect(heldBurst(a, new Set(["z"]), false, held)).not.toBe(a);
    expect(heldBurst(a, new Set(["z", "w"]), true, held).ids.has("w")).toBe(true);
    expect(n).toBe(3);
  });
});

describe("M2: the hint on an empty Wall", () => {
  it("only with nothing on it at all, and nothing typed or drawn there", () => {
    expect(wallBare(0, [], false)).toBe(true);
    expect(wallBare(0, [{ kind: "words" }], false)).toBe(false);
    expect(wallBare(0, [{ kind: "zone" }], false)).toBe(false);
    expect(wallBare(0, [{ kind: "picture" }], false)).toBe(false);
    expect(wallBare(2, [], false)).toBe(false);
    expect(wallBare(0, [], true)).toBe(false);
    // (A note's row of a note not drawn here: still empty.)
    expect(wallBare(0, [{ kind: "note" }], false)).toBe(true);
    expect(src("/src/components/wall/WallView.svelte")).toMatch(/let empty = \$derived\(wallBare\(cards\.length, rows, !!edit \|\| !!zoneDraw\)\);/);
  });
});

describe("M3: new words, a zone and pasted words always in view; the bar whole", () => {
  // (The room in view: 24 px in from the stage, clear of the top fade and the dock; world px.)
  const room: Box = { x: 100, y: 200, w: 600, h: 400 };
  const mid = { x: 400, y: 400 };

  it("T's words go in free room about the middle, inside the room", () => {
    const p = spotInView(mid, WORDS_ROOM, room, []);
    expect(p).toEqual({ x: 280, y: 380 });
    const taken: Box[] = [{ x: 250, y: 330, w: 300, h: 140 }];
    const q = spotInView(mid, WORDS_ROOM, room, taken);
    expect(q.x >= room.x && q.y >= room.y && q.x + WORDS_ROOM.w <= room.x + room.w && q.y + WORDS_ROOM.h <= room.y + room.h).toBe(true);
    expect(taken.some((b) => q.x < b.x + b.w && b.x < q.x + WORDS_ROOM.w && q.y < b.y + b.h && b.y < q.y + WORDS_ROOM.h)).toBe(false);
  });

  it("a full view: in the room all the same, over what is there (never pushed out of view)", () => {
    const full: Box[] = [{ x: 0, y: 0, w: 2000, h: 2000 }];
    const p = spotInView(mid, WORDS_ROOM, room, full);
    expect(p).toEqual({ x: 280, y: 380 });
    // (A room smaller than the thing (narrow, close in): at its top-left corner.)
    expect(spotInView({ x: 150, y: 220 }, ZONE_SIZE, { x: 100, y: 200, w: 120, h: 90 }, [])).toEqual({ x: 100, y: 200 });
  });

  it("freeNear only takes spots wholly in `within`", () => {
    const want = { x: 0, y: 0, w: 100, h: 50 };
    const p = freeNear(want, [{ x: -50, y: -50, w: 200, h: 150 }], 18, 40, 24, { x: -400, y: -400, w: 800, h: 450 });
    expect(p.y + 50).toBeLessThanOrEqual(50.5);
    expect(p.y).toBeLessThan(-50);
  });

  it("pasted words: where WallView's room puts them, the box their size", async () => {
    const s = await testStore("?boards=sample&wall=sample");
    const { wall } = await import("./wall.svelte");
    const board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
    const sizes: { w: number; h: number }[] = [];
    const r = (await wall.pasteWords(board, "Call the hallway", { x: 0, y: 0 }, (size) => (sizes.push(size), { x: 321.4, y: 654.6 })))!;
    expect([r.x, r.y]).toEqual([321, 655]);
    expect(sizes[0].w).toBeGreaterThan(0);
    await s.store.history.undo();
  });

  it("the bar: above the words, else under their first line, always between the top's fade and the dock", () => {
    const bar = { w: 200, h: 36 };
    const stage = { w: 380, top: 30, bottom: 200 };
    expect(barSpot({ x: 40, y: 120, line: 20 }, bar, stage)).toEqual({ x: 40, y: 76 });
    // (No room above: under the first line.)
    expect(barSpot({ x: 40, y: 50, line: 20 }, bar, stage)).toEqual({ x: 40, y: 78 });
    // (Near the dock: never over it.)
    expect(barSpot({ x: 40, y: 40, line: 160 }, bar, stage).y + bar.h).toBeLessThanOrEqual(200);
    // (Words above the stage: the bar still at its top, whole.)
    expect(barSpot({ x: 40, y: -90, line: 20 }, bar, stage).y).toBe(30);
    // (At the right edge: 8 px in.)
    expect(barSpot({ x: 300, y: 120, line: 20 }, bar, stage).x).toBe(380 - 200 - 8);
  });

  it("WallView uses them for T, Z and a paste, and for the bar", () => {
    const v = src("/src/components/wall/WallView.svelte");
    expect(v).toMatch(/startWords\(spotInView\(roomMiddle\(\), WORDS_ROOM, roomInView\(\), takenBoxes\(\)\), true\);/);
    expect(v).toMatch(/wall\.pasteWords\(board, text, roomMiddle\(\), \(size\) => spotInView\(roomMiddle\(\), size, roomInView\(\), takenBoxes\(\)\)\)/);
    expect(v).toMatch(/return barSpot\(/);
  });
});

describe("Delete takes words and zones, never a note", () => {
  it("of a selection of a note, words and a zone gone since: only the words", () => {
    const there = new Set(["w1", "z1"]);
    expect(looseToRemove(new Set<number | string>([7, "w1", "gone"]), (id) => there.has(id))).toEqual(["w1"]);
    expect(looseToRemove([7, 8], () => true)).toEqual([]);
  });

  it("on the wall: the note's row stays, the words go, ONE step", async () => {
    const s = await testStore("?boards=sample&wall=sample");
    const { wall } = await import("./wall.svelte");
    const board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
    const words = wall.itemsOf(board).find((r) => r.kind === "words")!;
    const note = wall.itemsOf(board).find((r) => r.kind === "note")!;
    const ids = looseToRemove(new Set<number | string>([note.note_id!, words.id]), (id) => wall.byId.has(id));
    expect(await wall.remove(ids)).toBe(true);
    expect(wall.byId.has(words.id)).toBe(false);
    expect(wall.byId.get(note.id)?.deleted_at ?? null).toBeNull();
    expect(await s.store.history.undo()).toBe("Removed from the wall");
    expect(wall.byId.has(words.id)).toBe(true);
    // (W5: visitors too, by their rows: wallLoose `offTheWall`, tested in wallKeys.test.ts.)
    expect(src("/src/components/wall/WallView.svelte")).toMatch(/const ids = offTheWall\(selected, \(id\) => wall\.byId\.has\(id\), visitorRow\);/);
  });
});

describe("M7: Z makes a zone, at every width", () => {
  let ui: typeof import("./wallUi.svelte").wallUi;
  let wallKey: typeof import("./wallKeyRun").wallKey;
  beforeAll(async () => {
    await testStore("?boards=sample&wall=sample");
    ({ wallUi: ui } = await import("./wallUi.svelte"));
    ({ wallKey } = await import("./wallKeyRun"));
  });
  afterEach(() => {
    ui.on = null;
    ui.hands = null;
  });
  const k = (o: Partial<KeyboardEvent>) => ({ key: "", code: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...o }) as KeyboardEvent;
  function hands() {
    const h = { step: vi.fn(), actual: vi.fn(), fit: vi.fn(), stage: () => null, view: () => ({ x: 0, y: 0, zoom: 1 }), glideIn: async () => {}, glideOut: async () => {}, reveal: vi.fn(), revealNote: vi.fn(), pan: vi.fn(), nudge: vi.fn(() => false), selected: () => 0, deselect: vi.fn(() => false), newNote: vi.fn(), put: async () => null, newWords: vi.fn(), newZone: vi.fn(), threadOff: () => false, rightPress: () => {}, remove: vi.fn(() => false), edit: vi.fn(() => false), paste: vi.fn(), pastePictures: async () => {}, dropPictures: async () => {}, pickPictures: async () => {} };
    ui.hands = h;
    ui.on = "main:work";
    return h;
  }

  it("Z, and AZERTY's Z (code KeyW); held down: one; Ctrl+Z goes on (Undo); Shift+Z nothing", () => {
    const h = hands();
    expect(wallKey(k({ key: "z", code: "KeyZ" }))).toBe(true);
    expect(wallKey(k({ key: "z", code: "KeyW" }))).toBe(true);
    expect(wallKey(k({ key: "z", code: "KeyZ", repeat: true }))).toBe(true);
    expect(h.newZone).toHaveBeenCalledTimes(2);
    expect(wallKey(k({ key: "z", code: "KeyZ", ctrlKey: true }))).toBe(false);
    expect(wallKey(k({ key: "Z", code: "KeyZ", shiftKey: true }))).toBe(false);
    expect(h.newZone).toHaveBeenCalledTimes(2);
  });

  it("round a selection: 24 px clear, room for its name above; never under the smallest zone", () => {
    const z = zoneAround([
      { x: 100, y: 200, w: 240, h: 120 },
      { x: 400, y: 260, w: 240, h: 200 },
    ])!;
    expect(z).toEqual({ x: 100 - ZONE_PAD.side, y: 200 - ZONE_PAD.top, w: 540 + 2 * ZONE_PAD.side, h: 260 + ZONE_PAD.top + ZONE_PAD.side });
    const small = zoneAround([{ x: 0, y: 0, w: 40, h: 10 }])!;
    expect([small.w, small.h]).toEqual([ZONE_MIN.w, ZONE_MIN.h]);
    // (Grown about the middle of what it holds: it still holds it.)
    expect(small.x <= 0 && small.y <= 0 && small.x + small.w >= 40 && small.y + small.h >= 10).toBe(true);
    expect(zoneAround([])).toBeNull();
  });

  it("nothing selected: 480 × 320 in free room in view; none there, the nearest free room, its name line then brought into view", () => {
    const room: Box = { x: 0, y: 0, w: 1000, h: 600 };
    expect(zoneSpot({ x: 500, y: 300 }, room, [])).toEqual({ at: { x: 260, y: 140 }, reveal: false });
    // (A narrow view: no room for it there; never laid over the heading and cards in it.)
    const narrow: Box = { x: 0, y: 0, w: 330, h: 150 };
    const taken: Box[] = [{ x: 0, y: 0, w: 330, h: 60 }];
    const z = zoneSpot({ x: 165, y: 75 }, narrow, taken);
    expect(z.reveal).toBe(true);
    expect(taken.some((b) => z.at.x < b.x + b.w && b.x < z.at.x + ZONE_SIZE.w && z.at.y < b.y + b.h && b.y < z.at.y + ZONE_SIZE.h)).toBe(false);
  });

  it("the dock's tip says Z; WallView makes it named in place, as the tool's (ONE step once named)", () => {
    expect(src("/src/components/wall/WallDock.svelte")).toMatch(/\{ icon: "zone", label: "Zone", tool: "zone", keys: "Z", wide: true \}/);
    const v = src("/src/components/wall/WallView.svelte");
    const fn = v.slice(v.indexOf("function newZone()"), v.indexOf("/** What is typed in ended"));
    expect(fn).toMatch(/zoneAround\(\[\.\.\.selected\]\.map\(boxOf\)/);
    expect(fn).toMatch(/zoneSpot\(roomMiddle\(\), roomInView\(\), takenBoxes\(true\)\)/);
    expect(fn).toMatch(/edit = \{ kind: "zone", id: null, \.\.\.box, style: \{ colour: wallUi\.zone \}, caret: null \};/);
  });
});

describe("L2: a card never measured is guessed from its lines", () => {
  it("its head and a line's height each; unknown: 200", () => {
    expect(cardGuessH(0)).toBe(CARD_HEAD);
    expect(cardGuessH(3)).toBe(CARD_HEAD + 3 * CARD_LINE);
    expect(cardGuessH(500)).toBe(CARD_HEAD + 60 * CARD_LINE);
    expect(cardGuessH(null)).toBe(200);
    expect(src("/src/components/wall/WallView.svelte")).toMatch(/const hOf = \(id: number\) => nearH\.get\(id\) \?\? Math\.max\(pulledH\(id\), lastHeights\.get\(id\) \?\? cardGuessH\(store\.itemsByNote\.peek\(id\)\?\.length \?\? null\)\);/);
  });
});

describe("M4, M5, L1, L4, L5, L6, L8: how the components draw and place them", () => {
  const v = src("/src/components/wall/WallView.svelte");

  it("M4: a selected zone's outline and handles above every card, moved with it", () => {
    expect(src("/src/components/wall/WallZone.svelte")).not.toMatch(/<WallSelection/);
    expect(v).toMatch(/\{#each zoneSels as z \(z\.key\)\}\n\s*<div class="zone-sel"/);
    expect(v).toMatch(/\.zone-sel \{[^}]*z-index: 99980;/);
    // (W4: with its name far away, drawn over the cards too.)
    expect(v).toMatch(/for \(const o of isNote\(id\) \? \[\] : \[selEls\.get\(id\), labelEls\.get\(id\)\]\) if \(o\) o\.style\.transform = el\.style\.transform;/);
    expect(v).toMatch(/for \(const x of \[el, selEls\.get\(id\)\]\)/);
  });

  it("M5: the menus' room reaches over the path bar: a zone's menu shows whole at 380 with the Now card", () => {
    // (The boxes measured at 380 × 760: the board's column from 443, the stage from 513 (247 px
    // tall), the menu 274 px, opened at the zone's name at y 622.)
    const stage = { left: 0, top: 513, right: 380, bottom: 760 };
    const col = { ...stage, top: 443 };
    expect(placeMenu({ x: 85, y: 622 }, 272, 274, stage).top + 274).toBeGreaterThan(stage.bottom);
    const p = placeMenu({ x: 85, y: 622 }, 272, 274, col);
    expect(p.top).toBeGreaterThanOrEqual(col.top + 8);
    expect(p.top + 274).toBeLessThanOrEqual(col.bottom - 8);
    expect(v).toMatch(/<\/div>\n<!-- \(Out of the stage's clip[^\n]*-->\n<WallMenus \{menus\} above=\{menusAbove\} \/>/);
    expect(src("/src/components/wall/WallMenus.svelte")).toMatch(/top: calc\(-1 \* var\(--above, 0px\)\);/);
    expect(src("/src/App.svelte")).toMatch(/\.board-box\.menus-up \{\n\s*z-index: 3;/);
  });

  it("L1: words carried are lifted as cards are", () => {
    expect(v).toMatch(/\.world :global\(\.words\.lifting\) \{\n\s*will-change: transform;\n\s*z-index: 99990 !important;/);
    expect(v).toMatch(/\.world :global\(\.words\.lifting \.sel\) \{\n\s*visibility: hidden;/);
  });

  it("L4: the glow's ring is 4 px on screen at any zoom", () => {
    for (const f of ["/src/components/wall/WallWords.svelte", "/src/components/wall/WallZone.svelte"]) {
      const s = src(f);
      expect(s, f).toMatch(/<span class="glow" style:--inv=\{1 \/ zoom\}/);
      expect(s, f).not.toMatch(/0 0 0 4px rgba/);
    }
  });

  it("L5: Search shows a heading in the serif, an aside in the italic", () => {
    const s = src("/src/components/Search.svelte");
    expect(s).toMatch(/class:heading=\{h\.look === "heading"\}/);
    expect(s).toMatch(/\.zone \.text,\n\s*\.heading \.text \{\n\s*font-family: var\(--serif\);/);
    expect(s).toMatch(/\.aside \.text \{\n\s*font-family: var\(--serif\);\n\s*font-style: italic;/);
  });

  it("L6: the zone tool makes nothing on a press called off (pointercancel, Esc)", () => {
    const fn = v.slice(v.indexOf("function drawZone("), v.indexOf("/** The words and zones selected taken off"));
    expect(fn).toMatch(/const off = \(\) => end\(false\);\n\s*const stopEsc = escCalls\(off\);/);
    expect(fn).toMatch(/stage!\.addEventListener\("pointercancel", off\);/);
    expect(fn).toMatch(/if \(make && mine\) edit = /);
  });

  it("L8: opened at the pointer, the menu itself takes the keyboard (no colour's tooltip over it)", () => {
    expect(src("/src/components/wall/WallThingMenu.svelte")).toMatch(/initial: \(\) => \(at && !byKey \? menuEl : /);
  });
});
