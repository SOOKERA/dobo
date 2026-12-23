// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The short tours one player draws (pageTours.ts): the page beside and details beside the tour of
// writing. Their words in both languages; each its own setting, kept from a backup put back; when each
// starts by itself (once, calm, never over what the person was doing) and how each is asked for again;
// the Wall's tour with its page's station once pages exist; and the pieces on the screen: one player for
// all, the sheet no longer sliding out by itself, nothing written.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n, keysText, t, type Key } from "./i18n.svelte";
import { fr } from "./i18n/fr";
import { vaultTours } from "./i18n/fr-vault-tours";
import { BESIDE_STATIONS, BESIDE_WORDS, FOOT_SAMPLE, KINDS_STATIONS, KINDS_WORDS, PAGE_TOURS } from "./pageTours";
import { GAP, placeStation, stationPieces, type Piece } from "./writingTourPlan";
import { WALL_PLAN, WALL_STEPS, wallSteps } from "./wallTourPlan";

const raw = import.meta.glob<string>(
  [
    "/src/App.svelte",
    "/src/components/page/Sheet.svelte",
    "/src/components/page/PageTour.svelte",
    "/src/components/page/PageTourPlayer.svelte",
    "/src/components/page/PageTourBeside.svelte",
    "/src/components/page/PageTourStation.svelte",
    "/src/components/SizeControl.svelte",
    "/src/components/settings/HelpPage.svelte",
    "/src-tauri/src/backup.rs",
  ],
  { query: "?raw", import: "default", eager: true },
);
const src = (p: string) => raw[p].replace(/\r\n/g, "\n");
const text = (ps: Piece[]) => ps.map((p) => ("cap" in p ? `[${p.cap}]${p.glue}` : p.text)).join("");
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

afterEach(() => {
  i18n.choice = "en";
});

describe("their words", () => {
  it("every station has a title and words, in English and in French, the French part registered", () => {
    for (const def of Object.values(PAGE_TOURS)) {
      expect(def.name in fr && def.step in fr, def.id).toBe(true);
      for (const st of def.stations) {
        const w = def.words[st];
        expect(w, `${def.id} ${st}`).toBeTruthy();
        expect(w.title in fr && w.body in fr, `${def.id} ${st}`).toBe(true);
      }
    }
    for (const k of ["edgeOut"] as const) expect(BESIDE_WORDS[k].body in vaultTours).toBe(true);
    for (const c of FOOT_SAMPLE) expect(c.what in fr, c.what).toBe(true);
  });

  it("their keycaps are their placeholders; details say what it is and where they all are, and nothing else", () => {
    for (const [st, w] of Object.entries(BESIDE_WORDS)) expect(placeholders(w.body), st).toEqual(Object.keys(w.caps).sort());
    for (const st of KINDS_STATIONS) {
      const named = placeholders(KINDS_WORDS[st].body).filter((k) => !(k in KINDS_WORDS[st].caps));
      for (const k of named) expect(["board", "kind"]).toContain(k);
      for (const lang of ["en", "fr"] as const) {
        i18n.choice = lang;
        expect(t(KINDS_WORDS[st].body, { kind: "Livre", board: "Livres" })).not.toMatch(/\{\w+\}/);
      }
    }
  });

  it("read naturally in both languages: the button's keys as the app names them, French typography", () => {
    const say = () => text(stationPieces(BESIDE_WORDS.button, (k: Key, p) => t(k, p), keysText));
    expect(say()).toBe("This button, or [Ctrl+Shift+E], brings the page out and puts it away.");
    i18n.choice = "fr";
    expect(say()).toBe("Ce bouton, ou [Ctrl+Maj+E], sort la page et la range.");
    expect(t(KINDS_WORDS.details.body, { kind: "Livre" })).toBe("Chaque Livre a les mêmes détails\u00a0: ajoutez ceux que vous voulez garder, puis remplissez-les ici. Pointez le mot Livre, où qu’il soit, pour les revoir.");
    expect(t("Tour of the page beside")).toBe("Visite de la page à côté");
    expect(t("Tour of details")).toBe("Visite des détails");
    expect(t("Tour of details, step {a} of {b}", { a: 2, b: 4 })).toBe("Visite des détails, étape 2 sur 4");
    // (The tour of writing's block menu, with @.)
    const blocks = text(stationPieces(PAGE_TOURS.writing.words.blocks, (k: Key, p) => t(k, p)));
    expect(blocks).toContain("[@], n’importe où, fait un lien vers une autre note ou un tableau.");
    i18n.choice = "en";
    expect(text(stationPieces(PAGE_TOURS.writing.words.blocks, (k: Key, p) => t(k, p)))).toContain("[@] anywhere links another note or board.");
  });
});

