// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Settings tour: its five steps and what each points at in A and in B,
// where Settings shows for each, when it starts by itself, when it counts as seen, its flag (kept
// across a restore), its words in English and French, the run (start, steps, every way out, the
// put-back), the Help row that replays it, and the shell's start rule, mount and handle.
import { afterEach, beforeAll, describe, expect, it, vi, type Mock } from "vitest";
import { MIN_H, MIN_W, SAMPLE, SAYS, SETTINGS_TOUR_SEEN, STEPS, bubbleAt, capped, homeOf, mayStart, placeOf, seenBy, snapped, targetOf, wordsOf, type StartCtx } from "./settingsTourPlan";
import { fr } from "./i18n/fr";
import { i18n, t, type Key } from "./i18n.svelte";
import type { SettingsTourHandle } from "./settingsTour.svelte";
import type { Place } from "./settingsNav";

const raw = import.meta.glob<string>(
  ["/src/components/Settings.svelte", "/src/components/settings/SettingsTour.svelte", "/src/components/settings/HelpPage.svelte", "/src/lib/backendMock.ts", "/src-tauri/src/backup.rs", "/src/App.svelte"],
  { query: "?raw", import: "default", eager: true },
);
const src = (p: string) => raw[p].replace(/\r\n/g, "\n");

afterEach(() => {
  i18n.choice = "en";
});

describe("the plan", () => {
  it("has five steps, in their order", () => {
    expect([...STEPS]).toEqual(["pages", "page", "search", "keys", "help"]);
  });
  it("points at something in A and in B on every step", () => {
    for (const s of STEPS)
      for (const l of ["A", "B"] as const) {
        const tg = targetOf(s, l);
        expect(tg.a.length, `${s} ${l}`).toBeGreaterThan(0);
        expect(tg.pad).toBeGreaterThan(0);
      }
    // A: the contents card, the way back (the arrow and the path), the field with the screens'
    // top under it, the Keyboard row, the Help row; B: the column, Window's page, the field and
    // its results beside it, the column's rows.
    expect(targetOf("pages", "A").a).toEqual([".list nav.ca-card"]);
    expect(targetOf("pages", "B").a).toEqual([".nav nav.side"]);
    expect(targetOf("page", "A").a).toEqual([".head .back", ".head nav.path .crumb"]);
    expect(targetOf("page", "B")).toMatchObject({ a: ['.body .page[data-page="window"] .part'], first: true, cap: true });
    expect(targetOf("search", "A")).toMatchObject({ a: [".find .find-field"], below: "join" });
    expect(targetOf("search", "B")).toMatchObject({ a: [".find .find-field"], below: "apart" });
    expect(targetOf("keys", "A")).toMatchObject({ a: ['.list [data-page-row="keyboard"]'], side: "below" });
    expect(targetOf("keys", "B")).toMatchObject({ a: ['.nav [data-page-row="keyboard"]'], side: "right" });
    expect(targetOf("help", "A").a).toEqual(['.list [data-page-row="help"]']);
    expect(targetOf("help", "B").a).toEqual(['.nav [data-page-row="help"]']);
  });
  it("moves Settings for real: Window on the second and third steps, A's list for the rows", () => {
    const at = (l: "A" | "B") => STEPS.map((s) => placeOf(s, l));
    expect(at("A")).toEqual(["contents", "window", "window", "contents", "contents"]);
    expect(at("B")).toEqual(["general", "window", "window", null, null]);
    expect(homeOf("A")).toBe("contents");
    expect(homeOf("B")).toBe("general");
  });
  it("places its bubble beside B's column, under (or above) everything else", () => {
    const row = { x: 24, y: 260, w: 232, h: 36 };
    expect(bubbleAt(row, 340, 160, 880, 900, "right")).toEqual({ x: 268, y: 260 });
    // (No room on the right: under it.)
    expect(bubbleAt(row, 340, 160, 560, 900, "right").y).toBe(260 + 36 + 12);
    expect(bubbleAt({ x: 24, y: 700, w: 512, h: 60 }, 340, 160, 560, 900, "below").y).toBeLessThan(700);
    // A tall window is cut to leave the bubble its room under it.
    const c = capped({ x: 0, y: 100, w: 500, h: 800 }, 160, 900);
    expect(c.y + c.h + 12 + 160 + 16).toBeLessThanOrEqual(900);
    expect(capped({ x: 0, y: 100, w: 500, h: 200 }, 160, 900).h).toBe(200);
    // Cut, it ends under a whole row of the list, never across one.
    const full = { x: 0, y: 100, w: 500, h: 500 };
    const rows = [166, 226, 286, 346, 406];
    expect(snapped({ ...full, h: 220 }, full, rows, 6)).toEqual({ ...full, h: 286 + 6 - 100 });
    expect(snapped(full, full, rows, 6)).toEqual(full);
    expect(targetOf("pages", "A").rows).toBe(".list nav.ca-card .ca-row");
  });
});

