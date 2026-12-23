// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's own tour, its slots (T0): the words in both languages, the plan's seven steps, its
// start never at once (T2's rules: wallTourStart.test.ts), the settings unset by default, the
// shell mounted in WallView and called once.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { walltour } from "./i18n/fr-walltour";
import { vaultTours } from "./i18n/fr-vault-tours";
import { fr, parts } from "./i18n/fr";
import { i18n, keysText, t, type Key } from "./i18n.svelte";
import { SAMPLE_WORDS, WALL_PLAN, WALL_STEPS, wallSteps, type Cap } from "./wallTourPlan";

const raw = import.meta.glob<string>(["/src/components/wall/WallTour.svelte", "/src/components/wall/WallView.svelte"], { query: "?raw", import: "default", eager: true });
const src = (p: string) => raw[p].replace(/\r\n/g, "\n");

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const cap = (c: Cap) => ("keys" in c ? keysText(c.keys) : t(c.word));
/** A step's words, its keycaps in [[ ]] (each is a keycap of its own on the page, so French
 * typography never spaces one: « menu [[?]] »). */
const say = (id: (typeof WALL_STEPS)[number]) => {
  const s = WALL_PLAN[id];
  return t(s.text, Object.fromEntries(Object.entries(s.caps).map(([k, c]) => [k, `[[${cap(c)}]]`])));
};

afterEach(() => {
  i18n.choice = "en";
});

describe("the Wall tour's words", () => {
  it("are registered in the French dictionary, as a part of their own", () => {
    expect(parts.walltour).toBe(walltour);
    for (const k of Object.keys(walltour)) expect(k in fr, k).toBe(true);
  });

  it("every step's title, text and keycap words, and the samples', have French", () => {
    const keys: Key[] = [];
    for (const id of WALL_STEPS) {
      const s = WALL_PLAN[id];
      keys.push(s.title, s.text, ...(s.zoomText ? [s.zoomText] : []));
      for (const c of Object.values(s.caps)) if ("word" in c) keys.push(c.word);
    }
    keys.push(SAMPLE_WORDS.first.title, ...SAMPLE_WORDS.first.lines, SAMPLE_WORDS.next.title, ...SAMPLE_WORDS.next.lines, ...SAMPLE_WORDS.words, SAMPLE_WORDS.zone, SAMPLE_WORDS.picture);
    // (The page's station, of the vault: its French with the vault's tours.)
    for (const k of keys) expect(k in walltour || k in vaultTours, k).toBe(true);
  });

  it("the ways in, the toast, the half-line and the screen reader's words are laid down", () => {
    for (const k of [
      "Wall tour",
      "Wall tour, step {a} of {b}",
      "Tour of the wall",
      "1 min",
      "Take the tour",
      "Not now",
      "Seven short steps on the wall itself: moving, tools, pictures, the pencil, threads.",
      "New: a one-minute tour of the wall.",
      "Every board has a second side: its wall, where notes, pictures and words go freely. Click this switch or press {keys}. It has its own short tour.",
      "Every board has a second side: its wall, where notes, pictures and words go freely. Open a board, Work or Personal, then click its Columns · Wall switch, or press {keys}. It has its own short tour.",
      "Skip",
      "Back",
      "Next (tour)",
      "Done (tour)",
    ] as Key[])
      expect(k in walltour, k).toBe(true);
    i18n.choice = "fr";
    expect(t("Wall tour, step {a} of {b}", { a: 2, b: 7 })).toBe("Visite du mur, étape 2 sur 7");
    expect(t("New: a one-minute tour of the wall.")).toBe("Nouveau\u00a0: une visite du mur en une minute.");
  });

  it("each step's placeholders are its keycaps, and read naturally in both languages", () => {
    for (const id of WALL_STEPS) expect(placeholders(WALL_PLAN[id].text), id).toEqual(Object.keys(WALL_PLAN[id].caps).sort());
    // (The wheel set to zoom: its own line, with the same keys, D2.)
    expect(placeholders(WALL_PLAN.move.zoomText!)).toEqual(["fit"]);
    expect(WALL_PLAN.move.zoomText).toContain("The wheel zooms.");
    expect(say("move")).toBe("The wheel moves the view and [[Ctrl+wheel]] zooms. Hold the right button and drag to go anywhere; [[Shift+1]] shows the whole wall.");
    expect(say("back")).toBe("After the tour, ‹\u00a0Back, [[Esc]] or [[Ctrl+Shift+W]] turns the board over again. Find this tour in the [[?]] menu.");
    i18n.choice = "fr";
    expect(say("move")).toBe("La molette déplace la vue et [[Ctrl+molette]] zoome. Maintenez le bouton droit et glissez pour aller où vous voulez\u202f; [[Maj+1]] montre tout le mur.");
    expect(say("back")).toBe("Après la visite, ‹\u00a0Retour, [[Échap]] ou [[Ctrl+Maj+W]] vous ramène aux colonnes. Retrouvez cette visite dans le menu [[?]].");
    expect(say("pencil")).toBe("[[D]] prend le crayon\u00a0: dessinez sur une image comme sur un tirage, les traits la suivent. [[E]] pour la gomme.");
  });
});

