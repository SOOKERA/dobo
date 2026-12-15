// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The breakage fix round, covers (design/app-audit/break-audit/covers.md, calendar.md L1):
// Settings held at its end only by a scroll that went down to it (M1), every section in what
// screen readers see once Settings is calm (M2), Search's and New note's veils out of reach as
// they fade like every leaving view (L1), the Style panel closed only under a view the user
// opened (L2), the first Tab a frame early moving on from the view's first control (L4), Tab
// into a part on its way out going on past it (calendar L1).
import { afterEach, describe, expect, it, vi } from "vitest";
import { holdsEnd } from "./settingsRoom";
import { LEAVING, COVERED, pastLeaving, quietOut, resetShieldForTests, startShield } from "./shield";
import { modal, tabStep } from "./modal";

const SRC = import.meta.glob<string>(["/src/components/*.svelte", "/src/components/style/**/*.svelte", "/src/App.svelte"], { query: "?raw", import: "default", eager: true });
const src = (path: string) => SRC[path];
const settings = () => src("/src/components/Settings.svelte");
/** A function's body in a component's code. */
const body = (s: string, head: string) => {
  const at = s.indexOf(head);
  expect(at, head).toBeGreaterThan(-1);
  return s.slice(at, s.indexOf("\n  }\n", at));
};

afterEach(() => {
  vi.unstubAllGlobals();
  resetShieldForTests();
});

