// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W3a fix round (design/canvas/audit/W3a.md): the rules the Wall follows as a thread is
// drawn, as they behave (audit M3): what a press does with a thing picked (the view moved under it
// keeps it: M1; a dot clicked onto a dot keeps both sides: L3; a tap picks: L9), the thing a
// thread is let go on (never what lies beneath its own: L5; a zone's body: L4), the same pair
// selecting the thread already there and the tool put down after one, a word ended; the dots, a
// mark of their own clear of the next thing and of their thread's marks (M2, L6); a stored "then"
// between other things drawn as a line (L7); the reminder's switch refused showing what is stored
// (L8); the French (L1, L2). How WallView and WallThreads use them: the source checks at the end
// (the glide's order, the kind's radio, the selected word over the cards: L10).
import { describe, expect, it } from "vitest";
import { DOT_HALO, DOT_HIT, DOT_MARK, DOT_OUT, INK, RING, ShapeCache, dotAt, dotsShown, flipSwitch, joinPlan, kindShown, pressPlan, thingAlong, threadsDrawn, toolAfter, wordLabel, zoneAt, type End, type Press } from "./wallThreads";
import { fr } from "./i18n/fr";
import type { WallLink } from "./types";

const SRC = import.meta.glob<string>(["/src/components/wall/*.svelte"], { query: "?raw", import: "default", eager: true });
const src = (path: string) => (SRC[path] ?? "").replace(/\r\n/g, "\n");

const box = (x: number, y: number, w = 200, h = 120) => ({ x, y, w, h });
const link = (id: string, from: string, to: string, o: Partial<WallLink> = {}): WallLink => ({ id, board: "1", from_item: from, to_item: to, kind: "then", label: "", remind: false, bend: {}, created_at: 0, deleted_at: null, ...o });
const press = (o: Partial<Press<number | string>> = {}): Press<number | string> => ({ button: 0, touch: false, pan: false, chrome: false, thing: null, dot: null, ...o });

describe("a press with a thing picked for a thread", () => {
  const picked = { key: 1, side: null };
  it("the view moved (the middle button, Space or the Hand with the left): the thing stays picked (M1)", () => {
    expect(pressPlan(picked, "thread", press({ button: 1, pan: true }))).toEqual({ do: "pan" });
    expect(pressPlan(picked, "select", press({ pan: true, thing: 2 }))).toEqual({ do: "pan" });
    expect(pressPlan(picked, "hand", press({ pan: true }))).toEqual({ do: "pan" });
  });
  it("another thing: joined; by both sides only when a dot was picked and a dot is pressed (L3)", () => {
    expect(pressPlan(picked, "thread", press({ thing: 2 }))).toEqual({ do: "join", from: 1, to: 2, bend: {} });
    expect(pressPlan({ key: 1, side: "r" }, "select", press({ thing: "z1", dot: "t" }))).toEqual({ do: "join", from: 1, to: "z1", bend: { from: "r", to: "t" } });
    // (A dot picked, the other thing's body pressed: the sides that face each other, as they move.)
    expect(pressPlan({ key: 1, side: "r" }, "select", press({ thing: 2 }))).toEqual({ do: "join", from: 1, to: 2, bend: {} });
    // (The thing picked from a dot, another's dot not pressed: no side chosen there.)
    expect(pressPlan(picked, "select", press({ thing: 2, dot: "l" }))).toEqual({ do: "join", from: 1, to: 2, bend: {} });
  });
  it("the paper or the same thing: let go, the press taken; the dock or another button: let go, the press goes on", () => {
    expect(pressPlan(picked, "thread", press())).toEqual({ do: "off", eat: true });
    expect(pressPlan(picked, "thread", press({ thing: 1 }))).toEqual({ do: "off", eat: true });
    expect(pressPlan(picked, "thread", press({ chrome: true, thing: 2 }))).toEqual({ do: "off", eat: false });
    expect(pressPlan(picked, "thread", press({ button: 2, thing: 2 }))).toEqual({ do: "off", eat: false });
  });
  it("a finger: a tap on a thing joins; on the paper it moves the view, the pick kept (L9)", () => {
    expect(pressPlan({ key: 1, side: null, touch: true }, "thread", press({ touch: true, thing: 2 }))).toEqual({ do: "join", from: 1, to: 2, bend: {} });
    expect(pressPlan({ key: 1, side: null, touch: true }, "thread", press({ touch: true }))).toEqual({ do: "pan" });
  });
});