describe("their settings", () => {
  it("each its own, kept with what was shown here when a backup is put back (SHOWN_ONCE, CHOSEN_HERE)", () => {
    const rs = src("/src-tauri/src/backup.rs");
    const once = rs.match(/const SHOWN_ONCE: \[&str; (\d+)\] = \[([^\]]*)\];/);
    expect(once).not.toBeNull();
    const keys = [...once![2].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
    expect(keys.length).toBe(Number(once![1]));
    for (const def of Object.values(PAGE_TOURS)) expect(keys, def.seen).toContain(def.seen);
    const chosen = rs.match(/pub const CHOSEN_HERE: \[&str; \d+\] = \[(.*)\];/)![1];
    for (let i = 0; i < keys.length; i++) expect(chosen, `SHOWN_ONCE[${i}]`).toContain(`SHOWN_ONCE[${i}]`);
    expect(new Set(Object.values(PAGE_TOURS).map((d) => d.seen)).size).toBe(4);
  });
});

describe("where a station goes", () => {
  it("left of a thing at the room's right edge (the page at the board's edge), level with its middle", () => {
    const room = { x: 12, y: 12, w: 1256, h: 600 };
    const edge = { x: 1176, y: 60, w: 112, h: 540 };
    const p = placeStation(edge, { w: 320, h: 170 }, room, false, false, true);
    expect(p.side).toBe("left");
    expect(p.x).toBe(1176 - GAP - 320);
    expect(p.y).toBe(Math.round(60 + 270 - 85));
    // (No room to its left: as before.)
    expect(placeStation({ ...edge, x: 200 }, { w: 320, h: 170 }, room, false, false, true).side).not.toBe("left");
  });
});

describe("the Wall's tour, once pages exist", () => {
  it("has its page's station before Back; the others keep their places", () => {
    expect(wallSteps(true)).toEqual(WALL_STEPS);
    expect(wallSteps(false)).not.toContain("long");
    expect(WALL_STEPS.indexOf("long")).toBe(WALL_STEPS.length - 2);
    expect(wallSteps(true).indexOf("threads")).toBe(wallSteps(false).indexOf("threads"));
    expect(WALL_PLAN.long.title in fr && WALL_PLAN.long.text in fr).toBe(true);
    i18n.choice = "fr";
    expect(t(WALL_PLAN.long.text)).toBe("Tirez vers le bas le bord inférieur d’une note\u00a0: sa page s’affiche ici, à lire et à cocher. Double-cliquez sur ses mots pour écrire.");
  });

  it("a run takes its stations as it starts: eight with pages, seven without", async () => {
    vi.resetModules();
    const { testStore } = await import("./testStore");
    const { store } = await testStore();
    const { wallTour } = await import("./wallTour.svelte");
    expect(store.begun).toBe(false);
    wallTour.start("menu");
    expect(wallTour.steps).toEqual(wallSteps(false));
    wallTour.close("done");
    store.pages = [{ note: store.notes[0]?.id ?? 1, rev: 1, holds: 1 } as (typeof store.pages)[number]];
    wallTour.start("menu");
    expect(wallTour.steps.length).toBe(8);
    for (let k = 1; k < 8; k++) wallTour.next();
    expect(wallTour.step).toBe("back");
    wallTour.close("done");
  });
});

