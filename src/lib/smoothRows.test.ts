// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Smooth round, G3 (notes and rows): colours ease only on the row that changes (S4), the rows say
// their fixed words through the app's one copy of them (S6 a), a folded note keeps its lines,
// shut (S9 a), a big note is made a few lines a frame out of sight (S9 b), and no `:hover` rule
// has its parts looked for in a whole note (S13).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHANGING_MS, ChangeWatch } from "./changing.svelte";
import { card, cssFrame, fold, playedFrames, quietly, replay } from "./motion";
import { SLICE_FIRST, SLICE_MIN, SLICE_MORE, nextShown, sliceRows } from "./noteSlices";
import { FRAMES, WORDS, wordId, type Word } from "./wordLabels";

const SRC = import.meta.glob<string>(["/src/components/NoteCard.svelte", "/src/components/ItemRow.svelte", "/src/components/IdeaRow.svelte", "/src/components/AddLine.svelte", "/src/components/ItemMenu.svelte", "/src/components/BlankLine.svelte"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const SRC_LIB = import.meta.glob<string>("/src/lib/changing.svelte.ts", { query: "?raw", import: "default", eager: true });
const src = (name: string) => SRC[`/src/components/${name}`];
/** The rules of a component's style: each selector (as written) and its declarations. */
function rules(name: string): { sel: string; body: string }[] {
  const css = (src(name).split("<style>")[1] ?? "").replace(/\/\*[\s\S]*?\*\//g, "");
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim().replace(/\s+/g, " "), body: m[2] }));
}

describe("a row's colours ease only while it changes (S4)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("`changing` is on from a change until its colours have arrived, again from each change", () => {
    const seen: boolean[] = [];
    const w = new ChangeWatch(0, (on) => seen.push(on));
    // (Made as it is: nothing changing.)
    w.see(0);
    expect(seen).toEqual([]);
    w.see(1);
    expect(seen).toEqual([true]);
    vi.advanceTimersByTime(CHANGING_MS - 50);
    expect(seen).toEqual([true]);
    // (Changed again before the end: counted from this change.)
    w.see(2);
    vi.advanceTimersByTime(100);
    expect(seen).toEqual([true, true]);
    vi.advanceTimersByTime(CHANGING_MS);
    expect(seen).toEqual([true, true, false]);
    // (The same value again is no change; stopped, it says nothing more.)
    w.see(2);
    w.see(3);
    w.stop();
    vi.advanceTimersByTime(CHANGING_MS * 2);
    expect(seen).toEqual([true, true, false, true]);
    // (Svelte's side: the class wears it, set before the page is written.)
    const c = SRC_LIB["/src/lib/changing.svelte.ts"];
    expect(c).toMatch(/\$effect\.pre\(\(\) => watch\.see\(key\(\)\)\);/);
    expect(src("ItemRow.svelte")).toMatch(/class:changing=\{changing\.on\}/);
  });

  it("lasts longer than the colour transitions it lets run", () => {
    const longest = Math.max(
      ...["NoteCard.svelte", "ItemRow.svelte", "IdeaRow.svelte", "AddLine.svelte"].flatMap((n) => [...src(n).matchAll(/(?:color|--box-ease:) ([\d.]+)s/g)].map((m) => +m[1] * 1000)),
    );
    expect(longest).toBeGreaterThan(0);
    expect(CHANGING_MS).toBeGreaterThan(longest);
  });

  it("no rule of a note or a row eases a colour at rest: only while changing or pointed at", () => {
    const COLOUR = /\b(color|background-color|border-color)\b/;
    const easing: string[] = [];
    for (const n of ["NoteCard.svelte", "ItemRow.svelte", "IdeaRow.svelte", "AddLine.svelte"])
      for (const r of rules(n)) {
        const tr = r.body.match(/transition:([^;]*);/)?.[1] ?? "";
        if (COLOUR.test(tr.replace(/(background-color|border-color) var\(--box-ease, 0s\)/g, ""))) easing.push(`${n} ${r.sel}`);
      }
    // (What stays: transparent at rest, so a look change has nothing to ease there: a row's hover
    // ground, the note's ⋯, fold and lines mark buttons; and what only eases while it changes or is pointed at.)
    // ("+ Add" too, one per note, so its colours ease out as they eased in: breakage fix round,
    // board L1.)
    for (const e of easing) expect(e).toMatch(/changing|:hover|:focus-visible|ItemRow\.svelte \.row$|NoteCard\.svelte \.(more|chev|page-mark)$|AddLine\.svelte \.add$/);
    // (The tick's colours on the row ticked, the card's border as a line is held over it.)
    expect(easing.some((e) => /\.row\.changing > \.text/.test(e))).toBe(true);
    expect(easing.some((e) => /NoteCard\.svelte \.card\.changing$/.test(e))).toBe(true);
    // (The box's colours by a value the row hands down while pointed at or ticked.)
    expect(src("ItemRow.svelte")).toMatch(/background-color var\(--box-ease, 0s\)/);
    expect(src("ItemRow.svelte")).toMatch(/\.row:hover \{[^}]*--box-ease: 0\.18s;/);
    expect(src("ItemRow.svelte")).toMatch(/\.row\.changing \{\s*--box-ease: 0\.18s;/);
    // (Each one wears `changing` from its own state: the tick and its steps, the idea's steps,
    // the note's drop, the "+ Add" row's tint.)
    expect(src("ItemRow.svelte")).toMatch(/new Changing\(\(\) => `\$\{item\.done_at != null\} \$\{allSteps\}`\)/);
    expect(src("IdeaRow.svelte")).toMatch(/new Changing\(\(\) => allSteps\)/);
    expect(src("NoteCard.svelte")).toMatch(/new Changing\(\(\) => dropHere\)/);
    expect(src("AddLine.svelte")).toMatch(/new Changing\(\(\) => !!tint\)/);
  });
});