describe("starting by itself", () => {
  const PLAIN: StartCtx = { at: false, seen: false, query: "", recording: false, hidden: false, w: 560, h: 800, covered: false };
  it("starts at a plain opening, never seen, nothing in the way", () => {
    expect(mayStart(PLAIN)).toBe(true);
    expect(mayStart({ ...PLAIN, w: MIN_W, h: MIN_H })).toBe(true);
  });
  it("waits for the next plain opening otherwise", () => {
    expect(mayStart({ ...PLAIN, at: true })).toBe(false);
    expect(mayStart({ ...PLAIN, seen: true })).toBe(false);
    expect(mayStart({ ...PLAIN, query: "dark" })).toBe(false);
    expect(mayStart({ ...PLAIN, query: "  " })).toBe(true);
    expect(mayStart({ ...PLAIN, recording: true })).toBe(false);
    expect(mayStart({ ...PLAIN, hidden: true })).toBe(false);
    expect(mayStart({ ...PLAIN, covered: true })).toBe(false);
    expect(mayStart({ ...PLAIN, w: MIN_W - 1 })).toBe(false);
    expect(mayStart({ ...PLAIN, h: MIN_H - 1 })).toBe(false);
    expect([MIN_W, MIN_H]).toEqual([360, 420]);
  });
});

describe("seen", () => {
  it("counts on Done, Skip, × and Esc, or once past the first step", () => {
    for (const why of ["done", "skip", "x", "esc"] as const) expect(seenBy(why, 0), why).toBe(true);
    expect(seenBy("gone", 0)).toBe(false);
    expect(seenBy("gone", 1)).toBe(true);
    expect(seenBy("gone", 4)).toBe(true);
  });
  it("is a shown-once flag, kept across a restore (backup.rs SHOWN_ONCE) and set in the preview by ?settingstour", () => {
    expect(SETTINGS_TOUR_SEEN).toBe("settings_tour_seen");
    const rs = src("/src-tauri/src/backup.rs");
    expect(rs).toMatch(/const SHOWN_ONCE: \[&str; \d+\] = \[[^\]]*"settings_tour_seen"/);
    const mock = src("/src/lib/backendMock.ts");
    expect(mock).toContain('params.get("settingstour")');
    expect(mock).toContain('if (settingsTourFlag === "new") delete data.settings.settings_tour_seen;');
    expect(mock).toContain('else if (settingsTourFlag === "seen") data.settings.settings_tour_seen = Date.now();');
  });
});

describe("its words, in English and French", () => {
  const keys: Key[] = [...STEPS.flatMap((s) => [wordsOf(s, "A"), wordsOf(s, "B")].flatMap((w) => [w.title, w.text])), SAMPLE, SAYS, "Tour of Settings", "Five short steps in Settings itself: its pages, the search, the keys."];
  it("has every word in French", () => {
    for (const k of keys) expect(Object.keys(fr), k).toContain(k);
  });
  it("words A and B each their own way on the first two steps; names the keys it says", () => {
    expect(wordsOf("pages", "A").text).not.toBe(wordsOf("pages", "B").text);
    expect(wordsOf("page", "A")).toMatchObject({ keys: "Alt+Left" });
    expect(wordsOf("page", "B").keys).toBeUndefined();
    expect(wordsOf("search", "A")).toMatchObject({ keys: "Ctrl+F" });
    for (const s of STEPS) for (const l of ["A", "B"] as const) expect(!!wordsOf(s, l).keys, `${s} ${l}`).toBe(wordsOf(s, l).text.includes("{keys}"));
  });
  it("types “dark” in English and « sombre » in French, and announces the step", () => {
    expect(t(SAMPLE)).toBe("dark");
    expect(t(SAYS, { a: 2, b: 5 })).toBe("Settings tour, step 2 of 5");
    i18n.choice = "fr";
    expect(t(SAMPLE)).toBe("sombre");
    expect(t(SAYS, { a: 2, b: 5 })).toBe("Visite des paramètres, étape 2 sur 5");
    expect(t("Settings, in eight pages")).toBe("Les Paramètres, en huit pages");
  });
});