describe("when they start, and how they are asked again", () => {
  let target: EventTarget;
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  async function load(search = "?vault=sample") {
    const { testStore } = await import("./testStore");
    const { store } = await testStore(search);
    target = new EventTarget();
    vi.stubGlobal("window", Object.assign(target, { matchMedia: () => ({ matches: false, addEventListener() {} }) }));
    const start = await import("./writingTourStart");
    const runs = await import("./writingTour.svelte");
    store.items = store.items.map((i) => (i.ring_state ? { ...i, ring_state: "" as const } : i));
    for (const k of ["beside_tour_seen", "kinds_tour_seen"]) delete store.settings[k];
    return { store, start, ...runs };
  }
  const press = (type: string, more: Record<string, unknown> = {}) => target.dispatchEvent(Object.assign(new Event(type), more));
  const ctx = (on: number, over: Partial<{ current: () => boolean; short: () => boolean; busy: () => boolean }> = {}) => ({ on, current: () => true, short: () => false, ...over });

  it("after 400 ms of quiet, once; a hand at work, its place busy or gone, another tour showing: not now", async () => {
    const { store, start, besideTour, kindsTour, writingTour } = await load();
    let again = 0;
    start.maybeStartPageTour(besideTour, ctx(5), (s) => !s && again++);
    press("keydown", { key: "a" });
    vi.advanceTimersByTime(1000);
    expect(besideTour.open).toBe(false);
    expect(again).toBe(1);
    start.maybeStartPageTour(besideTour, ctx(5, { busy: () => true }), (s) => !s && again++);
    expect(again).toBe(2);
    start.maybeStartPageTour(besideTour, ctx(5, { current: () => false }));
    vi.advanceTimersByTime(1000);
    expect(besideTour.open).toBe(false);
    writingTour.start("menu", 1);
    start.maybeStartPageTour(besideTour, ctx(5));
    vi.advanceTimersByTime(1000);
    expect(besideTour.open).toBe(false);
    writingTour.close("gone");
    start.maybeStartPageTour(besideTour, ctx(5));
    vi.advanceTimersByTime(399);
    expect(besideTour.open).toBe(false);
    vi.advanceTimersByTime(1);
    expect(besideTour.open).toBe(true);
    expect(besideTour.note).toBe(5);
    expect(besideTour.how).toBe("first");
    // (One at a time.)
    start.maybeStartPageTour(kindsTour, ctx(2));
    vi.advanceTimersByTime(1000);
    expect(kindsTour.open).toBe(false);
    expect(start.pageTourCovered(kindsTour)).toBe(true);
    expect(start.pageTourCovered(besideTour)).toBe(false);
    besideTour.showing();
    besideTour.next();
    besideTour.close("covered");
    await vi.waitFor(() => expect(store.settings.beside_tour_seen).toBeTruthy());
    start.maybeStartPageTour(besideTour, ctx(5));
    vi.advanceTimersByTime(1000);
    expect(besideTour.open).toBe(false);
  });

  it("seen only once shown and closed by the person, or gone past its first station; each by its own setting", async () => {
    const { store, start, kindsTour } = await load();
    const run = () => {
      start.maybeStartPageTour(kindsTour, ctx(2));
      vi.advanceTimersByTime(400);
    };
    run();
    kindsTour.close("done");
    expect(store.settings.kinds_tour_seen).toBeFalsy();
    run();
    kindsTour.showing();
    kindsTour.close("covered");
    expect(store.settings.kinds_tour_seen).toBeFalsy();
    run();
    kindsTour.showing();
    kindsTour.back();
    await vi.waitFor(() => expect(store.settings.kinds_tour_seen).toBeTruthy());
    expect(store.settings.beside_tour_seen).toBeFalsy();
    expect(store.settings.writing_tour_seen).toBeFalsy();
    expect(kindsTour.n).toBe(4);
  });

  it("details, asked: on the page showing when it is something, else the one of them written in last, opened for it", async () => {
    const { store, start, kindsTour } = await load();
    const { page } = await import("./page.svelte");
    const n = start.kindsNote();
    expect(n).not.toBeNull();
    expect(store.boardOfNote({ id: n! })).toBeFalsy();
    expect(store.kindOf({ id: n! })).toBeTruthy();
    start.askKindsTour("settings");
    await vi.waitFor(() => expect(page.open).toBe(true));
    expect(page.noteId).toBe(n);
    expect(page.from).toBe("tour");
    expect(kindsTour.take(n!)).toBe(true);
    kindsTour.close("done");
    // (Nothing that is anything: nowhere to take it.)
    store.pages = store.pages.map((p) => ({ ...p, kind: null }));
    await page.leave();
    expect(start.kindsNote()).toBeNull();
    expect(start.kindsTourCanStart()).toBe(false);
  });

  it("the page beside, asked: never where it has no room (docked, a narrow window); else on a board whose page holds something", async () => {
    const { store, start, besideTour } = await load();
    const { besideUi } = await import("./beside.svelte");
    besideUi.room = 420;
    expect(start.besideTourCant()).toBe("room");
    start.askBesideTour("menu");
    expect(besideTour.asked).toBeNull();
    besideUi.room = 1200;
    expect(start.besideTourCant()).toBeNull();
    const b = start.besideBoard();
    expect(b).not.toBeNull();
    start.askBesideTour("settings");
    expect(besideTour.asked).toMatchObject({ how: "settings", note: b });
    expect(store.openPlace?.id).toBe(b);
  });
});