// ---- A small page: a tree in document order, attributes, controls and focus ----
let doc: Doc;
class El extends EventTarget {
  parentElement: El | null = null;
  kids: El[] = [];
  attrs = new Map<string, string>();
  connected = true;
  disabled = false;
  focus = vi.fn(() => void (doc.activeElement = this));
  blur = vi.fn(() => void (doc.activeElement === this && (doc.activeElement = doc.body)));
  /** A control (button, field…): what `querySelectorAll` of controls finds. */
  constructor(
    public name = "",
    public tabIndex = -1,
    public ctl = false,
  ) {
    super();
  }
  add(name = "", tab?: number): El {
    const k = new El(name, tab ?? -1, tab != null);
    k.parentElement = this;
    this.kids.push(k);
    return k;
  }
  get isConnected(): boolean {
    let e: El = this;
    while (e.parentElement) e = e.parentElement;
    return e.connected;
  }
  get ownerDocument() {
    return doc as unknown as Document;
  }
  setAttribute(k: string, v: string) {
    this.attrs.set(k, v);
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
  matches(sel: string) {
    return sel.split(",").some((s) => {
      const m = /^\[([\w-]+)\]$/.exec(s.trim());
      return !!m && this.attrs.has(m[1]);
    });
  }
  closest(sel: string): El | null {
    for (let e: El | null = this; e; e = e.parentElement) if (e.matches(sel)) return e;
    return null;
  }
  contains(o: El | null) {
    for (let e = o; e; e = e.parentElement) if (e === this) return true;
    return false;
  }
  /** Every element under it, in document order. */
  all(): El[] {
    return this.kids.flatMap((k) => [k, ...k.all()]);
  }
  querySelectorAll() {
    return this.all().filter((e) => e.ctl);
  }
  querySelector() {
    return null;
  }
  compareDocumentPosition(o: El): number {
    if (this.contains(o)) return 16 | 4;
    if (o.contains(this)) return 8 | 2;
    const order = doc.body.all();
    return order.indexOf(o) > order.indexOf(this) ? 4 : 2;
  }
  getClientRects() {
    return [{}];
  }
  checkVisibility() {
    return true;
  }
}
class Doc extends EventTarget {
  body = new El("body");
  activeElement: El | null = this.body;
  querySelectorAll(sel: string) {
    // (No toast here: modal.ts' `[data-modal-also]`.)
    return sel.includes("data-modal-also") ? [] : this.body.querySelectorAll();
  }
  getElementById() {
    return null;
  }
}
function newPage(): El {
  doc = new Doc();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", new EventTarget());
  return doc.body;
}
const H = (n: El) => n as unknown as HTMLElement;
class Key extends Event {
  key: string;
  shiftKey: boolean;
  ctrlKey = false;
  altKey = false;
  metaKey = false;
  constructor(type: string, init: { key?: string; shiftKey?: boolean } = {}) {
    super(type, { bubbles: true, cancelable: true });
    this.key = init.key ?? "";
    this.shiftKey = !!init.shiftKey;
  }
}

describe("Settings held at its end only by a scroll that went down to it (break fix, covers M1)", () => {
  // (A page 8 000 px tall in a window 827 px tall: the end at 7 173.)
  const H0 = 8000;
  const C = 827;
  const END = H0 - C;
  /** Scrolls through `tops`, from `from`, the hold `on` before: the hold after each. */
  const run = (on: boolean, from: number, tops: number[]) => {
    let last = from;
    return tops.map((top) => {
      on = holdsEnd(on, last, top, H0, C);
      last = top;
      return on;
    });
  };

  it("a smooth scroll that starts at the very end (F1 › Help, “See them”, the crumb) is never pulled back", () => {
    // (Its first frames move a pixel or two, still "at the bottom": the audit's trace.)
    expect(run(false, END, [7171, 7169, 7072, 6800, 2788])).toEqual([false, false, false, false, false]);
  });
  it("the wheel or the scrollbar down to the very bottom holds it; a little short doesn't", () => {
    expect(run(false, 0, [300, 3000, END - 40, END])).toEqual([false, false, false, true]);
    expect(run(false, 0, [END - 3])).toEqual([false]);
  });
  it("held, it stays held as sections take their real height (the page kept at its end)", () => {
    expect(run(true, END, [END, END + 120, END + 80])).toEqual([true, true, true]);
  });
  it("any scroll the page starts itself lets it go first: a jump to a section, the crumb to the top", () => {
    const s = settings();
    expect(body(s, "function place(key: Key, smooth: boolean) {")).toMatch(/end\.on = false;\s*sheetEl\.scrollTo\(/);
    expect(body(s, "function toTop() {")).toMatch(/end\.on = false;\s*sheetEl\?\.scrollTo\(/);
    expect(body(s, "function goTo(key: Key) {")).toMatch(/end\.on = false;/);
    // (Nothing else turns it on but End and `holdsEnd`, lib/settingsRoom.ts' EndHold.)
    expect([...s.matchAll(/end\.on = true/g)].length).toBe(1);
  });
});

describe("every Settings section in what screen readers see once calm (break fix, covers M2)", () => {
  it("each one is drawn for good in calm moments (`.kept`), set aside only for a switch or a new width and kept again (fixes 2, covers L1)", () => {
    const s = settings();
    expect(s).toMatch(/sec\.classList\.add\("kept"\);/);
    expect(s).not.toMatch(/classList\.remove\("kept"\)/);
    expect(s).toMatch(/const any = setAside\(el, inSight, document\.activeElement\);\s*if \(any\) keepRest\(\);/);
    expect(s).not.toMatch(/"draw"/);
  });
  it("kept, it is contained as `auto` draws it, so it looks the same to the pixel", () => {
    const c = settings().slice(settings().indexOf("<style")).replace(/\/\*[\s\S]*?\*\//g, "");
    expect(c).toMatch(/section:global\(\.kept\) \{\s*content-visibility: visible;\s*contain: layout style paint;\s*\}/);
    // (Not made yet: its kept height alone, even when kept or whole.)
    expect(c.indexOf("section.later,")).toBeGreaterThan(c.indexOf("section:global(.kept)"));
  });
});

describe("a press during a view's fade is swallowed everywhere, the wheel goes to the board (break fix, covers L1)", () => {
  it("Search's and New note's veils are out of reach as they fade, as their dialogs and every leaving view", () => {
    expect(src("/src/components/Search.svelte")).toMatch(/<div class="veil".*transition:veil\|global use:quietOut><\/div>/);
    expect(src("/src/components/Templates.svelte")).toMatch(/<div class="veil".*transition:veil\|global use:quietOut><\/div>/);
  });
  it("a veil fading out swallows a press and a click (they ticked a line under it before)", () => {
    const page = newPage();
    const veil = page.add("veil");
    quietOut(H(veil));
    (veil as unknown as { inert: boolean }).inert = true;
    expect(veil.hasAttribute(LEAVING)).toBe(true);
    for (const type of ["pointerdown", "mousedown", "click"]) {
      const e = new Event(type, { bubbles: true, cancelable: true });
      veil.dispatchEvent(e);
      expect(e.defaultPrevented, type).toBe(true);
    }
    // (Gone: nothing left on it.)
    (veil as unknown as { inert: boolean }).inert = false;
    const e = new Event("click", { bubbles: true, cancelable: true });
    veil.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });
});

describe("the Style panel closes only under a view the user opened (break fix, covers L2)", () => {
  const app = () => src("/src/App.svelte");
  it("not under one that opens by itself: Tidy from a notification, the picture viewer", () => {
    const a = app();
    const asked = /let askedCover = \$derived\(([^;]*)\);/.exec(a)?.[1] ?? "";
    expect(asked).toMatch(/\(tidyOpen && !tidyByItself\)/);
    expect(asked).not.toMatch(/viewer/);
    for (const v of ["settingsOpen", "searchOpen", "store.archiveOpen", "reportOpen", "whatsNew", "store.templatesOpen"]) expect(asked, v).toContain(v);
    expect(a).toMatch(/\$effect\(\(\) => \{\s*if \(!askedCover\) return;\s*untrack\(\(\) => \{\s*if \(look\.panelOpen\) look\.panelOpen = false;/);
    // (The cover effect no longer closes it.)
    const cover = a.slice(a.indexOf("$effect(() => {\n    if (!covered) return;"), a.indexOf("let askedCover"));
    expect(cover).not.toMatch(/panelOpen/);
  });
  it("Tidy from a notification is by itself; from its button or the Inbox's, the user's", () => {
    const a = app();
    expect(a).toMatch(/"open-tidy": \(\) => \{[^}]*if \(!tidyOpen\) tidyByItself = true;\s*tidyOpen = true;/);
    expect(a).toMatch(/"dobo-tidy", \(\) => \(tour\.close\(\), wallTour\.close\("covered"\), \(tidyByItself = false\), \(tidyOpen = true\)/);
    expect(a).toMatch(/onTidy=\{\(\) => \(\(tidyByItself = false\), \(tidyOpen = true\)/);
    // (Every way Tidy opens is one of these.)
    expect([...a.matchAll(/tidyOpen = true/g)].length).toBe(3);
  });
  it("nothing in the Style panel opens a view over the board (its work would go with it)", () => {
    const style = Object.entries(SRC).filter(([p]) => p.startsWith("/src/components/style/"));
    expect(style.length).toBeGreaterThan(3);
    for (const [p, s] of style) expect(s, p).not.toMatch(/viewer|templatesOpen|archiveOpen|settingsOpen|openLookback|CustomEvent\("dobo-/);
  });
});

describe("the first Tab a frame early moves on from the view's first control (break fix, covers L4)", () => {
  it("round the controls, forward and back", () => {
    expect(tabStep(3, 0, false)).toBe(1);
    expect(tabStep(3, 2, false)).toBe(0);
    expect(tabStep(3, 0, true)).toBe(2);
    expect(tabStep(3, -1, false)).toBe(0);
    expect(tabStep(3, -1, true)).toBe(2);
    expect(tabStep(0, 0, false)).toBeNull();
  });

  function setup() {
    const page = newPage();
    vi.stubGlobal("requestAnimationFrame", () => 1);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    vi.stubGlobal("HTMLInputElement", class {});
    const chrome = page.add("chrome");
    const opener = chrome.add("Tidy", 0);
    doc.activeElement = opener;
    const tidy = page.add("tidy");
    const first = tidy.add("first", 0);
    const second = tidy.add("second", 0);
    const last = tidy.add("last", 0);
    const view = modal(H(tidy));
    chrome.setAttribute(COVERED, "");
    const key = (shiftKey = false) => {
      const e = new Key("keydown", { key: "Tab", shiftKey });
      (window as unknown as EventTarget).dispatchEvent(e);
      return e;
    };
    return { first, second, last, view, key };
  }
  it("Tab: the view's second control (it stopped on its first)", () => {
    const { first, second, view, key } = setup();
    expect(key().defaultPrevented).toBe(true);
    expect(first.focus).toHaveBeenCalledTimes(1);
    expect(second.focus).toHaveBeenCalledTimes(1);
    expect(doc.activeElement).toBe(second);
    view.destroy();
  });
  it("Shift+Tab: round to its last", () => {
    const { last, view, key } = setup();
    key(true);
    expect(doc.activeElement).toBe(last);
    view.destroy();
  });
});

describe("Tab into a part on its way out goes on past it (break fix, covers: calendar L1)", () => {
  /** The day before, the Late card leaving (its lines), today's first line, then the rest. */
  function page() {
    const b = newPage();
    const before = b.add("day", 0);
    const late = b.add("late");
    const line1 = late.add("late line 1", 0);
    late.add("late line 2", 0);
    b.add("not a stop", -1);
    const today = b.add("today's first line", 0);
    late.setAttribute(LEAVING, "");
    return { b, before, late, line1, today };
  }
  it("pure: the next control after the whole part, or the one before it with Shift", () => {
    const { before, line1, today } = page();
    expect(pastLeaving(H(line1), false, null)).toBe(today);
    expect(pastLeaving(H(line1), true, null)).toBe(before);
  });
  it("skips what is out of reach", () => {
    const { line1, today } = page();
    today.setAttribute(COVERED, "");
    expect(pastLeaving(H(line1), false, null)).toBeNull();
  });
  it("keeps inside the view on top that holds the part", () => {
    const b = newPage();
    const outsideBefore = b.add("before the view", 0);
    const view = b.add("view");
    const part = view.add("part");
    const x = part.add("x", 0);
    part.setAttribute(LEAVING, "");
    const inView = view.add("in the view", 0);
    b.add("after the view", 0);
    expect(pastLeaving(H(x), false, H(view))).toBe(inView);
    expect(pastLeaving(H(x), true, H(view))).toBeNull();
    expect(pastLeaving(H(x), true, null)).toBe(outsideBefore);
  });
  function focusIn(to: El, from: El | null) {
    const e = new Event("focusin");
    Object.defineProperty(e, "target", { value: to });
    Object.defineProperty(e, "relatedTarget", { value: from });
    doc.dispatchEvent(e);
  }
  it("a Tab that lands in it goes on to the next control (one press, as before)", () => {
    const { before, line1, today } = page();
    startShield(doc as unknown as Document);
    doc.dispatchEvent(new Key("keydown", { key: "Tab" }));
    focusIn(line1, before);
    expect(today.focus).toHaveBeenCalledTimes(1);
    expect(before.focus).not.toHaveBeenCalled();
  });
  it("Shift+Tab: back to the one before it", () => {
    const { before, line1, today } = page();
    startShield(doc as unknown as Document);
    doc.dispatchEvent(new Key("keydown", { key: "Tab", shiftKey: true }));
    focusIn(line1, today);
    expect(before.focus).toHaveBeenCalledTimes(1);
  });
  it("not a Tab (a scripted focus), or under a cover: sent back where it came from, as before", async () => {
    const { before, line1, today } = page();
    startShield(doc as unknown as Document);
    focusIn(line1, before);
    expect(before.focus).toHaveBeenCalledTimes(1);
    expect(today.focus).not.toHaveBeenCalled();
    doc.dispatchEvent(new Key("keydown", { key: "Tab" }));
    line1.parentElement!.setAttribute(COVERED, "");
    focusIn(line1, before);
    expect(before.focus).toHaveBeenCalledTimes(2);
    expect(today.focus).not.toHaveBeenCalled();
    // (The Tab's moment over: a later focus is not a Tab's.)
    await new Promise((r) => setTimeout(r));
    line1.parentElement!.removeAttribute(COVERED);
    focusIn(line1, before);
    expect(today.focus).not.toHaveBeenCalled();
  });
});