describe("a run", () => {
  let mod: typeof import("./settingsTour.svelte");
  let store: typeof import("./store.svelte").store;
  beforeAll(async () => {
    const { testStore } = await import("./testStore");
    ({ store } = await testStore());
    mod = await import("./settingsTour.svelte");
  });
  type Fake = SettingsTourHandle & {
    at: Place;
    q: string;
    go: Mock<(p: Place) => void>;
    setQuery: Mock<(v: string) => void>;
    ahead: Mock<() => Promise<void>>;
    restore: Mock<(to: { place: Place; q: string }) => void>;
  };
  function fake(place: Place = "contents", q = ""): Fake {
    const h: Fake = {
      at: place,
      q,
      here: () => h.at,
      layout: () => "A" as const,
      go: vi.fn((p: Place) => void (h.at = p)),
      query: () => h.q,
      setQuery: vi.fn((v: string) => void (h.q = v)),
      sheet: () => undefined,
      ahead: vi.fn(async () => {}),
      restore: vi.fn((to: { place: Place; q: string }) => void ((h.at = to.place), (h.q = to.q))),
    };
    return h;
  }
  const unseen = async () => {
    await store.setSetting(SETTINGS_TOUR_SEEN, null);
    expect(mod.settingsTourSeen()).toBe(false);
  };

  it("never starts without Settings; starts from Help where Settings is, its search emptied meanwhile", async () => {
    const { settingsTour, askSettingsTour } = mod;
    askSettingsTour();
    expect(settingsTour.open).toBe(false);
    const h = fake("help", "tour");
    const detach = settingsTour.attach(h);
    askSettingsTour();
    expect(settingsTour).toMatchObject({ open: true, i: 0, how: "help" });
    expect(h.setQuery).toHaveBeenCalledWith("");
    // Steps, one at a time, either way; Forward never goes past Done.
    settingsTour.next();
    settingsTour.next();
    expect(settingsTour.step).toBe("search");
    settingsTour.back();
    expect([settingsTour.i, settingsTour.dir]).toEqual([1, -1]);
    settingsTour.go(4);
    expect(settingsTour.i).toBe(1);
    // Esc: closed, Settings put back where it began with its search (the shell's `restore`).
    h.at = "window";
    settingsTour.close("esc");
    expect(settingsTour.open).toBe(false);
    expect(h.restore).toHaveBeenCalledWith({ place: "help", q: "tour", under: null });
    detach();
  });
  it("started on All keys reached from Help, it puts All keys back under Help", () => {
    const { settingsTour, askSettingsTour } = mod;
    const h = { ...fake("keys"), under: () => "help" as const };
    const detach = settingsTour.attach(h);
    askSettingsTour();
    settingsTour.close("x");
    expect(h.restore).toHaveBeenCalledWith({ place: "keys", q: "", under: "help" });
    detach();
  });

  it("is seen on Skip, and when Settings closes once past the first step; not when it closes on the first", async () => {
    const { settingsTour } = mod;
    await unseen();
    let h = fake();
    let detach = settingsTour.attach(h);
    settingsTour.start("first");
    // Settings closing under it on the first step (its handle detaching): not seen, no put-back.
    detach();
    expect(settingsTour.open).toBe(false);
    expect(h.restore).not.toHaveBeenCalled();
    expect(mod.settingsTourSeen()).toBe(false);
    // Past the first step, then Settings closing: seen.
    h = fake();
    detach = settingsTour.attach(h);
    settingsTour.start("first");
    settingsTour.next();
    detach();
    expect(mod.settingsTourSeen()).toBe(true);
    // Skip (Back on the first step): seen, put back.
    await unseen();
    h = fake();
    detach = settingsTour.attach(h);
    settingsTour.start("first");
    settingsTour.back();
    expect(settingsTour.open).toBe(false);
    expect(h.restore).toHaveBeenCalledOnce();
    expect(mod.settingsTourSeen()).toBe(true);
    detach();
  });

  it("Done on the last step closes it; what waited for the close runs first", async () => {
    const { settingsTour } = mod;
    const h = fake();
    const detach = settingsTour.attach(h);
    settingsTour.start("help");
    const order: string[] = [];
    settingsTour.onClose(() => order.push("stop"));
    h.restore.mockImplementation(() => void order.push("restore"));
    for (let k = 0; k < 4; k++) settingsTour.next();
    expect(settingsTour.last).toBe(true);
    settingsTour.next();
    expect(settingsTour.open).toBe(false);
    expect(order).toEqual(["stop", "restore"]);
    detach();
  });

  it("starts by itself only when it may, and only once", async () => {
    const { settingsTour, maybeStartSettingsTour } = mod;
    await unseen();
    const h = fake();
    const detach = settingsTour.attach(h);
    const ctx = { at: false, query: "", recording: false, hidden: false, w: 560, h: 800, covered: false };
    // (Not before the notes are read.)
    store.loaded = false;
    expect(maybeStartSettingsTour(ctx)).toBe(false);
    store.loaded = true;
    expect(maybeStartSettingsTour({ ...ctx, query: "dark" })).toBe(false);
    expect(maybeStartSettingsTour({ ...ctx, w: 300 })).toBe(false);
    expect(maybeStartSettingsTour(ctx)).toBe(true);
    expect(settingsTour.how).toBe("first");
    settingsTour.close("x");
    expect(maybeStartSettingsTour(ctx)).toBe(false);
    detach();
  });
});