describe("their pieces on the screen", () => {
  it("one player for all four, mounted where each one's place is", () => {
    for (const f of ["/src/components/page/PageTour.svelte", "/src/components/page/PageTourBeside.svelte"]) expect(src(f), f).toContain("<PageTourPlayer ");
    expect(src("/src/App.svelte")).toContain("<PageTourBeside />");
    expect(src("/src/components/page/PageTourStation.svelte")).toContain("{tab}</span>");
  });

  it("the page beside no longer slides out by itself the first time: its tour has it peek, and back", () => {
    const sheet = src("/src/components/page/Sheet.svelte");
    expect(sheet).not.toContain("besideUi.hint");
    expect(sheet).toContain("sheetNow.peek = peek;");
  });

  it("never write: no save, no step for Undo, no editor, no setting of their own but as each closes (`marking`)", () => {
    for (const f of ["/src/components/page/PageTour.svelte", "/src/components/page/PageTourPlayer.svelte", "/src/components/page/PageTourBeside.svelte", "/src/components/page/PageTourStation.svelte"]) {
      const s = src(f);
      for (const w of ["savePage", "writingStep", "putWriting", "hostWriting", "openEditor", "loadEditor", "history.record", "setSetting", "execCommand", "vaultDo", "vaultWrite", "giveKind", "besideUi.keep", "besideUi.toggle"]) expect(s, `${f}: ${w}`).not.toContain(w);
    }
  });

  it("the '?' menu has each place's own; Settings › Help a row for each, only for places someone has met", () => {
    const sc = src("/src/components/SizeControl.svelte");
    expect(sc).toContain('label: t("Tour of the page beside"), hint: t("30 s"), primary: true, run: () => askBesideTour("menu")');
    expect(sc).toContain('label: t("Tour of details"), hint: t("30 s"), run: () => askKindsTour("menu")');
    const help = src("/src/components/settings/HelpPage.svelte");
    expect(help).toContain('...(besideTourCant() === "none"');
    expect(help).toContain("...(liveKinds().length");
    expect(help.indexOf('elsewhere("Tour of writing"')).toBeLessThan(help.indexOf('elsewhere("Tour of the page beside"'));
    expect(help.indexOf('elsewhere("Tour of the page beside"')).toBeLessThan(help.indexOf('elsewhere("Tour of details"'));
  });
});
