// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The shield and quietOut (lib/shield.ts): out of reach without `inert`. Smooth round, G0.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { COVERED, LEAVING, NOT_OFF, isCovered, isOff, isUnreachable, quietOut, resetShieldForTests, returnTo, setShield, setShieldHome, shield, startShield } from "./shield";

// ---- A page small enough to follow: elements, focus and its events ----
class Doc extends EventTarget {
  activeElement: El | null = null;
  body: El;
  constructor() {
    super();
    this.body = new El(this, "body");
  }
}
class El extends EventTarget {
  attrs = new Map<string, string>();
  kids: El[] = [];
  parent: El | null = null;
  tabIndex = 0;
  focusable = false;
  constructor(
    public ownerDocument: Doc,
    public name: string,
  ) {
    super();
  }
  add(name: string, focusable = false): El {
    const k = new El(this.ownerDocument, name);
    k.parent = this;
    k.focusable = focusable;
    this.kids.push(k);
    return k;
  }
  setAttribute(k: string, v: string) {
    this.attrs.set(k, String(v));
  }
  getAttribute(k: string) {
    return this.attrs.get(k) ?? null;
  }
  removeAttribute(k: string) {
    this.attrs.delete(k);
  }
  hasAttribute(k: string) {
    return this.attrs.has(k);
  }
  get isConnected(): boolean {
    let e: El = this;
    while (e.parent) e = e.parent;
    return e === this.ownerDocument.body;
  }
  contains(o: El | null): boolean {
    for (let e = o; e; e = e.parent) if (e === this) return true;
    return false;
  }
  matches(sel: string): boolean {
    return sel.split(",").some((s) => {
      const m = /^\[([\w-]+)\]$/.exec(s.trim());
      return !!m && this.attrs.has(m[1]);
    });
  }
  closest(sel: string): El | null {
    for (let e: El | null = this; e; e = e.parent) if (e.matches(sel)) return e;
    return null;
  }
  querySelectorAll(): El[] {
    const out: El[] = [];
    const walk = (e: El) => e.kids.forEach((k) => (k.focusable && out.push(k), walk(k)));
    walk(this);
    return out;
  }
  getClientRects() {
    return [1];
  }
  focus() {
    move(this.ownerDocument, this);
  }
  blur() {
    if (this.ownerDocument.activeElement === this) move(this.ownerDocument, null);
  }
}
function fire(doc: Doc, type: string, target: El, related: El | null) {
  const ev = new Event(type);
  Object.defineProperty(ev, "target", { value: target });
  Object.defineProperty(ev, "relatedTarget", { value: related });
  doc.dispatchEvent(ev);
}
function move(doc: Doc, to: El | null) {
  const from = doc.activeElement;
  doc.activeElement = to;
  if (from) fire(doc, "focusout", from, to);
  if (to && doc.activeElement === to) fire(doc, "focusin", to, from);
}
const H = (e: El) => e as unknown as HTMLElement;
const swallowed = (el: El, type: string) => {
  const ev = new Event(type, { cancelable: true });
  el.dispatchEvent(ev);
  return ev.defaultPrevented;
};
const frames = () => new Promise((r) => setTimeout(r, 60));

let doc: Doc, board: El, row: El, view: El, viewBtn: El, viewField: El;
beforeEach(() => {
  resetShieldForTests();
  doc = new Doc();
  board = doc.body.add("under");
  row = board.add("row", true);
  view = doc.body.add("view");
  viewBtn = view.add("viewBtn", true);
  viewField = view.add("viewField", true);
  startShield(doc as unknown as Document);
});
afterEach(() => {
  setShield(H(board), false);
});

describe("shield (a cover without inert)", () => {
  it("marks the part covered and hidden from screen readers, and lets it go as it was", () => {
    board.setAttribute("aria-hidden", "false");
    setShield(H(board), true);
    expect(board.hasAttribute(COVERED)).toBe(true);
    expect(board.getAttribute("aria-hidden")).toBe("true");
    expect(isCovered(H(row))).toBe(true);
    expect(isUnreachable(H(row))).toBe(true);
    expect(isOff(H(row))).toBe(false);
    setShield(H(board), true); // (twice: once)
    setShield(H(board), false);
    expect(board.hasAttribute(COVERED)).toBe(false);
    expect(board.getAttribute("aria-hidden")).toBe("false");
    expect(isUnreachable(H(row))).toBe(false);
    board.removeAttribute("aria-hidden");
    setShield(H(board), true);
    setShield(H(board), false);
    expect(board.hasAttribute("aria-hidden")).toBe(false);
  });

  it("swallows presses, clicks, wheels, right-clicks and keys only while covered", () => {
    for (const ty of ["pointerdown", "mousedown", "click", "dblclick", "contextmenu", "wheel", "keydown"]) expect(swallowed(board, ty)).toBe(false);
    setShield(H(board), true);
    for (const ty of ["pointerdown", "mousedown", "click", "dblclick", "contextmenu", "wheel", "keydown"]) expect(swallowed(board, ty)).toBe(true);
    setShield(H(board), false);
    // (No wheel listener left on the board: its scrolling stays on the fast path.)
    expect(swallowed(board, "wheel")).toBe(false);
  });

  it("as an action: follows its value, and lets go when destroyed", () => {
    const a = shield(H(board), false);
    expect(board.hasAttribute(COVERED)).toBe(false);
    a.update(true);
    expect(board.hasAttribute(COVERED)).toBe(true);
    a.destroy();
    expect(board.hasAttribute(COVERED)).toBe(false);
  });

  it("focus landing under the cover goes back where it came from", () => {
    setShieldHome(() => H(view));
    setShield(H(board), true);
    viewField.focus();
    row.focus(); // (a `.focus()` from code, a click: an inert control would have refused it)
    expect(doc.activeElement).toBe(viewField);
  });

  it("…else to the view's last focused control, else its first", () => {
    setShieldHome(() => H(view));
    viewField.focus();
    setShield(H(board), true);
    viewField.blur();
    row.focus(); // (from nowhere)
    expect(doc.activeElement).toBe(viewField);
    resetShieldForTests();
    startShield(doc as unknown as Document);
    setShieldHome(() => H(view));
    doc.activeElement = null;
    row.focus();
    expect(doc.activeElement).toBe(viewBtn);
  });

  it("…and with no view on top, nowhere (the Calendar out of sight)", () => {
    setShield(H(board), true);
    row.focus();
    expect(doc.activeElement).toBe(null);
  });

  it("covering what has the keyboard: hidden from screen readers once the view has taken it", () => {
    setShieldHome(() => H(view));
    row.focus();
    setShield(H(board), true);
    // (Chrome refuses aria-hidden over a focused element.)
    expect(board.hasAttribute("aria-hidden")).toBe(false);
    viewBtn.focus();
    expect(board.getAttribute("aria-hidden")).toBe("true");
  });

  it("…and if no view takes it within two frames, it is sent to the view", async () => {
    setShieldHome(() => H(view));
    row.focus();
    setShield(H(board), true);
    await frames();
    expect(doc.activeElement).toBe(viewBtn);
    expect(board.getAttribute("aria-hidden")).toBe("true");
  });

  it("uncovered at once: the board takes the keyboard again in the same task", () => {
    setShieldHome(() => H(view));
    setShield(H(board), true);
    setShield(H(board), false);
    row.focus();
    expect(doc.activeElement).toBe(row);
  });
});

