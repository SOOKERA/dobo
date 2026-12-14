// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Pre-release fix round 2, covers (design/app-audit/fixes2-audit/covers.md): Settings' kept
// sections out of sight set aside before a language switch writes the new words and as the
// window's width changes, then kept again (L1), and the tests the audit found missing: a smooth
// scroll from Settings' end played on a page of its own (M1), Settings' headings (M2).
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./calm", () => ({ calmMoment: () => new Promise(() => {}) }));

import { beforeNewWords, i18n, switchLanguage } from "./i18n.svelte";
import { EndHold, setAside, type Scroller } from "./settingsRoom";

afterEach(() => {
  vi.unstubAllGlobals();
});

const SRC = import.meta.glob<string>(["/src/components/Settings.svelte"], { query: "?raw", import: "default", eager: true });
const settings = () => SRC["/src/components/Settings.svelte"];
/** A function's body in a component's code. */
const body = (s: string, head: string) => {
  const at = s.indexOf(head);
  expect(at, head).toBeGreaterThan(-1);
  return s.slice(at, s.indexOf("\n  }\n", at));
};

// ---- A small Settings page: its sections, each kept or not, one holding the keyboard ----
type Sec = Element & { key: string; kept: () => boolean };
function sheet(keys: string[], keptAt: (k: string) => boolean = () => true) {
  const classes = (init: string[]) => {
    const set = new Set(init);
    return { set, list: { add: (c: string) => void set.add(c), remove: (c: string) => void set.delete(c), contains: (c: string) => set.has(c) } as unknown as DOMTokenList };
  };
  const focusIn = new Set<string>();
  const secs = keys.map((key) => {
    const c = classes(keptAt(key) ? ["kept"] : []);
    return { key, classList: c.list, kept: () => c.set.has("kept"), contains: (e: unknown) => e === focus && focusIn.has(key) } as unknown as Sec;
  });
  const focus = { focus: true } as unknown as Element;
  const own = classes(["whole"]);
  const el = {
    classList: own.list,
    querySelectorAll: (sel: string) => (sel === "section.kept" ? secs.filter((s) => s.kept()) : secs),
  } as unknown as ParentNode & { classList: DOMTokenList };
  return { el, secs, focus, focusIn, whole: () => own.set.has("whole"), sec: (k: string) => secs.find((s) => s.key === k)! };
}

