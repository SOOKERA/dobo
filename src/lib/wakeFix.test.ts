// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W3b fix round (design/canvas/audit/W3b.md): the rules the wake's places follow, as
// they behave (audit M6): what the Wall does for a thread asked to be lit (`lightPlan`: too late,
// in view, centred, fitted), and how the components use the wake's pieces: the Now card's buttons
// (Open it, ×, Later… on the task taken once: L3), Next's Up next (its click; at one entry's room,
// its spark and word alone: M2), the card's tab and its label (L6), the foot's Wall and its words
// (L8), its 24 px line on ruled paper (M5), the light let go when the columns show (L7), `wall_seen`
// written only from the person's own buttons, never at mount; the far form's spark (L5), the
// threads' band on a dark board (L1), the "1 more" pill at the label row's end (L2; W3b extra round
// M1: the buttons stay in the card's middle).
import { describe, expect, it } from "vitest";
import { LIGHT_WAIT_MS, LIT_MS, lightPlan } from "./wallView";
import { fr } from "./i18n/fr";
import { en } from "./i18n/en";

const SRC = import.meta.glob<string>(["/src/components/**/*.svelte", "/src/App.svelte", "/src/lib/**/*.ts"], { query: "?raw", import: "default", eager: true });
const src = (path: string) => (SRC[path] ?? "").replace(/\r\n/g, "\n");
/** A file's code, its comments left out. */
const code = (path: string) =>
  src(path)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/<!--[\s\S]*?-->/g, "");

describe("a thread asked to be lit, once its Wall shows (lightPlan)", () => {
  const stage = { w: 1000, h: 700 };
  const cam = { x: 0, y: 0, zoom: 1 };
  it("asked too long ago (the glide cut, Back at once): nothing", () => {
    expect(lightPlan(cam, { x: 100, y: 100, w: 200, h: 100 }, stage, 80, 0, LIGHT_WAIT_MS + 1)).toEqual({ do: "drop" });
    expect(lightPlan(cam, { x: 100, y: 100, w: 200, h: 100 }, stage, 80, 0, LIGHT_WAIT_MS).do).toBe("stay");
    expect(LIT_MS).toBe(1600);
  });
  it("in view, 24 px clear of the edges and above the dock: the view stays", () => {
    expect(lightPlan(cam, { x: 24, y: 24, w: 300, h: 200 }, stage, 80, 0, 0)).toEqual({ do: "stay" });
    // (Under the dock's top: out of view.)
    expect(lightPlan(cam, { x: 100, y: 500, w: 300, h: 150 }, stage, 80, 0, 0).do).toBe("pan");
    // (Off the left edge.)
    expect(lightPlan(cam, { x: 10, y: 100, w: 300, h: 100 }, stage, 80, 0, 0).do).toBe("pan");
  });
  it("out of view and fitting at its zoom: centred above the dock, the zoom kept", () => {
    const p = lightPlan(cam, { x: 2000, y: 1000, w: 400, h: 200 }, stage, 80, 0, 0);
    expect(p.do).toBe("pan");
    if (p.do !== "pan") return;
    expect(p.cam.zoom).toBe(1);
    // (Its middle at the stage's middle across, and between 24 px and the dock's top down.)
    expect(p.cam.x + 2200 * p.cam.zoom).toBe(500);
    expect(p.cam.y + 1100 * p.cam.zoom).toBe((700 - 80 + 24) / 2);
    // (A dock lower than 24 px: 24 px kept clear.)
    const q = lightPlan(cam, { x: 2000, y: 1000, w: 400, h: 200 }, stage, 0, 0, 0);
    if (q.do === "pan") expect(q.cam.y + 1100).toBe(350);
  });
  it("too big for the view at its zoom: the view fits it above the dock", () => {
    const p = lightPlan({ x: 0, y: 0, zoom: 2 }, { x: 0, y: 0, w: 900, h: 300 }, stage, 80, 0, 0);
    expect(p.do).toBe("fit");
    if (p.do === "fit") expect(p.cam.zoom).toBeLessThan(2);
  });
});