describe("quietOut (Svelte's inert on the way out, without the restyle)", () => {
  it("takes Svelte's inert: marked leaving, hidden, guarded; read back as inert", () => {
    const body = H(board);
    const a = quietOut(body);
    body.inert = true;
    expect(body.inert).toBe(true);
    expect(board.hasAttribute(LEAVING)).toBe(true);
    expect(board.hasAttribute("inert")).toBe(false);
    expect(board.getAttribute("aria-hidden")).toBe("true");
    expect(isOff(H(row))).toBe(true);
    expect(isCovered(H(row))).toBe(false);
    expect(swallowed(board, "click")).toBe(true);
    // An intro turned back: Svelte sets it back.
    body.inert = false;
    expect(body.inert).toBe(false);
    expect(board.hasAttribute(LEAVING)).toBe(false);
    expect(board.hasAttribute("aria-hidden")).toBe(false);
    expect(swallowed(board, "click")).toBe(false);
    a.destroy();
    expect(Object.prototype.hasOwnProperty.call(body, "inert")).toBe(false);
  });

  it("lets go of the keyboard inside it (a microtask later, its blur fired)", async () => {
    const body = H(board);
    quietOut(body);
    row.focus();
    let blurred = false;
    doc.addEventListener("focusout", () => (blurred = true));
    body.inert = true;
    expect(board.hasAttribute("aria-hidden")).toBe(false);
    await Promise.resolve();
    await Promise.resolve();
    expect(blurred).toBe(true);
    expect(doc.activeElement).toBe(null);
    expect(board.getAttribute("aria-hidden")).toBe("true");
  });

  it("covered and leaving at once: each marker goes on its own", () => {
    const body = H(board);
    quietOut(body);
    setShield(body, true);
    body.inert = true;
    setShield(body, false);
    expect(board.hasAttribute(LEAVING)).toBe(true);
    expect(board.getAttribute("aria-hidden")).toBe("true");
    expect(swallowed(board, "click")).toBe(true);
    body.inert = false;
    expect(board.hasAttribute("aria-hidden")).toBe(false);
  });

  it("focus can't land in what is leaving", () => {
    const body = H(board);
    quietOut(body);
    viewBtn.focus();
    body.inert = true;
    row.focus();
    expect(doc.activeElement).toBe(viewBtn);
  });
});

describe("the markers read by the rest of the app", () => {
  it("still count the old inert", () => {
    board.setAttribute("inert", "");
    expect(isCovered(H(row)) && isOff(H(row)) && isUnreachable(H(row))).toBe(true);
    board.removeAttribute("inert");
    expect(isUnreachable(H(row))).toBe(false);
    expect(isUnreachable(null)).toBe(false);
  });
  it("NOT_OFF is the live page's selector", () => {
    expect(NOT_OFF).toBe(":not([inert]):not([data-leaving])");
  });
  it("returnTo: where it came from inside the view, else the last, else the first, else nothing", () => {
    const first = (r: HTMLElement) => (r === H(view) ? H(viewBtn) : null);
    expect(returnTo(H(viewField), H(view), null, first)).toBe(H(viewField));
    // (Came from the board under the cover: not back there.)
    setShield(H(board), true);
    expect(returnTo(H(row), H(view), H(viewField), first)).toBe(H(viewField));
    expect(returnTo(H(row), H(view), null, first)).toBe(H(viewBtn));
    expect(returnTo(H(row), null, null, first)).toBe(null);
    // (No view on top: back where it came from, if that is reachable.)
    expect(returnTo(H(viewField), null, null, first)).toBe(H(viewField));
    // (A view that is itself leaving can't take it.)
    view.setAttribute(LEAVING, "");
    expect(returnTo(H(row), H(view), null, first)).toBe(null);
  });
});
