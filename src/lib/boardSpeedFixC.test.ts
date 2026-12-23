// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The board's speed rules from the whole-app audit's fix round (fixer C): what moves in a note is
// known from its own start events (speed M2, M3), the carry's hand is one layer looked through
// (speed M1), a popover's room under the notes is put on the notes alone and let go by the last
// one (speed H3), and the rows get their paper, steps and order from their note (speed M12).
import { afterEach, describe, expect, it, vi } from "vitest";

/** A stand-in for the page's elements: listeners, animations, a style, a parent. */
class El {
  isConnected = true;
  parentElement: El | null = null;
  style: Record<string, string> & { setProperty?: unknown } = {};
  dataset: Record<string, string> = {};
  anims: { playState: string; end: number }[] = [];
  listeners = new Map<string, ((e: Event) => void)[]>();
  addEventListener(k: string, f: (e: Event) => void) {
    this.listeners.set(k, [...(this.listeners.get(k) ?? []), f]);
  }
  removeEventListener(k: string, f: (e: Event) => void) {
    this.listeners.set(k, (this.listeners.get(k) ?? []).filter((x) => x !== f));
  }
  fire(k: string, target: El) {
    for (const f of this.listeners.get(k) ?? []) f({ target } as unknown as Event);
  }
  getAnimations() {
    return this.anims.map((a) => ({ playState: a.playState, effect: { getComputedTiming: () => ({ endTime: a.end }) } }));
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("what moves in a part of the page (speed M2, M3)", () => {
  it("only the elements seen starting a move are asked, and those done are let go", async () => {
    vi.stubGlobal("Element", El);
    const { watchMoving } = await import("./movingIn");
    const root = new El();
    const fold = new El();
    const still = new El();
    still.anims = [{ playState: "running", end: 300 }];
    const w = watchMoving(root as unknown as Element);
    // (Nothing started: nothing moving, and the still element, never seen starting, isn't asked.)
    expect(w.any()).toBe(false);
    fold.anims = [{ playState: "running", end: 340 }];
    root.fire("introstart", fold);
    expect(w.running()).toHaveLength(1);
    // (A looping one has no end: not counted.)
    const spinner = new El();
    spinner.anims = [{ playState: "running", end: Infinity }];
    root.fire("animationstart", spinner);
    expect(w.running()).toHaveLength(1);
    // (Its end lets it go.)
    root.fire("introend", fold);
    expect(w.any()).toBe(false);
    // (A CSS transition: let go once it has none left, when asked.)
    const head = new El();
    head.anims = [{ playState: "running", end: 200 }];
    root.fire("transitionrun", head);
    expect(w.any()).toBe(true);
    head.anims = [{ playState: "finished", end: 200 }];
    expect(w.any()).toBe(false);
    // (Off the page: let go.)
    root.fire("outrostart", fold);
    fold.isConnected = false;
    expect(w.any()).toBe(false);
    w.stop();
    expect([...root.listeners.values()].every((l) => l.length === 0)).toBe(true);
  });
});

describe("the carry's hand (speed M1)", () => {
  function page() {
    const body = new El() as El & { append: (e: El) => void };
    const made: El[] = [];
    body.append = (e: El) => {
      e.isConnected = true;
      made.push(e);
    };
    let pointerOnLayer: string | undefined;
    const doc = {
      body,
      createElement: () => {
        const el = new El() as El & { className: string; setAttribute: () => void; remove: () => void };
        el.isConnected = false;
        el.setAttribute = () => {};
        el.remove = () => void (el.isConnected = false);
        return el;
      },
      elementFromPoint: () => {
        pointerOnLayer = made[0]?.style.pointerEvents;
        return "under";
      },
    };
    vi.stubGlobal("document", doc);
    return { made, seen: () => pointerOnLayer };
  }
  it("one layer, held while any carry holds it, the page never styled", async () => {
    const p = page();
    const { holdHand, handShown, under } = await import("./dragHand");
    const a = holdHand();
    const b = holdHand("ew-resize");
    expect(p.made).toHaveLength(1);
    expect(p.made[0].style.cursor).toBe("ew-resize");
    expect((document.body as unknown as El).style.cursor).toBeUndefined();
    a();
    a();
    expect(handShown()).toBe(true);
    // (Looked through: the layer takes no pointer for the look, and takes it again after.)
    expect(under(5, 5)).toBe("under");
    expect(p.seen()).toBe("none");
    expect(p.made[0].style.pointerEvents).toBe("");
    b();
    expect(handShown()).toBe(false);
  });
});

describe("a popover's room under the notes (speed H3)", () => {
  function board() {
    const notes = new El() as El & { getBoundingClientRect: () => DOMRect };
    const props = new Map<string, string>();
    notes.style = new Proxy({} as Record<string, string>, {
      get: (_t, k: string) => (k === "removeProperty" ? (p: string) => props.delete(p) : props.get(k === "paddingBottom" ? "padding-bottom" : k) ?? ""),
      set: (_t, k: string, v: string) => (props.set(k === "paddingBottom" ? "padding-bottom" : k, v), true),
    });
    notes.getBoundingClientRect = () => ({ top: 0, bottom: 500, height: 500, width: 400 }) as DOMRect;
    const sc = {
      scrollTop: 0,
      clientHeight: 400,
      dataset: {} as Record<string, string>,
      style: {},
      querySelector: () => notes,
      getBoundingClientRect: () => ({ top: 0, bottom: 400 }) as DOMRect,
    };
    vi.stubGlobal("getComputedStyle", () => ({ width: "400", paddingBottom: "0" }));
    return { sc: sc as unknown as HTMLElement, props };
  }
  it("put on the notes alone, kept while one is open, let go by the last", async () => {
    const { sc, props } = board();
    const { roomUnder } = await import("./cardPlace");
    const a = roomUnder(sc, new El() as unknown as HTMLElement, 200);
    expect(props.get("padding-bottom")).toBe("calc(44px + 100.0px)");
    expect(props.get("transition")).toBe("none");
    expect(sc.dataset.room).toBe("");
    // (A second one, needing less: the room stays as it is, never less.)
    const b = roomUnder(sc, new El() as unknown as HTMLElement, 10);
    expect(props.get("padding-bottom")).toBe("calc(44px + 100.0px)");
    a();
    expect(props.get("padding-bottom")).toBe("calc(44px + 100.0px)");
    b();
    expect(props.has("padding-bottom")).toBe(false);
    expect(props.has("transition")).toBe(false);
    expect(sc.dataset.room).toBeUndefined();
  });
  it("no rule looks through the board for an open popover any more", () => {
    const app = import.meta.glob<string>("/src/App.svelte", { query: "?raw", import: "default", eager: true })["/src/App.svelte"];
    expect(app).not.toMatch(/data-room-under/);
  });
});

describe("the rows get what they need from their note (speed M12)", () => {
  const SRC = import.meta.glob<string>("/src/components/*.svelte", { query: "?raw", import: "default", eager: true });
  it("NoteCard gives its rows their paper, their steps (the same map while none changed) and its order", () => {
    const card = SRC["/src/components/NoteCard.svelte"];
    expect(card).toMatch(/<ItemRow item=\{it\} \{lined\} steps=\{stepsHere\.get\(it\.id\) \?\? NO_ITEMS\} doneLast=\{!!note\.done_last\} \/>/);
    expect(card).toMatch(/<IdeaRow item=\{it\} \{lined\}[^>]*steps=\{stepsHere\.get\(it\.id\) \?\? NO_ITEMS\} doneLast=\{!!note\.done_last\} \/>/);
    expect(card).toMatch(/if \(next\.size === was\.size && \[\.\.\.next\]\.every\(\(\[id, s\]\) => was\.get\(id\) === s\)\) return was;/);
  });
  it("a row reads the store only when not given them (the Inbox strip)", () => {
    const row = SRC["/src/components/ItemRow.svelte"];
    expect(row).toMatch(/if \(linedIn !== undefined\) return linedIn;/);
    expect(row).toMatch(/stepsIn \?\? store\.stepsOf\.get\(item\.id\)/);
    expect(row).toMatch(/doneLastIn \?\? store\.doneLastIds\.has\(item\.note_id\)/);
    const idea = SRC["/src/components/IdeaRow.svelte"];
    expect(idea).toMatch(/stepsIn \?\? store\.stepsOf\.get\(item\.id\)/);
  });
  it("a row being edited hides its ⋯ by a class, never a new `:has()` every restyle of the board looks into (board M5)", () => {
    const row = SRC["/src/components/ItemRow.svelte"];
    expect(row).toMatch(/class:editing\r?\n/);
    expect(row).toMatch(/\.row\.editing > \.acts \{\s*opacity: 0;\s*pointer-events: none;/);
    expect(row).not.toMatch(/:has\(> \.edit\)/);
  });
  it("the note's and the line's menus are built in the warm-up (speed H3, board L7)", () => {
    const app = import.meta.glob<string>("/src/App.svelte", { query: "?raw", import: "default", eager: true })["/src/App.svelte"];
    expect(app).toMatch(/\[NoteMenu, \{ note: \{ id: -1,/);
    expect(app).toMatch(/\[ItemMenu, \{ item: blankItem\(\{ id: -1, note_id: -1 \}\)/);
  });
});