describe("in the app", () => {
  it("Help › Tour of Settings replays it, between the wall's and the writing's", () => {
    const help = src("/src/components/settings/HelpPage.svelte");
    expect(help).toContain('import { askSettingsTour } from "../../lib/settingsTour.svelte";');
    expect(help).toContain('{ title: "Tour of Settings", text: "Five short steps in Settings itself: its pages, the search, the keys.", run: askSettingsTour },');
    expect(help.indexOf('title: "Tour of Settings"')).toBeLessThan(help.indexOf('elsewhere("Tour of writing"'));
    expect(help.indexOf('title: "Tour of the wall"')).toBeLessThan(help.indexOf('title: "Tour of Settings"'));
  });

  it("the shell mounts it over the sheet, built with it in the warm-up (`whole`)", () => {
    const shell = src("/src/components/Settings.svelte");
    expect(shell).toContain("{#if settingsTour.open || whole}<SettingsTour rehearse={whole && !settingsTour.open} />{/if}");
    // App still rehearses Settings whole.
    expect(src("/src/App.svelte")).toContain('[Settings, { onClose: none, whole: true }, { lay: ".shell" }]');
  });

  it("the shell's start rule: plain openings only, after the opening motion and a quiet moment, not in the warm-up", () => {
    const shell = src("/src/components/Settings.svelte");
    const rule = shell.slice(shell.indexOf("if (whole || untrack(() => at)) return;"));
    expect(rule.length).toBeLessThan(shell.length);
    expect(rule).toMatch(/maybeStartSettingsTour\(\{ at: false, query: q, recording: !!s\.recording, hidden: document\.hidden \|\| store\.peek, w: r\?\.width \?\? 0, h: r\?\.height \?\? 0, covered: layerCount\(\) > n \}\)/);
    expect(rule).toContain("OPENING_MS + QUIET_MS");
  });

  it("closing puts back the place and the search, the keyboard in the search field", () => {
    const shell = src("/src/components/Settings.svelte");
    const restore = shell.slice(shell.indexOf("restore: ({ place, q: v, under }) => {"), shell.indexOf("restore: ({ place, q: v, under }) => {") + 400);
    // (All keys comes back under the page it was reached from, Help included.)
    expect(restore).toContain("go(place, under ? { from: under } : {});");
    expect(shell).toContain('under: () => (nav.here === "keys" ? pageOf(nav) : null),');
    expect(restore).toContain("q = v;");
    expect(restore).toContain("findEl?.focus();");
    // (The tour's own moves never take the keyboard from its bubble; nor does Ctrl+F.)
    expect(shell).toContain("if (settingsTour.open) return;");
    expect(shell).toContain("if (s.recording || settingsTour.open) return;");
  });

  it("the bubble is a dialog that announces its step; its keys and its layer", () => {
    const tour = src("/src/components/settings/SettingsTour.svelte");
    expect(tour).toMatch(/class="bubble" role="dialog" aria-modal="true" aria-labelledby="settings-tour-title" aria-describedby="settings-tour-text"/);
    expect(tour).toContain('aria-live="polite">{t(SAYS, { a: i + 1, b: STEPS.length })}');
    expect(tour).toContain('pushLayer(() => settingsTour.close("esc"), { back: () => settingsTour.back()');
    for (const k of ['e.key === "Escape"', 'e.key === "ArrowRight"', 'e.key === "ArrowLeft"', 'e.key === "Enter"', 'e.key === "Backspace"', 'e.key === "BrowserBack"']) expect(tour).toContain(k);
    // Back reads Skip on the first step.
    // (The word not in use is unheard: the buttons are named "Skip" or "Back", "Next" or "Done".)
    expect(tour).toContain('<span class:on={i === 0} aria-hidden={i !== 0}>{t("Skip")}</span><span class:on={i > 0} aria-hidden={i === 0}>{t("Back")}</span>');
    expect(tour).toContain('<span class:on={!last} aria-hidden={last}>{t("Next (tour)")}</span><span class:on={last} aria-hidden={!last}>{t("Done (tour)")}</span>');
  });

  it("does nothing at mount (the warm-up builds it off the page): Settings is moved only from effects", () => {
    const tour = src("/src/components/settings/SettingsTour.svelte");
    const script = tour.slice(tour.indexOf("<script"), tour.indexOf("</script>"));
    // Every move, search or making ahead sits in an effect, or in a function one calls.
    const top = script.split("\n").filter((l) => /^ {2}[^ /}]/.test(l) && !l.startsWith("  $effect("));
    for (const l of top) expect(l, l).not.toMatch(/\.(go|setQuery|ahead|start|close)\(/);
    expect(script).toContain("let { rehearse = false }");
  });
});