describe("how the components use the wake", () => {
  const now = code("/src/components/NowCard.svelte");
  const next = code("/src/components/NextLine.svelte");
  const card = code("/src/components/NoteCard.svelte");
  const view = code("/src/components/wall/WallView.svelte");
  const app = code("/src/App.svelte");

  it("the Now card: Open it opens the note, × puts it away, Later… opens the When card on the task taken once, its set puts it away with the time (M6, L3)", () => {
    expect(now).toMatch(/async function act\(a: Act\) \{\s*if \(a === "open"\) return openNext\(\);/);
    expect(now).toMatch(/function openNext\(\) \{\s*if \(entry\?\.kind === "next"\) openUpNext\(entry\);/);
    expect(now).toMatch(/function dismiss\(\) \{\s*if \(entry\?\.kind === "next"\) void dismissUpNext\(entry\);/);
    expect(now).toMatch(/class="x"[^>]*onclick=\{dismiss\}/);
    expect(now).toMatch(/data-now-when[^>]*onclick=\{toggleWhen\}/);
    expect(now).toMatch(/const task = laterTask\(entry\);[\s\S]*?whenTask = task;\s*whenFor = entry\.key;/);
    // (Keyed on the entry, and on its task as it opened, by `whenStill`: done or gone, it closes;
    // its rule tested as it behaves in wakeStore.test.ts.)
    expect(now).toMatch(/let whenLive = \$derived\(whenStill\(whenTask, store\.itemsByNote\)\);/);
    expect(now).toMatch(/let whenOpen = \$derived\(entry\?\.kind === "next" && whenFor === entry\.key && whenLive\);/);
    expect(now).toMatch(/if \(whenFor != null && !whenLive\) whenFor = null;/);
    expect(now).toMatch(/\{@const task = whenTask\}/);
    expect(now).toMatch(/onSet=\{\(w\) => setUpNextLater\(e, task, w\)\}/);
    expect(now).not.toMatch(/nextTask/);
    // (L6: the region says what it holds.)
    expect(now).toMatch(/aria-label=\{view\.tone === "next" \? t\("Up next"\) : t\("Ringing now"\)\}/);
  });

  it("wall_seen is written only from the person's own buttons: never at mount, never from a component itself", () => {
    const writers = Object.keys(SRC).filter((p) => !p.endsWith(".test.ts") && /markSeen\(|unmarkSeen\(|"wall_seen"/.test(code(p)));
    expect(writers.sort()).toEqual(["/src/lib/upNext.ts", "/src/lib/wall.svelte.ts"]);
    const up = code("/src/lib/upNext.ts");
    expect(up).toMatch(/export function openUpNext[\s\S]*?void wall\.markSeen\(e\.key\);/);
    expect(up).toMatch(/mine = await wall\.markSeen\(e\.key\);/);
    expect(up).toMatch(/if \(mine\) await wall\.unmarkSeen\(e\.key\);/);
    // (Their callers: click handlers and the When card's set, nothing in an effect.)
    for (const f of ["openUpNext", "dismissUpNext", "setUpNextLater"]) {
      const callers = Object.keys(SRC).filter((p) => p.endsWith(".svelte") && new RegExp(`${f}\\(`).test(code(p)));
      expect(callers).toEqual(["/src/components/NowCard.svelte"]);
    }
    const effects = [...now.matchAll(/\$effect\(\(\) => \{[\s\S]*?\n {2}\}\);/g)].map((m) => m[0]).join("\n");
    expect(effects).not.toMatch(/UpNext|markSeen|setSetting/);
    // (Its When card, open, has the note sizes' corner step aside: it reaches it at a narrow window.)
    expect(now).toMatch(/if \(whenOpen\) return holdCornerOver\(\);/);
  });

  it("Next: the Up next entry opens its note; at one entry's room it gives way to its spark and word (M2)", () => {
    expect(next).toMatch(/<button class="show"[^>]*onclick=\{\(\) => showUp\(up\.id\)\}/);
    // (The Wall's own tour gives way first, your view put back. 1.5.1 audit A5.)
    expect(next).toMatch(/function showUp\(id: number\) \{\s*wallTour\.close\("covered"\);\s*store\.focusNote\(id\);/);
    expect(next).toMatch(/container: next-list \/ inline-size;/);
    expect(next).toMatch(/@container next-list \(max-width: 21\.6em\) \{\s*\.entry\.up:has\(\+ \.entry\) \{\s*flex: 0 0 auto;\s*width: auto;\s*\}\s*\.entry\.up:has\(\+ \.entry\) \.text \{\s*display: none;/);
    // (Its note still in its label and tip.)
    expect(next).toMatch(/data-tip=\{e\.up \? noteTitle\(e\.up\)/);
    expect(next).toMatch(/aria-label=\{t\("Up next: \{note\}\. Show it", \{ note: noteTitle\(up\) \}\)\}/);
  });

  it("the card: its tab inside it in the columns only, said in its label (L6); its foot only where a Wall is, going there lit (M6)", () => {
    expect(card).toMatch(/class="next-tab" aria-hidden="true" class:inside=\{!onWall \|\| landing\}/);
    expect(card).toMatch(/aria-label=\{woke \? t\("Up next: \{note\}", \{ note: noteTitle\(note\) \}\) : noteTitle\(note\)\}/);
    expect(card).toMatch(/let footOn = \$derived\(footWall\(!!onWall && !landing, store\.view, store\.openPlace\)\);/);
    expect(card).toMatch(/wallUi\.light = \{ board, id: out\.link\.id, at: Date\.now\(\), keys: !!document\.activeElement\?\.matches\(":focus-visible"\) \};\s*wallUi\.pick\("wall"\);/);
    expect(view).toMatch(/const plan = lightPlan\(cam, x\.shape\.box, size\(\), bottomTaken\(\), l\.at, Date\.now\(\)\);/);
    expect(view).toMatch(/litTimer = setTimeout\(\(\) => \(lit = null\), LIT_MS\);/);
    // (L7: the light let go as the columns show again.)
    expect(app).toMatch(/async function toColumns[\s\S]*?wallUi\.light = null;/);
  });

  it("the foot on ruled and grid paper: one 24 px line right after the add row's, its half line after it, the ideas' rules under it (M5)", () => {
    const css = src("/src/components/NoteCard.svelte").split("<style>")[1];
    expect(css).toMatch(/\.card\.lined\.has-foot :global\(\.add-row\.lined\) \{\s*padding-bottom: 0;/);
    expect(css).toMatch(/\.lined \.next-foot \{\s*padding-bottom: 12px;\s*margin-top: 0;/);
    expect(css).toMatch(/\.lined \.next-foot\.tinted \{\s*background-image: var\(--lines\);/);
    expect(css).toMatch(/\.lined \.to \{\s*height: 24px;/);
  });

  it("the far form's spark (L5), the threads' band on a dark board (L1), the pill at the label row's end, the buttons kept in the card's middle (L2; extra round M1)", () => {
    const note = code("/src/components/wall/WallNote.svelte");
    // (W4: in the colour dot's place, never in the title's line.)
    expect(note).toMatch(/\{#if woke && farRows > 0\}<span class="spark" aria-hidden="true"><Icon name="sparkle"[^\n]*\{:else\}<span class="dot"/);
    // (Its label says it: wallFar `farNoteLabel`, W4 fix round.)
    expect(note).toMatch(/aria-label=\{farName\.label\}/);
    const threads = code("/src/components/wall/WallThreads.svelte");
    expect(threads).toMatch(/\{#if halo\}<path class="halo halo-line" d=\{s\.d\} pathLength="1" \/>/);
    expect(threads).toMatch(/querySelectorAll\("\.line, \.halo-line"\)/);
    // (In the dark mode: in the light one the paper's inks, no band. W4 fix round.)
    expect(view).toMatch(/halo=\{darkBoard && !ink\}/);
    expect(view).toMatch(/let darkBoard = \$derived\(lookIsDark\(look\.shown\)\);/);
    // (Left of the buttons by the buttons' settled width, never moving them: no margin of theirs,
    // rings or Up next alike; outside the entries' crossfade, so it keeps the focus.)
    expect(now).toMatch(/<div class="acts" use:actsWidth>/);
    expect(now).toMatch(/\{#if list\.length > 1\}\s*<button class="more" style:--acts-w="\{actsW\}px"/);
    expect(now).toMatch(/filter\(\(el\) => !\(el as HTMLElement\)\.inert\)/);
    expect(now).not.toMatch(/more-room/);
    const css = src("/src/components/NowCard.svelte").split("<style>")[1];
    expect(css).toMatch(/\.more \{\s*position: absolute;\s*top: calc\(var\(--s4\) - 3px\);\s*right: calc\(18px \+ var\(--acts-w\) \+ 18px\);/);
    expect(css).not.toMatch(/\.acts \{[^}]*margin-top/);
  });
});

describe("the foot's words (L8)", () => {
  const key = "Show its threads on the wall (to “{name}” and {n} more)";
  it("English and French, one and more", () => {
    expect(en[key as keyof typeof en]).toEqual({ one: "Show its threads on the wall (to “{name}” and {n} more)", other: "Show its threads on the wall (to “{name}” and {n} more)" });
    expect(fr[key as keyof typeof fr]).toEqual({ one: "Afficher ses fils sur le mur (vers « {name} » et {n} autre)", other: "Afficher ses fils sur le mur (vers « {name} » et {n} autres)" });
    expect(Object.keys(fr)).not.toContain("Show its threads on the wall: next, “{name}” and {n} more");
  });
});