describe("the rows' fixed words, said once for the app (S6 a)", () => {
  it("no row writes a translated label or tooltip of its own", () => {
    for (const n of ["ItemRow.svelte", "IdeaRow.svelte"]) {
      expect(src(n)).not.toMatch(/aria-label=\{t\(/);
      expect(src(n)).not.toMatch(/data-tip=\{[^}]*t\(/);
    }
    for (const n of ["NoteCard.svelte", "AddLine.svelte"]) expect(src(n)).not.toMatch(/data-tip=\{[^}]*t\(/);
  });

  it("the box is a checkbox named by the line's words; the ⋯ and the idea's buttons say their word and the line's", () => {
    const row = src("ItemRow.svelte");
    expect(row).toMatch(/role="checkbox" aria-checked=\{item\.done_at != null\} aria-labelledby=\{textId\} data-tip-key=\{item\.done_at == null \? "Done" : "Not done"\}/);
    expect(row).toMatch(/<span class="text" id=\{textId\}/);
    // (Being edited, the field carries the id: the box is named by what is typed.)
    expect(row).toMatch(/use:focusSelect\s+id=\{textId\}\s+aria-labelledby=\{wordId\("Edit"\)\}/);
    // (The words round the line's own said whole, punctuation and all: breakage fix round, board L2.)
    expect(row).toMatch(/aria-labelledby=\{framed\("Menu for “\{name\}”", textId\)\}/);
    const idea = src("IdeaRow.svelte");
    expect(idea).toMatch(/aria-labelledby=\{framed\("Make it a task: “\{name\}”", textId\)\}/);
    expect(idea).toMatch(/aria-labelledby=\{framed\("Delete “\{name\}”", textId\)\}/);
    expect(idea).toMatch(/<span class="idea-text" id=\{textId\}/);
  });

  it("only a row a line is held over writes its drop words", () => {
    expect(src("ItemRow.svelte")).toMatch(/data-drop-label=\{dropHere \|\| dropSeen \? t\("Drop to make it a step"\) : null\}/);
    expect(src("IdeaRow.svelte")).toMatch(/data-drop-label=\{dropHere \? t\("Drop to make it the first step"\) : null\}/);
  });

  it("every word a row points at is one of the app's shared words", () => {
    const used = new Set<string>();
    for (const n of ["NoteCard.svelte", "ItemRow.svelte", "IdeaRow.svelte", "AddLine.svelte"]) for (const m of src(n).matchAll(/wordId\(["']([^"']+)["']\)/g)) used.add(m[1]);
    expect(used.size).toBeGreaterThanOrEqual(5);
    for (const w of used) expect(WORDS as readonly string[]).toContain(w);
    // (And the words said round a line's own: breakage fix round, board L2.)
    const frames = new Set<string>();
    for (const n of ["ItemRow.svelte", "IdeaRow.svelte"]) for (const m of src(n).matchAll(/framed\("([^"]+)"/g)) frames.add(m[1]);
    expect([...frames].sort()).toEqual([...FRAMES].sort());
    expect(wordId("Note menu" as Word)).toBe("w-note-menu");
  });
});

describe("a folded note keeps its lines, shut (S9 a)", () => {
  it("its body is made once and kept: folded, shut and out of reach, never taken off the page", () => {
    const n = src("NoteCard.svelte");
    expect(n).toMatch(/\{#if made\}\s*<!--[^>]*-->\s*<div class="body" use:quietOut use:shutter=\{!!note\.folded\}/);
    expect(n).not.toMatch(/class="body" transition:fold/);
    expect(n).toMatch(/\.body:global\(\.shut\) \{\s*content-visibility: hidden;/);
    // (Its way out and in: the same fold as before, the body out of reach at once on its way out.)
    expect(n).toMatch(/const BODY_FOLD = \{ y: -6, duration: 340, room: 1, show: 0\.15 \};/);
    expect(n).toMatch(/node\.inert = !to;/);
  });
});

describe("a transition played on an element that stays (S9 a)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("a frame of `css` is a keyframe", () => {
    expect(cssFrame("overflow:clip;height:12.50px;margin-top:-2px;opacity:0.4;")).toEqual({ overflow: "clip", height: "12.50px", marginTop: "-2px", opacity: "0.4" });
  });

  it("the frames are Svelte's: 60 a second over the way left, eased", () => {
    const css = (t: number) => `opacity:${t}`;
    const out = playedFrames({ duration: 300, css }, 0, 1);
    expect(out.ms).toBe(300);
    expect(out.frames).toHaveLength(Math.ceil(300 / (1000 / 60)) + 1);
    expect(out.frames[0]).toEqual({ opacity: "1" });
    expect(out.frames.at(-1)).toEqual({ opacity: "0" });
    // (Turned back at 0.4: back to 1 over 0.6 of the time.)
    const back = playedFrames({ duration: 300, css, easing: (t) => t * t }, 1, 0.4);
    expect(back.ms).toBeCloseTo(180);
    expect(back.frames[0]).toEqual({ opacity: "0.4" });
    expect(back.frames.at(-1)).toEqual({ opacity: "1" });
    expect(playedFrames({ duration: 300, css }, 1, 1)).toEqual({ ms: 0, frames: [] });
  });

  it("holds its last frame until the element is set as it stays, then lets go", () => {
    const calls: string[] = [];
    type Fake = { onfinish: (() => void) | null; currentTime: number; cancel(): void };
    let anim!: Fake;
    const node = {
      dispatchEvent: (e: Event) => calls.push(e.type),
      animate: (frames: Keyframe[], o: KeyframeAnimationOptions) => {
        calls.push(`animate ${frames.length} ${o.fill} ${o.duration}`);
        anim = { onfinish: null, currentTime: 0, cancel: () => calls.push("cancel") };
        return anim;
      },
    } as unknown as Element;
    const r = replay(node, { duration: 200, css: (t) => `opacity:${t}` }, 0, 1, () => calls.push("end"));
    anim.currentTime = 100;
    expect(r.t()).toBeCloseTo(0.5);
    anim.onfinish!();
    // (Said as Svelte's own say it: the board follows a note easing its height by them.)
    expect(calls).toEqual(["animate 13 forwards 200", "outrostart", "outroend", "end", "cancel"]);
    expect(r.t()).toBe(0);
    // (Stopped halfway: no end, nothing more.)
    calls.length = 0;
    const r2 = replay(node, { duration: 200, css: (t) => `opacity:${t}` }, 1, 0, () => calls.push("end"));
    r2.cancel();
    expect(calls).toEqual(["animate 13 forwards 200", "introstart", "cancel"]);
  });
});

describe("a big note made a few lines a frame (S9 b)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("makes its first lines, then a few a frame, until all", () => {
    expect(sliceRows(SLICE_MIN)).toBe(Infinity);
    expect(sliceRows(SLICE_MIN + 1)).toBe(SLICE_FIRST);
    expect(nextShown(SLICE_FIRST, 100)).toBe(SLICE_FIRST + SLICE_MORE);
    expect(nextShown(100 - SLICE_MORE, 100)).toBe(Infinity);
    let shown = sliceRows(100);
    let frames = 0;
    while (shown !== Infinity) {
      shown = nextShown(shown, 100);
      frames++;
    }
    expect(frames).toBe(Math.ceil((100 - SLICE_FIRST) / SLICE_MORE));
  });

  it("its lines made that way arrive as they are (no fold in), the others as before", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("getComputedStyle", () => ({ height: "30px", marginTop: "0", marginBottom: "0", paddingTop: "0", paddingBottom: "0", borderTopWidth: "0", borderBottomWidth: "0" }));
    let quietOne: unknown;
    quietly(() => {
      quietOne = fold({} as Element);
    });
    expect(quietOne).toEqual({ duration: 0 });
    expect(typeof card({} as Element)).toBe("function");
    // (Even if what it runs throws, the quiet ends with it.)
    expect(() =>
      quietly(() => {
        throw new Error("x");
      }),
    ).toThrow();
    expect(typeof fold({} as Element)).toBe("function");
  });

  it("the note slices only out of sight, and its rows come from the slices", () => {
    const n = src("NoteCard.svelte");
    expect(n).toMatch(/\{#each shownTasks as it \(it\.id\)\}/);
    expect(n).toMatch(/\{#each shownIdeas as it \(it\.id\)\}/);
    expect(n).toMatch(/r\.bottom <= view \+ SLICE_MARGIN\) \{\s*shown = Infinity;/);
    expect(n).toMatch(/quietly\(\(\) => \{\s*shown = nextShown\(/);
  });
});

describe("no `:hover` rule looks into a whole note (S13)", () => {
  it("a pointer coming into a note restyles its few hover parts, not every span, icon, box or ⋯ in it", () => {
    // (A `:hover`, `:focus-within` or `:active` rule's parts are looked for in everything whose
    // state changes, a whole note on entering it: they must be rare, never a tag or a row's part.)
    const COMMON = /^(span|svg|div|button|li|ul|input|\.box|\.acts|\.text|\.count|\.pill|\.row|\.idea-text)$/;
    for (const n of ["NoteCard.svelte", "ItemRow.svelte", "IdeaRow.svelte", "AddLine.svelte", "ItemMenu.svelte", "BlankLine.svelte"])
      for (const r of rules(n))
        for (const sel of r.sel.split(",")) {
          const m = sel.trim().match(/:(hover|focus-within|active)\S*\s+(?:>\s*)?(.+)$/);
          if (!m) continue;
          const last = m[2].split(/\s+|>/).filter(Boolean).at(-1)!.replace(/:global\((.+)\)/, "$1").replace(/:.*$/, "");
          expect(`${n} ${sel}: ${last}`).not.toMatch(new RegExp(`: (${COMMON.source.slice(2, -2)})$`));
        }
    // (What a row shows on hover it hands down: the ⋯, the box's ease.)
    expect(src("ItemRow.svelte")).toMatch(/opacity: var\(--row-acts, 0\);/);
    expect(src("IdeaRow.svelte")).toMatch(/opacity: var\(--idea-acts, 0\);/);
  });
});
