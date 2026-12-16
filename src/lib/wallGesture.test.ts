// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// 1.5.0 pre-release audit G-M1, G-L1: a gesture whose pointerup never comes (the Win key, Alt+Tab,
// a dialog) ends as let go where it was last seen with its button held, once (`heldPress`); every
// Wall gesture and a note's picture carried out of its card use it; the lasso and the pan hold the
// keys and have their own Esc. By behaviour for the helper, by source for how the views use it.
import { describe, expect, it } from "vitest";
import { buttonBit, heldPress, type Held, type Pointerish } from "./wallGesture";

const SRC = import.meta.glob<string>(["/src/components/wall/WallView.svelte", "/src/components/NotePictures.svelte"], { query: "?raw", import: "default", eager: true });
const src = (p: string) => SRC[p].replace(/\r\n/g, "\n");
/** A function's body in the Wall's view, from its line to the next function at its depth. */
function fn(name: string): string {
  const v = src("/src/components/wall/WallView.svelte");
  const at = v.indexOf(`  function ${name}(`);
  expect(at).toBeGreaterThan(0);
  const next = v.slice(at + 1).search(/\n {2}(?:async )?function |\n {2}\/\*\*|\n {2}\/\/ /);
  return v.slice(at, at + 1 + next);
}

type Ev = Pointerish & { x: number };
const ev = (x: number, buttons: number, pointerId = 1, button = 0): Ev => ({ pointerId, button, buttons, x });

describe("buttonBit", () => {
  it("names each button's bit of `buttons`", () => {
    expect(buttonBit(0)).toBe(1);
    expect(buttonBit(1)).toBe(4);
    expect(buttonBit(2)).toBe(2);
    expect(buttonBit(3)).toBe(8);
    expect(buttonBit(4)).toBe(16);
    expect(buttonBit(-1)).toBe(1);
  });
});

describe("heldPress", () => {
  it("follows the moves while the button is held", () => {
    const seen: number[] = [];
    const ends: (number | null)[] = [];
    const h = heldPress<Ev>(ev(0, 1), (e) => seen.push(e.x), (l) => ends.push(l?.x ?? null));
    h.move(ev(10, 1));
    h.move(ev(20, 1 | 2));
    expect(seen).toEqual([10, 20]);
    expect(ends).toEqual([]);
  });

  it("a move without the button lets it go once, at the last point seen held", () => {
    const seen: number[] = [];
    const ends: (number | null)[] = [];
    const h = heldPress<Ev>(ev(0, 1), (e) => seen.push(e.x), (l) => ends.push(l?.x ?? null));
    h.move(ev(10, 1));
    h.move(ev(300, 0));
    h.move(ev(400, 0));
    h.move(ev(500, 1));
    h.lost({ pointerId: 1 });
    expect(seen).toEqual([10]);
    expect(ends).toEqual([10]);
  });

  it("let go before any move: no last point", () => {
    const ends: (number | null)[] = [];
    const h = heldPress<Ev>(ev(0, 1), () => {}, (l) => ends.push(l?.x ?? null));
    h.move(ev(50, 0));
    expect(ends).toEqual([null]);
  });

  it("the capture lost lets it go, only for its own pointer", () => {
    const ends: (number | null)[] = [];
    const h = heldPress<Ev>(ev(0, 1, 7), () => {}, (l) => ends.push(l?.x ?? null));
    h.move(ev(5, 1, 7));
    h.lost({ pointerId: 3 });
    expect(ends).toEqual([]);
    h.lost({ pointerId: 7 });
    h.lost({ pointerId: 7 });
    expect(ends).toEqual([5]);
  });

  it("another pointer's moves are let be, held or not", () => {
    const seen: number[] = [];
    const ends: (number | null)[] = [];
    const h = heldPress<Ev>(ev(0, 1, 2), (e) => seen.push(e.x), (l) => ends.push(l?.x ?? null));
    h.move(ev(10, 0, 1));
    h.move(ev(20, 1, 1));
    h.move(ev(30, 1, 2));
    expect(seen).toEqual([30]);
    expect(ends).toEqual([]);
  });

  it("a middle-button pan wants the middle button: the left one alone lets it go", () => {
    const ends: (number | null)[] = [];
    const h = heldPress<Ev>({ pointerId: 1, button: 1, buttons: 4 }, () => {}, (l) => ends.push(l?.x ?? null));
    h.move(ev(10, 4));
    h.move(ev(20, 4 | 1));
    expect(ends).toEqual([]);
    h.move(ev(30, 1));
    expect(ends).toEqual([20]);
  });
});

