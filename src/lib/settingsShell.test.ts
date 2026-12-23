// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Settings' shell and pages, read as written (the browser checks play them): nothing fetched as
// a view is made (views are rehearsed off the page), the warm-up makes every page, each page has
// its heading for screen readers and its parts their titles.
import { afterEach, describe, expect, it, vi } from "vitest";
import { PAGE_PLACES } from "./settingsNav";
import { dipIn, dipOut, driftIn, driftOut, pushIn, pushOut, replayHeld, type Played } from "./motion";

const SRC = import.meta.glob<string>(["/src/components/Settings.svelte", "/src/components/settings/*.svelte", "/src/lib/settingsState.svelte.ts", "/src/App.svelte"], { query: "?raw", import: "default", eager: true });
const src = (p: string) => SRC[p].replace(/\r\n/g, "\n");
const FILE: Record<string, string> = { general: "GeneralPage", window: "WindowPage", days: "DaysPage", calwall: "CalWallPage", keyboard: "KeyboardPage", keys: "KeysPage", notes: "NotesPage", help: "HelpPage", updates: "UpdatesPage" };
const page = (k: string) => src(`/src/components/settings/${FILE[k]}.svelte`);

describe("Settings made off the page fetches nothing", () => {
  it("the backend is asked only from the state's load(), which the shell calls from an effect", () => {
    expect(src("/src/components/Settings.svelte")).toMatch(/\$effect\(\(\) => untrack\(\(\) => s\.load\(\)\)\);/);
    const state = src("/src/lib/settingsState.svelte.ts");
    expect(state.slice(0, state.indexOf("load() {"))).not.toMatch(/store\.backend\./);
    for (const k of PAGE_PLACES) {
      const script = page(k).slice(0, page(k).indexOf("</script>"));
      // (Outside a handler or an effect: none at all in a page's script but inside an $effect.)
      const outside = script.replace(/\$effect\(\(\) => \{[\s\S]*?\n {2}\}\);/g, "");
      expect(outside, k).not.toMatch(/store\.backend\.\w+\(/);
    }
  });
  it("the warm-up makes every page; App still rehearses Settings whole, laid out once where it opens", () => {
    expect(src("/src/App.svelte")).toMatch(/\[Settings, \{ onClose: none, whole: true \}, \{ lay: "\.shell" \}\]/);
    expect(src("/src/components/settings/Pages.svelte")).toMatch(/new Set\(untrack\(\(\) => \(whole \? PAGE_PLACES : /);
  });
});

describe("every page has its heading, every part of several its title", () => {
  it("a visually hidden h2 of the page's name, its id the page's label", () => {
    for (const k of PAGE_PLACES) expect(page(k), k).toMatch(new RegExp(`^<h2 class="visually-hidden" id="settings-page-${k}">\\{t\\("[^"]+"\\)\\}</h2>`, "m"));
    expect(src("/src/components/settings/Pages.svelte")).toMatch(/aria-labelledby="settings-page-\{k\}"/);
  });
  it("a part's title is an h3, its page's parts in their order", () => {
    expect(src("/src/components/settings/Part.svelte")).toMatch(/\{#if title\}<h3>\{title\}<\/h3>\{\/if\}/);
    const parts = (k: string) => [...page(k).matchAll(/<Part key="([a-z]+)"/g)].map((m) => m[1]);
    expect(parts("general")).toEqual(["appearance", "size", "start"]);
    expect(parts("window")).toEqual(["mode", "screen"]);
    expect(parts("days")).toEqual(["day", "work", "reminders", "tidy"]);
    expect(parts("calwall")).toEqual(["calendar", "wall"]);
    expect(parts("keyboard")).toEqual(["shortcuts"]);
    expect(parts("notes")).toEqual(["backups", "archive", "files", "computer"]);
    expect(parts("help")).toEqual(["help"]);
    expect(parts("updates")).toEqual(["updates", "about"]);
  });
});

describe("`whole` makes everything (the warm-up off the page), and only then", () => {
  it("every page, A's list and B's column; the background making waits for a real opening", () => {
    const shell = src("/src/components/Settings.svelte");
    expect(src("/src/components/settings/Pages.svelte")).toMatch(/new Set\(untrack\(\(\) => \(whole \? PAGE_PLACES : /);
    expect(shell).toMatch(/let listMade = \$state\(untrack\(\(\) => whole \|\| layout === "A"\)\);/);
    expect(shell).toMatch(/let navMade = \$state\(untrack\(\(\) => whole \|\| layout === "B"\)\);/);
    expect(shell).toMatch(/\{#if listMade\}<Contents /);
    expect(shell).toMatch(/\{#if navMade\}<SideNav /);
    // (Made ahead from an effect only, which the warm-up never runs; not at all under `whole`.)
    expect(shell).toMatch(/\$effect\(\(\) => \{\n {4}if \(whole\) return;\n {4}let gone = false;/);
    // (Each FoundLabel made with its page: an opening makes only what it shows.)
    expect(src("/src/components/settings/Pages.svelte")).toMatch(/\{#if made\.has\(k\)\}<div class="found"><FoundLabel page=\{k\} onOpen=\{open\} \/><\/div><Page \/>\{\/if\}/);
  });
});

describe("searching right after opening and after a close", () => {
  const pages = () => src("/src/components/settings/Pages.svelte");
  it("the pages not made yet are made two at first, then one a frame; nothing matches only once all were searched", () => {
    expect(pages()).toMatch(/const FIRST_MADE = 2;/);
    expect(pages()).toMatch(/made = new Set\(\[\.\.\.made, \.\.\.missing\.slice\(0, FIRST_MADE\)\]\);/);
    expect(pages()).toMatch(/none = !runFind\(el, text, \{ animate: !reduced\(\) \}\)\.any && allMade\(\);/);
    expect(pages()).not.toMatch(/makeAll\(/);
  });
  it("a search finishing after Settings closed marks nothing", () => {
    expect(pages()).toMatch(/if \(!alive \|\| !el\.isConnected\) return;/);
    expect(pages()).toMatch(/return \(\) => void \(alive = false\);/);
  });
  it("what was found is said, politely", () => {
    expect(pages()).toMatch(/<span class="visually-hidden" aria-live="polite">\{finding \? said : ""\}<\/span>/);
  });
});

describe("Back's chain in the shell", () => {
  const shell = () => src("/src/components/Settings.svelte");
  it("a search first (kept for Forward), then up one level, then closed", () => {
    expect(shell()).toMatch(/function onBack\(\) \{\n {4}if \(q\.trim\(\)\) \{\n {6}left = q;\n {6}q = "";\n {6}return;\n {4}\}\n {4}const b = back\(nav\);\n {4}if \(!b\) return onClose\(\);\n {4}moveTo\(b\);/);
    expect(shell()).toMatch(/function onForward\(\) \{\n {4}if \(left && !q\.trim\(\)\) \{/);
    expect(shell()).toMatch(/pushLayer\(\(\) => onClose\(\), \{ back: \(\) => onBack\(\), forward: \(\) => onForward\(\) \}\)/);
    // (Esc answers a restore's question "Keep mine" first, on Your notes, with a layer of its own:
    // Settings' stays, and the next Esc closes it.)
    expect(shell()).toMatch(/if \(askingRestore\) return pushLayer\(\(\) => s\.keepMine\(\)\);/);
  });
  it("Alt+Left and Alt+Right in the search field are Back and Forward", () => {
    const k = shell().slice(shell().indexOf("function findKey("));
    expect(k).toMatch(/e\.altKey && !e\.ctrlKey && !e\.metaKey && !e\.shiftKey && \(e\.key === "ArrowLeft" \|\| e\.key === "ArrowRight"\)/);
    expect(k).toMatch(/\(e\.key === "ArrowLeft" \? onBack : onForward\)\(\)/);
  });
  it("Page Up and Page Down from outside the screens (the search field, the column) scroll the one showing, the results while searching", () => {
    const k = shell().slice(shell().indexOf("function pageKey("));
    expect(k).toMatch(/if \(settingsTour\.open \|\| bodyEl\?\.contains\(e\.target as Node\)\) return;/);
    expect(k).toMatch(/const el = searching \? pagesEl\?\.foundScroller\(\) : screenOf\(nav\.here\);/);
    expect(shell()).toMatch(/bind:this=\{sheetEl\}\n {2}onkeydown=\{pageKey\}/);
  });
  it("Back gives the keyboard back to what opened the place left (A's row for its page)", () => {
    expect(shell()).toMatch(/openers\.get\(from\)/);
    expect(shell()).toMatch(/to === "contents" \? inEl\.querySelector<HTMLElement>\(`\[data-page-row="\$\{from\}"\]`\)/);
  });
  it("the dip's turn never runs at once (reduced motion fades nothing out): whoever asked holds it first", () => {
    expect(shell()).toMatch(/return \(dipWait = \(async \(\) => \{\n(?: {6}\/\/.*\n)* {6}await null;/);
  });
  it("a switch, or a search, ends a move at the dip's turn, unseen, not before it fades", () => {
    const s = shell();
    const ro = s.slice(s.indexOf("const ro = new ResizeObserver"), s.indexOf("ro.observe(el)"));
    expect(ro.indexOf("endMoves();")).toBeGreaterThan(ro.indexOf("dip(["));
    const find = s.slice(s.indexOf("function syncFound()"), s.indexOf("$effect(() => {\n    void q;"));
    expect(find.indexOf("endMoves();")).toBeGreaterThan(find.indexOf("dip([bodyEl]"));
  });
  it("the dip's fade in starts two frames after the turn: a long first layout never eats it", () => {
    expect(shell()).toMatch(/for \(const f of todo\) f\(\);\n {6}await tick\(\);\n(?: {6}\/\/.*\n)* {6}await frame\(\);\n {6}await frame\(\);/);
  });
  it("each screen's run ends on its own, one faded out leaving sight at once; a move taking over lets a fading screen finish and drops one never seen", () => {
    const s = shell();
    expect(s).toMatch(/function letGo\(me: Run\) \{[\s\S]*?if \(!me\.to && !runs\.some\(\(r\) => r\.place === me\.place\)\) showing = showing\.filter\(\(p\) => p !== me\.place\);/);
    expect(s).toMatch(/\} else if \(!r\.to\) runs\.push\(r\);/);
    expect(s).toMatch(/const was = unseen \? 0 : \(seen\.get\(from\) \?\? 1\);/);
    expect(s).toMatch(/if \(was > GONE\) start\(from, outEl, prior\.get\(from\) \?\? pOut, 0, was\);/);
  });
  it("a layout switch keeps the keyboard on the matching place; A's list comes back from B's automatic General", () => {
    const s = shell();
    expect(s).toMatch(/nav = l === "A" && listInB && nav === listInB \? pagesAt<Place>\("contents"\) : toLayout\(nav, l\);/);
    expect(s).toMatch(/listInB = l === "B" && was\.here === "contents" \? nav : null;/);
    expect(s).toMatch(/const keyed = !!a && \(!!listEl\?\.contains\(a\) \|\| !!navEl\?\.contains\(a\)\);/);
  });
});

describe("the moves, reduced motion included", () => {
  const motion = (reduce: boolean) => vi.stubGlobal("window", { matchMedia: () => ({ matches: reduce }) });
  afterEach(() => vi.unstubAllGlobals());
  const at = (p: Played, t: number) => p.css!(t, 1 - t);

  it("A's push: 280 ms, the page over from 100 %, the one under to -30 % fading; the same track both ways", () => {
    motion(false);
    expect(pushIn().duration).toBe(280);
    expect(at(pushIn(), 0)).toBe("transform:translateX(100.000%)");
    expect(at(pushOut(), 0)).toBe("opacity:0.000;transform:translateX(-30.000%)");
    // (Turning back never jumps: the page's way in and its way out are one track, the list's too.)
    for (const t of [0, 0.3, 0.7, 1]) {
      expect(at(pushIn(), t)).toBe(at(pushOut(undefined, { back: true }), t));
      expect(at(pushOut(), t)).toBe(at(pushIn(undefined, { back: true }), t));
    }
  });
  it("B's drift: out 140 ms rising, in from 60 ms over 240 ms from below; in with dir is out with -dir", () => {
    motion(false);
    expect([driftOut().duration, driftIn().delay, driftIn().duration]).toEqual([140, 60, 240]);
    // (Never a moment of bare ground: the two together stay above 0.2 the whole way.)
    const ease = (p: Played, ms: number) => {
      const d = p.delay ?? 0;
      const x = Math.min(1, Math.max(0, (ms - d) / p.duration!));
      return p.easing ? p.easing(x) : x;
    };
    for (let ms = 0; ms <= 300; ms += 16) expect(1 - ease(driftOut(), ms) + ease(driftIn(), ms), `${ms} ms`).toBeGreaterThan(0.2);
    expect(at(driftIn(undefined, { dir: 1 }), 0)).toBe("opacity:0.000;transform:translateY(10.00px)");
    for (const t of [0, 0.5, 1]) expect(at(driftIn(undefined, { dir: 1 }), t)).toBe(at(driftOut(undefined, { dir: -1 }), t));
  });
  it("the dip: 90 ms out, 160 in", () => {
    motion(false);
    expect([dipOut().duration, dipIn().duration]).toEqual([90, 160]);
  });
  it("reduced motion: 140 ms fades for the push and the drift, nothing moves; the dip only fades in, 100 ms", () => {
    motion(true);
    for (const p of [pushIn(), pushOut(), pushIn(undefined, { back: true }), pushOut(undefined, { back: true }), driftIn(), driftOut()]) {
      expect(p.duration).toBe(140);
      expect(p.delay ?? 0).toBe(0);
      expect(at(p, 0.5)).not.toMatch(/transform/);
    }
    expect(dipOut().duration).toBe(0);
    expect(dipIn().duration).toBe(100);
    // (The chip jumps; a part is scrolled to at once.)
    expect(src("/src/components/settings/SideNav.svelte")).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\n {4}\.chip \{\n {6}transition: opacity 140ms;/);
    expect(src("/src/components/settings/Pages.svelte")).toMatch(/behavior: smooth && !reduced\(\) \? "smooth" : "auto"/);
  });
  it("replayHeld: held at its first frame through its delay, turned back from where it is seen, ended at once by finish", () => {
    motion(false);
    let time = 0;
    const anims: { opts: KeyframeAnimationOptions; onfinish: null | (() => void); cancelled: boolean; currentTime: number }[] = [];
    const node = {
      animate: (_f: Keyframe[], opts: KeyframeAnimationOptions) => {
        const a = { opts, onfinish: null as null | (() => void), cancelled: false, get currentTime() { return time; }, cancel() { a.cancelled = true; } };
        anims.push(a as never);
        return a;
      },
    } as unknown as Element;
    let ends = 0;
    const r = replayHeld(node, driftIn(), 1, 0, () => ends++);
    expect(anims[0].opts).toMatchObject({ delay: 60, fill: "both" });
    time = 60;
    expect(r.t()).toBe(0);
    time = 60 + 240;
    expect(r.t()).toBe(1);
    // (Turned back halfway: no delay, from there.)
    const back = replayHeld(node, driftOut(undefined, { dir: -1 }), 0, 0.5, () => ends++);
    expect(anims[1].opts.delay).toBe(0);
    back.finish();
    back.finish();
    expect(ends).toBe(1);
    expect(anims[1].cancelled).toBe(true);
    expect(back.t()).toBe(0);
  });
});