describe("a press with nothing picked", () => {
  it("the thread tool on a thing: a thread from it (a tap too); on its dot, the paper, the dock, or Space held: nothing here", () => {
    expect(pressPlan(null, "thread", press({ thing: 3 }))).toEqual({ do: "start", key: 3 });
    expect(pressPlan(null, "thread", press({ thing: 3, touch: true }))).toEqual({ do: "start", key: 3 });
    expect(pressPlan(null, "thread", press({ thing: 3, dot: "b" }))).toEqual({ do: "pass" });
    expect(pressPlan(null, "thread", press())).toEqual({ do: "pass" });
    expect(pressPlan(null, "thread", press({ thing: 3, chrome: true }))).toEqual({ do: "pass" });
    expect(pressPlan(null, "thread", press({ thing: 3, pan: true }))).toEqual({ do: "pass" });
    expect(pressPlan(null, "thread", press({ thing: 3, button: 2 }))).toEqual({ do: "pass" });
  });
  it("any other tool: the press is the tool's", () => {
    for (const tool of ["select", "hand", "note", "words", "zone"]) expect(pressPlan(null, tool, press({ thing: 3 }))).toEqual({ do: "pass" });
  });
});

describe("the thing a thread is let go on", () => {
  it("back over its own thing: nothing, never the thing beneath it (L5)", () => {
    // (A card over another, and over a zone's name: the thread's own card on top.)
    expect(thingAlong([1, 2, "zone"], 1)).toBeNull();
    expect(thingAlong([null, 1, 2], 1)).toBeNull();
  });
  it("the topmost thing under it, the Wall's own layers looked through; the paper, or off the Wall", () => {
    expect(thingAlong([null, null, 2, 1], 1)).toBe(2);
    expect(thingAlong([null, "paper", 2], 1)).toBe("paper");
    expect(thingAlong(["out", 2], 1)).toBeNull();
    expect(thingAlong([], 1)).toBeNull();
  });
  it("the paper in a zone's body is that zone (the topmost, by its stack), never its own (L4)", () => {
    const zones = [
      { id: "A", z: 0, box: box(0, 0, 600, 400) },
      { id: "B", z: 1, box: box(100, 100, 200, 200) },
      { id: "C", z: 1, box: box(150, 150, 100, 100) },
    ];
    expect(zoneAt(zones, { x: 50, y: 50 })).toBe("A");
    expect(zoneAt(zones, { x: 120, y: 120 })).toBe("B");
    // (Same z: the stack goes by id, as zoneStack's.)
    expect(zoneAt(zones, { x: 200, y: 200 })).toBe("C");
    expect(zoneAt(zones, { x: 200, y: 200 }, "C")).toBe("B");
    expect(zoneAt(zones, { x: 700, y: 50 })).toBeNull();
  });
});

describe("two things joined", () => {
  const links = [link("t1", "a", "b")];
  it("joined already (either way round): that thread selected, never a second; else a new one", () => {
    expect(joinPlan(links, "a", "b")).toEqual({ select: "t1" });
    expect(joinPlan(links, "b", "a")).toEqual({ select: "t1" });
    expect(joinPlan(links, "a", "c")).toEqual({ draw: true });
  });
  it("a row missing or one thing twice: nothing", () => {
    expect(joinPlan(links, "a", "a")).toBeNull();
    expect(joinPlan(links, undefined, "b")).toBeNull();
    expect(joinPlan(links, "a", undefined)).toBeNull();
  });
  it("the thread tool goes back to Select after one; any other tool stays", () => {
    expect(toolAfter("thread")).toBe("select");
    expect(toolAfter("select")).toBe("select");
    expect(toolAfter("hand")).toBe("hand");
  });
  it("its word as it ends: spaces run together and trimmed, emptied taken off, Esc nothing", () => {
    expect(wordLabel("  then   ship \n it ")).toBe("then ship it");
    expect(wordLabel("   ")).toBe("");
    expect(wordLabel(null)).toBeNull();
  });
});