describe("Settings' kept sections out of sight set aside before the new words and a new width (fixes 2, covers L1)", () => {
  const KEYS = ["Appearance", "Updates", "Window", "Notes", "Keyboard", "Help", "About"];
  it("only those wholly out of sight and not holding the keyboard; the page drawn whole goes back to drawing what shows", () => {
    const p = sheet(KEYS);
    p.focusIn.add("Help");
    const inSight = new Set<Element>([p.sec("Appearance"), p.sec("Updates")]);
    expect(setAside(p.el, inSight, p.focus)).toBe(true);
    expect(p.secs.filter((s) => s.kept()).map((s) => s.key)).toEqual(["Appearance", "Updates", "Help"]);
    expect(p.whole()).toBe(false);
  });
  it("nothing to give back (every one in sight, or none kept yet): says so, no frame asked for", () => {
    const p = sheet(KEYS);
    expect(setAside(p.el, new Set(p.secs), null)).toBe(false);
    expect(setAside(sheet(KEYS, () => false).el, new Set(), null)).toBe(false);
  });

  /** A page with Settings open and no words in sight: the switch's steps (smooth round G9's). */
  function page() {
    vi.stubGlobal("NodeFilter", { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 });
    vi.stubGlobal("Node", { TEXT_NODE: 3 });
    vi.stubGlobal("window", { innerWidth: 420, innerHeight: 900, matchMedia: () => ({ matches: false }), dispatchEvent: () => true });
    vi.stubGlobal("getComputedStyle", () => ({ display: "block", contentVisibility: "visible" }));
    vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => setTimeout(() => cb(0), 0));
    vi.stubGlobal("document", { documentElement: { lang: "en" }, querySelectorAll: () => [], createTreeWalker: () => ({ nextNode: () => null }) });
    return {
      getBoundingClientRect: () => ({ top: 0, bottom: 900, left: 0, right: 420, width: 420, height: 900 }),
      classList: { add: () => {}, remove: () => {} },
      contains: () => false,
      isConnected: true,
      closest: () => null,
    } as unknown as Element;
  }
  it("a switch from Settings: those out of sight are given back while no words show, before the new ones are written", async () => {
    const scope = page();
    i18n.system = "en";
    i18n.choice = "en";
    const p = sheet(KEYS);
    const inSight = new Set<Element>([p.sec("Appearance")]);
    const seen: string[] = [];
    const stop = beforeNewWords(() => {
      seen.push(i18n.lang);
      return setAside(p.el, inSight, null);
    });
    let keptAtApply = -1;
    await switchLanguage("fr", () => void (keptAtApply = p.secs.filter((s) => s.kept()).length), scope);
    stop();
    expect(seen).toEqual(["en"]);
    expect(i18n.lang).toBe("fr");
    // (When the new words went in, only the one in sight was still laid out whole.)
    expect(keptAtApply).toBe(1);
    i18n.choice = "en";
  });

  it("Settings asks before the new words and on a change of width, never while searching or before it knows what shows", () => {
    const s = settings();
    expect(s).toMatch(/\$effect\(\(\) => beforeNewWords\(spare\)\);/);
    const spare = body(s, "function spare(): boolean {");
    expect(spare).toMatch(/if \(!el \|\| q\.trim\(\) \|\| !inSight\.size\) return false;/);
    expect(spare).toMatch(/const any = setAside\(el, inSight, document\.activeElement\);\s*if \(any\) keepRest\(\);\s*return any;/);
    // (A width only: a taller or shorter window lays no section out anew.)
    expect(s).toMatch(/const resized = \(\) => \{\s*if \(window\.innerWidth === w\) return;\s*w = window\.innerWidth;\s*resizedAt = performance\.now\(\);\s*spare\(\);/);
    expect(s).toMatch(/window\.addEventListener\("resize", resized\);/);
    // (What is in sight, as last drawn: an IntersectionObserver over the page, never a layout read.)
    expect(s).toMatch(/new IntersectionObserver\([\s\S]*?\{ root: el \},\s*\);\s*for \(const s of el\.querySelectorAll\("section"\)\) io\.observe\(s\);/);
    // (The comment no longer says the switch sets them aside by itself.)
    expect(s).not.toMatch(/A change of look or language sets what is out of sight aside/);
  });
  it("then kept again in calm moments, once the window's width is still and the switch is over (every section back for screen readers)", () => {
    const keep = body(settings(), "function keepRest() {");
    expect(keep).toMatch(/await calmMoment\(gone, 20\);/);
    expect(keep).toMatch(/if \(wait <= 0 && languageAtRest\(\)\) return true;/);
    expect(keep).toMatch(/const wait = RESIZE_QUIET - \(performance\.now\(\) - resizedAt\);/);
    expect(keep).toMatch(/if \(sec\.classList\.contains\("kept"\)\) continue;/);
    expect(keep).toMatch(/sec\.classList\.add\("kept"\);/);
    // (A new pass stops the last; closing stops it.)
    expect(settings()).toMatch(/\$effect\(\(\) => \{\s*if \(!sheetEl\) return;\s*untrack\(keepRest\);\s*return \(\) => void keeping\+\+;\s*\}\);/);
    // (Nothing in Settings takes `.kept` off but `setAside`.)
    expect(settings()).not.toMatch(/classList\.remove\("kept"\)/);
  });
});

// ---- A page that scrolls: a smooth scroll plays a frame at a time, each firing `scroll` ----
/** Settings' page as the hold sees it: 8 000 px tall in a window 827 px tall, its end at 7 173. */
function scroller() {
  const calls: ScrollToOptions[] = [];
  const page = {
    scrollTop: 0,
    scrollHeight: 8000,
    clientHeight: 827,
    scrollTo: (o: ScrollToOptions) => void calls.push(o),
  };
  return { page: page as Scroller & typeof page, calls };
}
/** What Settings does on each scroll event (`onScroll` and `moved`). */
const scrollEvent = (end: EndHold, el: Scroller) => (end.moving(), end.scrolled(el));