describe("heldPress lets go when the page loses the focus (fix audit H1)", () => {
  const blur = (on: EventTarget) => on.dispatchEvent(new Event("blur"));

  it("Alt+Tab with the button held: let go once, at the last point seen held, and nothing more", () => {
    const on = new EventTarget();
    const seen: number[] = [];
    const ends: (number | null)[] = [];
    const h = heldPress<Ev>(ev(0, 1), (e) => seen.push(e.x), (l) => ends.push(l?.x ?? null), undefined, on);
    h.move(ev(10, 1));
    blur(on);
    expect(ends).toEqual([10]);
    // (Back in Dobo: its moves, held or not, and another blur do nothing.)
    h.move(ev(900, 1));
    h.move(ev(950, 0));
    blur(on);
    expect(seen).toEqual([10]);
    expect(ends).toEqual([10]);
  });

  it("a press its gesture ended (pointerup, Esc): a later blur lets go of nothing", () => {
    const on = new EventTarget();
    const ends: (number | null)[] = [];
    const h = heldPress<Ev>(ev(0, 1), () => {}, (l) => ends.push(l?.x ?? null), undefined, on);
    h.move(ev(10, 1));
    h.done();
    blur(on);
    h.move(ev(20, 0));
    h.lost({ pointerId: 1 });
    expect(ends).toEqual([]);
  });

  it("a view's presses are listed until they end, and the view can let go of those still held (H3)", () => {
    const on = new EventTarget();
    const among = new Set<Held<Ev>>();
    const ends: string[] = [];
    const a = heldPress<Ev>(ev(0, 1, 1), () => {}, () => ends.push("a"), among, on);
    const b = heldPress<Ev>(ev(0, 1, 2), () => {}, () => ends.push("b"), among, on);
    expect(among.size).toBe(2);
    a.done();
    expect([...among]).toEqual([b]);
    for (const h of [...among]) h.letGo();
    expect(ends).toEqual(["b"]);
    expect(among.size).toBe(0);
    blur(on);
    expect(ends).toEqual(["b"]);
  });
});