describe("a thing's dots", () => {
  const e: End = { box: box(0, 0, 200, 120) };
  it("a mark of their own, well off the side: never on a corner handle's line, clear of the thread's ring and arrowhead (M2, L6)", () => {
    // (Their press area starts 8 screen px out of the side: a press just off the thing grabs it.)
    expect(DOT_OUT - DOT_HIT / 2).toBeGreaterThanOrEqual(8);
    // (The mark, its paper ring with it: clear of a thread's tail ring (whole, its stroke too) and
    // of an arrowhead's wings (2 px off the side, 9 long, 5 either way) at 100 %.)
    const mark = DOT_MARK / 2 + DOT_HALO;
    expect(RING * 2 + (1.6 * INK) / 2).toBeLessThan(DOT_OUT - mark);
    expect(Math.hypot(DOT_OUT - (2 + 9), 5)).toBeGreaterThan(mark);
    // (Smaller than a selected thing's corner handle, and filled: never read as one.)
    expect(DOT_MARK).toBeLessThan(9);
    expect(dotAt(e, "r", DOT_OUT)).toEqual({ x: 216, y: 60 });
  });
  it("a dot whose press area lies on the next card, words or picture isn't shown (L6)", () => {
    const hit = DOT_HIT / 2;
    // (A card 12 px to the right: its left side under the right dot.)
    expect(dotsShown(e, DOT_OUT, [box(212, 0)], hit)).toEqual(["t", "b", "l"]);
    // (Under it, 20 px down: the bottom dot's area reaches it.)
    expect(dotsShown(e, DOT_OUT, [box(0, 140)], hit)).toEqual(["t", "r", "l"]);
    // (Far enough: all four.)
    expect(dotsShown(e, DOT_OUT, [box(260, 0), box(0, 160)], hit)).toEqual(["t", "r", "b", "l"]);
    expect(dotsShown(e, DOT_OUT, [], hit)).toEqual(["t", "r", "b", "l"]);
    // (A picture just under a zone's name line: its top dot would sit on the name, which carries
    // the zone. The zone's body round it takes no press: not in the list.)
    expect(dotsShown(e, DOT_OUT, [box(-20, -60, 480, 52)], hit)).toEqual(["r", "b", "l"]);
  });
});

describe("what a thread says", () => {
  it("a stored Then between things that aren't two notes is drawn just a line, no arrowhead (L7)", () => {
    const ends = new Map<string, End>([
      ["n1", { box: box(0, 0) }],
      ["n2", { box: box(400, 0) }],
      ["z", { box: box(0, 400) }],
    ]);
    const links = [link("a", "n1", "n2"), link("b", "n1", "z")];
    const notes = (l: WallLink) => l.to_item !== "z";
    const drawn = threadsDrawn(links, (id) => ends.get(id) ?? null, new ShapeCache(), 1, notes);
    expect(drawn.map((x) => [x.id, x.kind, !!x.shape.head])).toEqual([
      ["a", "then", true],
      ["b", "line", false],
    ]);
    expect(kindShown({ kind: "then" }, false)).toBe("line");
    expect(kindShown({ kind: "then" }, true)).toBe("then");
    expect(kindShown({ kind: "line" }, true)).toBe("line");
  });
});

describe("the reminder's switch", () => {
  it("refused (the wall can't be written): it shows what is stored again; written, it stays (L8)", async () => {
    const box1 = { checked: true };
    await flipSwitch(box1, async () => false, () => false);
    expect(box1.checked).toBe(false);
    const box2 = { checked: true };
    await flipSwitch(box2, async () => true, () => true);
    expect(box2.checked).toBe(true);
    // (An answer that isn't a refusal (a stand-in's nothing): left as flipped.)
    const box3 = { checked: true };
    await flipSwitch(box3, () => undefined, () => false);
    expect(box3.checked).toBe(true);
  });
});

describe("the French", () => {
  it("Undo of a thread drawn and of one removed say different things (L1)", () => {
    expect(fr["Thread taken out"]).toBe("Fil effacé");
    expect(fr["Thread removed"]).toBe("Fil retiré");
  });
  it("the hint after a thing picked names nothing that isn't on screen (L2)", () => {
    expect(fr["Now click the thing it goes to"]).toBe("Cliquez maintenant sur l’élément à relier");
  });
});