describe("the Wall tour's plan", () => {
  it("has seven steps, in order, each with its words and its place", () => {
    expect(WALL_STEPS).toEqual(["side", "move", "tools", "pics", "pencil", "threads", "long", "back"]);
    // (The page's station only once pages exist; the others keep their numbers: the samples name theirs.)
    expect(wallSteps(false)).toEqual(["side", "move", "tools", "pics", "pencil", "threads", "back"]);
    expect(wallSteps(true)).toEqual(WALL_STEPS);
    expect(Object.keys(WALL_PLAN).sort()).toEqual([...WALL_STEPS].sort());
    expect(WALL_STEPS.map((id) => WALL_PLAN[id].beside)).toEqual(["notes", "zoom", "dock", "picture", "picture", "thread", "notes", "switch"]);
    expect(WALL_STEPS.map((id) => WALL_PLAN[id].layer)).toEqual(["world", "glass", "glass", "world", "world", "world", "world", "glass"]);
    // (The ghost hand, only where pointing can't teach: the right button's drag, the pencil's ring.)
    expect(WALL_STEPS.filter((id) => WALL_PLAN[id].hand)).toEqual(["move", "pencil"]);
    // (A thing of the wall's own brings a sample when the wall has none; a control never does.)
    for (const id of WALL_STEPS) expect(WALL_PLAN[id].sample != null, id).toBe(WALL_PLAN[id].layer === "world");
  });
});

describe("the Wall tour's stubs and settings", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  // (T2 filled the stubs: wallTourStart.test.ts has their rules. Here: nothing starts at once.)
  it("start nothing at once: maybeStart waits its quiet, shouldToast never offers someone new; the settings are unset", async () => {
    const { testStore } = await import("./testStore");
    const { store } = await testStore("?walltour=new");
    const { wallTour } = await import("./wallTour.svelte");
    const { maybeStart, shouldToast } = await import("./wallTourStart");
    const { wallTourSeen, wallTourOffered } = await import("./wallTourSettings");
    const ctx = { board: "main:work", how: "turn" as const, first: true, narrow: false, docked: true, cam: { x: 0, y: 0, zoom: 1 }, current: () => true };
    expect(maybeStart(ctx)).toBeUndefined();
    expect(wallTour.open).toBe(false);
    expect(shouldToast(ctx, store.settings)).toBe(false);
    expect(wallTourSeen()).toBe(false);
    expect(wallTourOffered()).toBe(false);
    expect(store.settings.wall_tour_seen).toBeUndefined();
    expect(store.settings.wall_tour_offered).toBeUndefined();
  });

  it("the state goes forward and back, closes from the first step's Back, and a close the person makes on a run that shows counts as seen", async () => {
    const { testStore } = await import("./testStore");
    const { store } = await testStore("?walltour=new");
    const { wallTour } = await import("./wallTour.svelte");
    const { wallTourSeen } = await import("./wallTourSettings");
    // (A Wall showing it: the tour's camera, as WallView's, never saved.)
    let cam = { x: 0, y: 0, zoom: 1 };
    const camera = { get: () => cam, size: () => ({ w: 1200, h: 700 }), bottom: () => 60, ease: (to: typeof cam) => ((cam = to), Promise.resolve()), home: (to: typeof cam) => ((cam = to), Promise.resolve()), land: () => {}, set: (to: typeof cam) => void (cam = to), flush: () => {} };
    const hands = { things: () => ({ notes: [], pictures: [], threads: [], loose: [] }), select: () => () => {} };
    expect(wallTour.layer.samples).toEqual([]);
    wallTour.start("menu");
    wallTour.attach(camera, hands);
    expect([wallTour.open, wallTour.i, wallTour.step, wallTour.how]).toEqual([true, 0, "side", "menu"]);
    wallTour.next();
    wallTour.next();
    expect([wallTour.i, wallTour.dir, wallTour.step]).toEqual([2, 1, "tools"]);
    wallTour.back();
    expect([wallTour.i, wallTour.dir]).toEqual([1, -1]);
    wallTour.start("first");
    expect(wallTour.how).toBe("menu");
    let closed = 0;
    wallTour.onClose(() => closed++);
    const off = wallTour.onClose(() => closed += 10);
    off();
    wallTour.back();
    wallTour.back();
    expect([wallTour.open, wallTour.how, closed]).toEqual([false, null, 1]);
    expect(wallTourSeen()).toBe(true);
    const at = store.settings.wall_tour_seen;
    expect(typeof at).toBe("number");
    // (Seen once: a later close keeps the first time.)
    wallTour.start("settings");
    wallTour.attach(camera, hands);
    for (let i = 0; i < 7; i++) wallTour.next();
    expect(wallTour.open).toBe(false);
    expect(store.settings.wall_tour_seen).toBe(at);
  });
});

describe("the Wall tour's shell", () => {
  it("draws nothing until the tour shows on it (T1: all of it under `{#if r.live}`: its run, wallTourRun.svelte.ts), and is mounted on the Wall's stage, over its dock", () => {
    const shell = src("/src/components/wall/WallTour.svelte");
    expect(shell.slice(shell.lastIndexOf("</script>") + 9).trim().startsWith("{#if r.live}")).toBe(true);
    const view = src("/src/components/wall/WallView.svelte");
    const mount = view.indexOf("<WallTour ");
    expect(mount).toBeGreaterThan(view.indexOf("<WallDock "));
    expect(mount).toBeLessThan(view.indexOf("<WallMenus "));
    expect(view.slice(mount, view.indexOf("/>", mount))).toContain("camera={tourCamera}");
  });

  it("WallView calls maybeStart once, at the end of its opening glide", () => {
    const view = src("/src/components/wall/WallView.svelte");
    expect(view.match(/maybeStart\(/g)).toHaveLength(1);
    const glide = view.slice(view.indexOf("async function glideIn("), view.indexOf("async function glideOut("));
    expect(glide).toContain("maybeStart({");
    // (After the docked ease-out, which it awaits.)
    expect(glide.indexOf("maybeStart({")).toBeGreaterThan(glide.indexOf("await easeTo(zoomCamera(cam, DOCKED_ZOOM"));
  });
});