describe("the Wall's gestures use it (source)", () => {
  it("every gesture's moves go through heldPress, ended as let go", () => {
    for (const g of ["grab", "widthGrab", "boxGrab", "cornerGrab", "turnGrab", "cropGrab", "startThread", "bendGrab", "drawZone", "startPan", "startLasso"]) {
      expect(fn(g), g).toMatch(/heldPress\(/);
      expect(fn(g), g).not.toMatch(/const move = \(ev: PointerEvent\) =>/);
    }
    expect(fn("grab")).toMatch(/\}, \(last\) => void end\(last\), presses\);/);
    const carry = src("/src/components/NotePictures.svelte");
    expect(carry).toMatch(/const \{ move, done \} = heldPress\(e, \(ev: PointerEvent\) => c\.move\(\{ x: ev\.clientX, y: ev\.clientY \}\), \(last\) => up\(last \?\? e\)\);/);
    expect(carry).toMatch(/end: \(\) => \{\n\s*window\.removeEventListener\("pointermove", move, true\);\n\s*done\(\);/);
  });

  it("each gesture is one of the view's presses and, as it ends its own way, is done with it (H1, H3)", () => {
    for (const g of ["grab", "widthGrab", "boxGrab", "cornerGrab", "turnGrab", "cropGrab", "startThread", "bendGrab", "drawZone", "startPan", "startLasso"]) {
      const f = fn(g);
      expect(f, g).toMatch(/, presses\);\n/);
      expect(f, g).toMatch(/removeEventListener\("pointermove", (?:held\.)?move\);\n\s*(?:held\.)?done\(\);/);
    }
    const v = src("/src/components/wall/WallView.svelte");
    expect(v).toMatch(/onDestroy\(\(\) => \{\n(?:\s*\/\/.*\n)*\s*for \(const h of \[\.\.\.presses\]\) h\.letGo\(\);/);
  });

  it("those that capture their pointer end on its capture lost, and stop listening", () => {
    for (const g of ["drawZone", "startPan", "startLasso"]) {
      const f = fn(g);
      expect(f, g).toMatch(/stage!\.addEventListener\("lostpointercapture", (?:held\.)?lost\);/);
      expect(f, g).toMatch(/stage\?\.removeEventListener\("lostpointercapture", (?:held\.)?lost\);/);
    }
  });

  it("G-L1: the lasso and the pan hold the keys while they go on and have their own Esc", () => {
    for (const g of ["startPan", "startLasso"]) {
      const f = fn(g);
      expect(f, g).toMatch(/store\.carrying = true;\n\s*rightClick\.carrying = true;/);
      expect(f, g).toMatch(/store\.carrying = false;\n\s*rightClick\.carrying = false;/);
      expect(f, g).toMatch(/const stopEsc = escCalls\(/);
      expect(f, g).toMatch(/stopEsc\(\);/);
    }
    // (The lasso's Esc: called off, the selection back as it was.)
    expect(fn("startLasso")).toMatch(/escCalls\(\(\) => \{\n\s*end\(\);\n\s*if \(mine\) selected = base;/);
  });

  it("the right button: a click until it has moved, then a pan; no capture before (the menu is the thing's)", () => {
    expect(fn("downFirst")).toMatch(/if \(e\.button === 2 && !touch\) return rightPress\(e\);/);
    const f = fn("rightPress");
    expect(f).toMatch(/heldPress\(e, /);
    expect(f).toMatch(/, presses\);\n/);
    expect(f).toMatch(/< CLICK_PX\) return;\n\s*off\(\);\n\s*rightDragged\(\);/);
    expect(f).toMatch(/startPan\(ev\.pointerId, from, 2\);/);
    expect(f).not.toContain("setPointerCapture");
    // (A thing picked for a thread: let go by a right-click, kept by the pan.)
    expect(f.slice(f.indexOf("const up ="))).toMatch(/off\(\);\n\s*threadOff\(\);/);
    expect(f.slice(f.indexOf("const held ="), f.indexOf("startPan("))).not.toContain("threadOff");
  });

  it("a right press on the paper keeps what is being typed; on a field it is the field's", () => {
    expect(src("/src/components/wall/WallView.svelte")).toContain("onmousedown={rightKeepsTyping}");
    expect(fn("rightKeepsTyping")).toMatch(/e\.button === 2 && live && browserMenuAllowed\(document\.activeElement\) && !browserMenuAllowed\(e\.target\)\) e\.preventDefault\(\);/);
  });

  it("a right-click held long keeps a new note that has no title yet: its menu takes the keyboard as the button comes up", () => {
    // (On a Wall the press leaves the keyboard in the title (above), so only the right-click itself
    // says the title was left for something in its note: 1.5.2 audit M1, the note went.)
    const card = import.meta.glob<string>("/src/components/NoteCard.svelte", { query: "?raw", import: "default", eager: true })["/src/components/NoteCard.svelte"];
    expect(card).toContain("oncontextmenucapture={() => (pressedAt = performance.now())}");
  });

  it("a right drag gives the keyboard back to the thing of the Wall it was on; no thing's menu mid-carry (1.5.2 audit L1, L3)", () => {
    expect(fn("rightPress")).toMatch(/\} else if \(now === document\.body && was\?\.isConnected && stage\?\.contains\(was\)\) \{[^}]*was\.focus\(\{ preventScroll: true \}\);/);
    expect(fn("openThingMenu")).toMatch(/if \(!mine \|\| rightClick\.carrying\) return;/);
  });

  it("a right press on an open menu's veil goes on to the Wall; turned over meanwhile, it ends (audit L1-L4)", () => {
    const f = fn("rightPress");
    expect(f).toMatch(/if \(!mine \|\| wallTour\.attached\) return off\(\);/);
    expect(f).toMatch(/\}, \(\) => \(off\(\), threadOff\(\)\), presses\);/);
    expect(f).toMatch(/if \(was && document\.activeElement === was\) caret\?\.\(\);/);
    const app = import.meta.glob<string>("/src/App.svelte", { query: "?raw", import: "default", eager: true })["/src/App.svelte"];
    expect([...app.matchAll(/class="ctx-veil[^\n]*veilPress\(e\)/g)].length).toBe(3);
  });
});