describe("how the Wall uses them", () => {
  const view = src("/src/components/wall/WallView.svelte");
  const threads = src("/src/components/wall/WallThreads.svelte");
  const menu = src("/src/components/wall/LinkMenu.svelte");
  const fn = (name: string) => {
    const i = view.indexOf(`function ${name}(`);
    return i < 0 ? "" : view.slice(i, view.indexOf("\n  }\n", i));
  };
  it("a press: read off the page, then `pressPlan` decides (a pan keeps the pick; the Hand keeps it too)", () => {
    expect(fn("downFirst")).toContain("pressPlan(threadFrom, wallUi.tool,");
    expect(fn("downFirst")).toMatch(/plan\.do === "pass" \|\| plan\.do === "pan"\) return;/);
    expect(view).toContain(`wallUi.tool !== "select" && wallUi.tool !== "hand")) && untrack(() => threadFrom || draft)`);
    // (The view stopped, or the wheel moved it: the line to the pointer drawn again.)
    expect(fn("startPan")).toContain("if (threadFrom) pickFollow(");
  });
  it("let go: what lies under it through `thingAlong` (its own thing stops it), a dot, then a zone's body", () => {
    expect(fn("thingUnder")).toContain("thingAlong(hits(), not)");
    expect(fn("joinTarget")).toContain(`u === "paper" ? (thingByDot(p, not) ?? zoneUnder(p, not)) : u`);
    expect(fn("startThread")).toContain("joinTarget(at.x, at.y, p, key)");
    expect(fn("draftTo")).toContain("joinTarget(x, y, p, from.key)");
  });
  it("joined through `joinPlan` and `toolAfter`; a word through `wordLabel`", () => {
    expect(fn("join")).toContain("joinPlan(wall.linksOf(board), ra, rb)");
    expect(fn("join")).toContain("wallUi.tool = toolAfter(wallUi.tool)");
    expect(fn("endWord")).toContain("wordLabel(text)");
  });
  it("the glide in hides the threads before the notes move and draws them only if not cut short; out, they undraw first", () => {
    const gin = fn("glideIn");
    expect(gin.indexOf("threadsUi?.hide()")).toBeGreaterThan(-1);
    expect(gin.indexOf("threadsUi?.hide()")).toBeLessThan(gin.indexOf("await tick()"));
    expect(gin).toContain("if (run === glideRun) void threadsUi?.draw(");
    const gout = fn("glideOut");
    expect(gout).toContain("const undrawn = threadsUi?.undraw(");
    const und = gout.indexOf("await undrawn;");
    expect(und).toBeGreaterThan(-1);
    expect(gout.indexOf("if (run !== glideRun) return;", und)).toBeGreaterThan(und);
    expect(gout.indexOf("GLIDE_MS", und)).toBeGreaterThan(und);
    expect(gout.indexOf("GLIDE_MS")).toBeGreaterThan(und);
    // (A glide stopped: the threads as they were, shown.)
    expect(fn("stopGlides")).toContain("threadsUi?.reset()");
  });
  it("a thing carried, nudged or put back (a drag called off) takes its threads with it by hand", () => {
    expect(fn("placeSlot")).toContain("followThing(id, {");
  });
  it("the menu: a kind is a radio (the menu stays); the other items close it; the switch through `flipSwitch`", () => {
    expect(menu).toMatch(/role="radio"[^>]*onclick=\{\(\) => canThen && link\.kind !== "then" && onKind\("then"\)\}/);
    expect(menu).toMatch(/role="radio"[^>]*onclick=\{\(\) => link\.kind !== "line" && onKind\("line"\)\}/);
    expect(menu).toContain("onclick={run(onWord)}");
    expect(menu).toContain("onclick={run(onRemove)}");
    expect(menu).toContain("flipSwitch(e.currentTarget, onRemind, () => link.remind)");
    expect(view).toContain("onRemind={(remind) => wall.setLink(menuLink, { remind })}");
    expect(view).toContain("kindShown(l, notes)");
  });
  it("the dots shown are those `dotsShown` keeps; the selected thread's word is drawn over the cards (L10)", () => {
    expect(view).toContain("sides: dotsShown(end, dotOut, others, hit)");
    // (The others: cards, words and pictures near, and the zones' name lines as drawn, never their
    // bodies.)
    expect(view).toContain(`(x.kind === "words" || x.kind === "picture") && x.id !== k`);
    expect(view).toContain("others.push(untrack(() => zoneNameBox(z.id)) ?? band)");
    expect(threads).toContain("{#each h.sides as side (side)}");
    expect(threads).toContain("const upper = (id: string) => id === selected || id === word;");
    expect(threads).toMatch(/<div class="over"[\s\S]*\{#if \(x\.label \|\| word === x\.id\) && upper\(x\.id\)\}/);
    expect(threads).toContain("{#if (x.label || word === x.id) && !upper(x.id)}");
  });
});