describe("a smooth scroll from Settings' end is never pulled back (fixes 2, covers M1 test)", () => {
  it("the crumb from the very end: up to the top, sections growing under the glide, not pulled back", () => {
    const { page, calls } = scroller();
    const end = new EndHold();
    // (The wheel down to the very end: held.)
    for (const top of [400, 3000, 7000, 7173]) ((page.scrollTop = top), scrollEvent(end, page));
    end.settled(page, true);
    expect(end.on).toBe(true);
    // The crumb: Settings lets the end go and starts its own smooth scroll (`toTop`).
    end.on = false;
    // (Its first frames move a pixel or two, still at the bottom; a section above grows meanwhile.)
    for (const top of [7171, 7169, 7072, 6200, 3000, 800, 0]) {
      page.scrollTop = top;
      scrollEvent(end, page);
      if (top === 7072) {
        page.scrollHeight += 120;
        expect(end.grew(page)).toBe(false);
      }
    }
    end.settled(page, true);
    expect(page.scrollTop).toBe(0);
    expect(calls).toEqual([]);
  });
  it("F1 › Help from the end: lands on Help and stays", () => {
    const { page, calls } = scroller();
    const end = new EndHold();
    // (End, its glide down to the very end.)
    end.on = true;
    for (const top of [2000, 6000, 7173]) ((page.scrollTop = top), scrollEvent(end, page));
    end.settled(page, true);
    // F1: Settings lets the end go and glides to Help (`goTo`).
    end.on = false;
    for (const top of [7172, 7100, 6500, 5902]) ((page.scrollTop = top), scrollEvent(end, page));
    end.settled(page, true);
    expect(page.scrollTop).toBe(5902);
    expect(calls).toEqual([]);
  });
  it("held, it stays at the end as the last sections take their real height: at once, or once a glide stops", () => {
    const { page, calls } = scroller();
    const end = new EndHold();
    end.on = true; // (End)
    page.scrollTop = 7173;
    page.scrollHeight += 200;
    expect(end.grew(page)).toBe(true);
    expect(page.scrollTop).toBe(8200);
    // (On End's glide: not snapped under it, glided on to the real end once it stops.)
    page.scrollTop = 7000;
    scrollEvent(end, page);
    page.scrollHeight += 100;
    expect(end.grew(page)).toBe(true);
    expect(page.scrollTop).toBe(7000);
    end.settled(page, false);
    expect(calls).toEqual([{ top: 8300, behavior: "auto" }]);
  });
  it("Settings plays it so: each scroll, each grown section, each stop goes to the hold", () => {
    const s = settings();
    expect(s).toMatch(/const end = new EndHold\(\);/);
    expect(s).toMatch(/end\.scrolled\(sheetEl\);/);
    expect(s).toMatch(/if \(!end\.grew\(el\) && pinned && performance\.now\(\) < pinned\.until\) place\(pinned\.key, false\);/);
    expect(s).toMatch(/const settled = \(\) => \{\s*clearTimeout\(quiet\);\s*end\.settled\(el, !reduced\(\)\);/);
    expect(s).toMatch(/const moved = \(\) => \{\s*end\.moving\(\);/);
  });
});

describe("Settings' headings, every one for screen readers once calm (fixes 2, covers M2 test)", () => {
  // The browser check (design/app-audit/log/fixes2-covers.md): 22 headings, 31 buttons and 9
  // switches at 420 px in English once calm, after a language switch and a change of width too.
  const tpl = () => settings().slice(settings().indexOf("</script>"), settings().indexOf("<style"));
  it("sixteen sections, each with its heading, in the page's order", () => {
    const t = tpl();
    const keys = [...t.matchAll(/<section data-key="([^"]+)"/g)].map((m) => m[1]);
    expect(keys).toEqual(["Appearance", "Updates", "Window", "Notes", "Archive", "Calendar", "The Wall", "My day", "Screen", "Work hours", "Reminders", "Keyboard", "Backups", "Start", "Help", "About"]);
    const h3 = [...t.matchAll(/<h3>\{t\("([^"]+)"\)\}<\/h3>/g)].map((m) => m[1]);
    expect(h3).toEqual(keys);
  });
  it("eight headings within them always, one more with backups listed: 24 in the sample", () => {
    const h4 = [...tpl().matchAll(/<h4[^>]*>\{t\("([^"]+)"\)\}<\/h4>/g)].map((m) => m[1]);
    expect(h4).toEqual(["Tidy the Inbox", "On the board", "In the Calendar", "On the wall", "In the boards’ tree", "Everywhere", "Your backups", "Keys to know", "Gestures"]);
    expect(16 + h4.length - 1).toBe(24);
  });
});
