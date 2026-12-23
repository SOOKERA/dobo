// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W6b: Settings › The Wall (its two settings read as their defaults, what each choice does
// on the Wall: the side a board opens on, the wheel), found by the words people use for it, its keys
// in Settings, the tour's step on the board's switch, What's new 1.5.0, and every Undo step of the
// Wall with its French and its own words back.
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { testStore } from "./testStore";
import { WALL_OPEN_CHOICES, WALL_WHEEL_CHOICES, wallOpenOn, wallWheel } from "./wallSettings";
import { matchSettings, SYNONYMS, type Group } from "./settingsFind";
import { PREFER, STEPS } from "./tourPlan";
import { wallMarked, wheelCamera } from "./wallView";
import { backWords } from "./undoWords";
import { i18n, isKey, t, tIn, type Key } from "./i18n.svelte";
import { entriesOf } from "./whatsnew";

const raw = import.meta.glob<string>(["/src/components/**/*.svelte", "/src/lib/*.ts", "/docs/help/*.md", "/docs/help/fr/*.md"], { query: "?raw", import: "default", eager: true });
const src = (path: string) => (raw[path] ?? "").replace(/\r\n/g, "\n");

let s: Awaited<ReturnType<typeof testStore>>;
let wall: typeof import("./wall.svelte").wall;
let wallTrip: typeof import("./wallTrip.svelte").wallTrip;
let board: string;
beforeAll(async () => {
  s = await testStore("?wall=sample");
  ({ wall } = await import("./wall.svelte"));
  ({ wallTrip } = await import("./wallTrip.svelte"));
  board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
});
afterEach(async () => {
  i18n.choice = "en";
  await s.store.setSetting("wall_open_on", "last");
  await s.store.setSetting("wall_wheel", "pan");
});

describe("Settings › The Wall: its two settings", () => {
  it("read as their defaults until picked: a board opens on the side it was left on, the wheel pans", () => {
    expect(wallOpenOn({})).toBe("last");
    expect(wallWheel({})).toBe("pan");
    // (An older or newer Dobo's value, or nonsense: the default.)
    for (const v of [null, 1, "wall", "zooms", {}, true]) {
      expect(wallOpenOn({ wall_open_on: v })).toBe("last");
      expect(wallWheel({ wall_wheel: v })).toBe("pan");
    }
    expect(wallOpenOn({ wall_open_on: "columns" })).toBe("columns");
    expect(wallWheel({ wall_wheel: "zoom" })).toBe("zoom");
  });

  it("offer two choices each, the default first, every choice read back as the setting it writes", () => {
    expect(WALL_OPEN_CHOICES.map(([k]) => k)).toEqual(["last", "columns"]);
    expect(WALL_WHEEL_CHOICES.map(([k]) => k)).toEqual(["pan", "zoom"]);
    for (const [k] of WALL_OPEN_CHOICES) expect(wallOpenOn({ wall_open_on: k })).toBe(k);
    for (const [k] of WALL_WHEEL_CHOICES) expect(wallWheel({ wall_wheel: k })).toBe(k);
  });

  it("name each choice in both languages", () => {
    const all = [...WALL_OPEN_CHOICES, ...WALL_WHEEL_CHOICES].map(([, l]) => l);
    expect(all.map((l) => tIn("en", l))).toEqual(["Last side used", "Always Columns", "Pans", "Zooms"]);
    expect(all.map((l) => tIn("fr", l))).toEqual(["Dernier côté utilisé", "Toujours les colonnes", "Déplace la vue", "Zoome"]);
    expect(tIn("fr", "The Wall")).toBe("Le mur");
    expect(tIn("fr", "The wheel on the wall")).toBe("La molette sur le mur");
  });

  it("the wall store reads the same settings, as the store holds them", async () => {
    expect(wall.openOn).toBe("last");
    expect(wall.wheel).toBe("pan");
    await s.store.setSetting("wall_wheel", "zoom");
    await s.store.setSetting("wall_open_on", "columns");
    expect(wall.wheel).toBe("zoom");
    expect(wall.openOn).toBe("columns");
  });

  it("Always Columns: every board opens on its columns, its side kept for later, and the tree marks none", async () => {
    await wall.setSide(board, "wall");
    expect(wall.opensOn(board)).toBe("wall");
    expect(wallTrip.opensOn(board)).toBe("wall");
    expect(wallMarked({ kind: "board", key: board }, (k) => wall.opensOn(k))).toBe(true);
    await s.store.setSetting("wall_open_on", "columns");
    expect(wall.opensOn(board)).toBe("columns");
    expect(wallTrip.opensOn(board)).toBe("columns");
    expect(wallMarked({ kind: "board", key: board }, (k) => wall.opensOn(k))).toBe(false);
    // (Its side is still the one it was left on: back to "Last side used", it opens there again.)
    expect(wall.side(board)).toBe("wall");
    await s.store.setSetting("wall_open_on", "last");
    expect(wall.opensOn(board)).toBe("wall");
  });

  it("The wheel: Pans moves the view (Ctrl zooms); Zooms zooms about the pointer, and the Wall asks the store each turn", async () => {
    const cam = { x: 0, y: 0, zoom: 1 };
    const page = { w: 1000, h: 800 };
    const at = { x: 300, y: 200 };
    const turn = { dx: 0, dy: 100, mode: 0, ctrl: false, shift: false };
    const panned = wheelCamera(cam, turn, at, wall.wheel, page);
    expect(panned.zoom).toBe(1);
    expect(panned.y).toBe(-100);
    expect(wheelCamera(cam, { ...turn, ctrl: true }, at, wall.wheel, page).zoom).toBeLessThan(1);
    await s.store.setSetting("wall_wheel", "zoom");
    const zoomed = wheelCamera(cam, turn, at, wall.wheel, page);
    expect(zoomed.zoom).toBeLessThan(1);
    // (About the pointer: the world point under it stays under it.)
    expect((at.x - zoomed.x) / zoomed.zoom).toBeCloseTo(at.x, 6);
    expect(wheelCamera(cam, { ...turn, dy: -100 }, at, wall.wheel, page).zoom).toBeGreaterThan(1);
    // (The Wall's own wheel reads the setting at each turn, never a copy kept from its mount.)
    expect(src("/src/components/wall/WallView.svelte")).toMatch(/moveTo\(wheelCamera\(cam, \{[^}]*\}, inStage\(e\), wall\.wheel, size\(\)\)\)/);
    expect(src("/src/lib/wall.svelte.ts")).toMatch(/get wheel\(\): "pan" \| "zoom" \{\n\s*return wallWheel\(this\.settings\);/);
  });

  it("Settings shows them after the Calendar, each written only by a pick, with the shortcut", () => {
    // (Settings › Calendar and Wall: its two parts, the Calendar's first.)
    const set = src("/src/components/settings/CalWallPage.svelte");
    const sec = set.slice(set.indexOf('<Part key="wall"'));
    expect(set.indexOf('<Part key="calendar"')).toBeGreaterThan(-1);
    expect(set.indexOf('<Part key="calendar"')).toBeLessThan(set.indexOf('<Part key="wall"'));
    expect(sec).toContain('keysText("Ctrl+Shift+W")');
    expect(sec).toMatch(/onclick=\{\(\) => s\.wallOpens !== k && store\.setSetting\("wall_open_on", k\)\}/);
    expect(sec).toMatch(/onclick=\{\(\) => s\.wallWheels !== k && store\.setSetting\("wall_wheel", k\)\}/);
    // (No other write of them anywhere: never at mount.)
    for (const [path, text] of Object.entries(raw)) {
      if (path.endsWith(".test.ts") || path.endsWith("CalWallPage.svelte")) continue;
      expect(text, path).not.toMatch(/setSetting\("wall_(open_on|wheel)"/);
    }
  });
});

describe("Settings search finds The Wall", () => {
  const G: Group[] = [
    { section: "Notes", key: "Notes", text: "Note size Small Normal Large" },
    { section: "Calendar", key: "Calendar", text: "Opens on Last used Agenda Week Month" },
    { section: "The Wall", key: "The Wall", text: "Turn a board over Ctrl+Shift+W" },
    { section: "The Wall", key: "The Wall", text: "Opens on Last side used Always Columns" },
    { section: "The Wall", key: "The Wall", text: "The wheel on the wall Pans Zooms" },
    { section: "Window", key: "Window", text: "Docked Floating" },
  ];
  const sections = (q: string) => [...new Set(G.filter((_, i) => matchSettings(q, G).show[i]).map((g) => g.section))];

  it("by the words people use for it, English and French, accents or not", () => {
    for (const q of ["wall", "canvas", "whiteboard", "moodboard", "references", "threads", "molette", "mur", "toile", "tableau blanc", "planche", "fils", "colonnes", "mouse wheel"]) expect(sections(q), q).toContain("The Wall");
    expect(sections("whiteboard")).toEqual(["The Wall"]);
    expect(sections("toile")).toEqual(["The Wall"]);
    expect(sections("planche d’inspiration")).toEqual(["The Wall"]);
    // (Its French shown: its key finds its other words.)
    expect(matchSettings("canvas", [{ section: "Le mur", key: "The Wall", text: "Retourner un tableau" }]).show).toEqual([true]);
  });

  it("never by a bare « tableau », a board's own word all over Settings", () => {
    expect(SYNONYMS["the wall"]).toBeTruthy();
    expect(SYNONYMS["the wall"]).not.toContain("tableau");
    expect(SYNONYMS["the wall"]).not.toContain("board");
  });
});

describe("Settings' key lists have the Wall's keys", () => {
  const set = () => src("/src/lib/settingsKeys.ts");
  it("its own list in All keys and gestures, Ctrl+Shift+W under Everywhere, the wheel's gesture as set", () => {
    const s = set();
    expect(s).toMatch(/\{ key: "wall", title: "On the wall", rows: WALL_KEYS \}/);
    // (All keys and gestures draws each group's rows, its keys through kx() (each between " · " on
    // its own when they have no words of their own: cap) and its words through t().)
    const page = src("/src/components/settings/KeysPage.svelte");
    expect(page).toMatch(/\{#each g\.rows \?\? \[\] as \[k, what\], i \(i\)\}\s*<span class="keys">\{cap\(k\)\}<\/span><span class="what">\{t\(what\)\}<\/span>/);
    expect(page).toContain(`const cap = (k: string) => (isKey(k) || !k.includes(" · ") ? kx(k) : k.split(" · ").map(kx).join(" · "));`);
    const keys = s.slice(s.indexOf("export const WALL_KEYS"), s.indexOf("];", s.indexOf("export const WALL_KEYS")));
    for (const k of ["V · H", "N · T · Z", "L · P", "Arrows", "Ctrl+arrows", "Tab · Shift+Tab", "Enter", "F2", "Delete · Backspace", "Ctrl+A · Ctrl+D", "Shift+F10 · Menu key", "Page Up / Down · Home / End", "Esc"]) expect(keys, k).toContain(`["${k}",`);
    // (Capitalised as its neighbours: "Calendar (again: close it)", then "A board’s wall (…)".)
    expect(s).toMatch(/\["Ctrl\+Shift\+A", "Calendar \(again: close it\)"\], \["Ctrl\+Shift\+W", "A board’s wall \(again: its columns\)"\]/);
    expect(tIn("fr", "A board’s wall (again: its columns)")).toMatch(/^Le mur d’un tableau/);
    // (Ctrl + wheel's gesture says what it does on a wall, next to the Wall's own rows.)
    expect(s).toContain('["Ctrl + wheel", "note size (on a wall: its zoom)"], ...WALL_GESTURES');
    expect(tIn("fr", "note size (on a wall: its zoom)")).toBe("taille des notes (sur un mur\u00a0: son zoom)");
    expect(s).toMatch(/wheel === "zoom" \? "zooms; dragging with the right button moves the view" : "moves the view; Ctrl \+ wheel zooms"/);
    expect(src("/src/components/settings/HelpPage.svelte")).toContain('"Ten short steps, under a minute: dump, sort, give a time, see it on the calendar or a wall, pick a style."');
  });

  it("every word of them in French, and its key names too", () => {
    const s = set();
    const lists = s.slice(s.indexOf("export const WALL_KEYS"), s.indexOf("];", s.indexOf("export const WALL_GESTURES")));
    const pairs = [...lists.matchAll(/\["([^"]+)", "([^"]+)"\]/g)].map((m) => [m[1], m[2]]);
    expect(pairs.length).toBe(20);
    // (What each does, and each gesture's own words.)
    const words = [...pairs.map(([, w]) => w), ...pairs.slice(16).map(([g]) => g), "zooms; dragging with the right button moves the view", "moves the view; Ctrl + wheel zooms", "The wheel on a wall"];
    for (const w of words) {
      expect(isKey(w), w).toBe(true);
      expect(tIn("fr", w as Key), w).not.toBe(w);
    }
    for (const k of ["Arrows", "Ctrl+arrows", "Tab · Shift+Tab", "Delete · Backspace", "+ / − · Ctrl 0 · Shift+1"] as Key[]) expect(tIn("fr", k), k).not.toBe(k);
    // (As the help and the Wall itself say them: Ctrl+D duplicates, F2 types a thread's word too,
    // Esc lets go of a thing picked for a thread before the tool, as wallKeys' escStep.)
    const what = Object.fromEntries(pairs.slice(0, 16));
    expect(what["Ctrl+A · Ctrl+D"]).toBe("select everything · duplicate the selected words and zones");
    expect(what["F2"]).toContain("a thread’s word");
    expect(what["Esc"]).toBe("a step back each time: a menu, the line, a thing picked for a thread, the tool, the selection, then the columns");
    const esc = src("/src/lib/wallKeys.ts");
    const body = esc.slice(esc.indexOf("export function escStep"), esc.indexOf("\n}\n", esc.indexOf("export function escStep")));
    const order = ['return "line"', 'return "picked"', 'return "tool"', 'return "selection"', ': "columns"'].map((k) => body.indexOf(k));
    expect(order.every((i) => i > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(tIn("fr", what["Esc"] as Key)).toContain("l’élément choisi pour un fil, l’outil");
    expect(tIn("fr", what["F2"] as Key)).toContain("le mot d’un fil");
    // « 100 % » with its narrow space, as the Wall's zoom says it.
    expect(tIn("fr", "zoom in or out · 100% · fit everything in view")).toContain("100 %");
  });
});

describe("the tour's Wall step", () => {
  const tour = () => src("/src/components/Tour.svelte");

  it("comes after the hours and the step, before Style (it lays it all out), its bubble under the switch; ten steps in all", () => {
    expect(STEPS).toHaveLength(10);
    expect(STEPS.indexOf("wall")).toBe(STEPS.indexOf("step") + 1);
    expect(STEPS.indexOf("style")).toBe(STEPS.indexOf("wall") + 1);
    // ("Or drag it onto the hours" follows "Give it a time" and the Calendar, never the Wall.)
    expect(STEPS.indexOf("ruler")).toBe(STEPS.indexOf("calendar") + 1);
    expect(PREFER.wall).toBe("below");
  });

  it("points at the board's own switch (never a copy measured unseen), names Ctrl+Shift+W, and says where it is when there is none", () => {
    const tr = tour();
    expect(tr).toMatch(/if \(step === "wall"\) return one\(document\.querySelector\("\[data-tour=wall\] \.switch"\), 4, 12\);/);
    expect(tr).toMatch(/wall: \(\) => "Ctrl\+Shift\+W"/);
    expect(tr).toMatch(/let wallHere = \$derived\(store\.loaded && wallKeyOf\(store\.view, store\.openPlace\) != null\);/);
    expect(tr).toMatch(/tour\.step === "wall" && !wallHere \? \{ \.\.\.WORDS\.wall, text: WALL_ELSEWHERE \}/);
    // (Only the switch shown is marked: the main board's in the Inbox's head, a board's in its path.)
    expect(src("/src/components/InboxStrip.svelte")).toContain('<span class="to-wall" data-tour="wall"');
    const bar = src("/src/components/places/PlaceBar.svelte");
    // (Nor the same bar over the board's own page: never two of them.)
    expect(bar.match(/data-tour=/g)).toHaveLength(1);
    expect(bar).toMatch(/<span class="side" data-tour=\{onPage \? null : "wall"\}[^>]*><WallSwitch on=\{onWall\} page=\{pageOn\} level=\{fits\.level\}/);
  });

  it("speaks both languages, each with its keys", () => {
    // (With the half-line the Wall's own tour brought: fr-walltour.ts.)
    const here = "Every board has a second side: its wall, where notes, pictures and words go freely. Click this switch or press {keys}. It has its own short tour." as Key;
    const there = "Every board has a second side: its wall, where notes, pictures and words go freely. Open a board, Work or Personal, then click its Columns · Wall switch, or press {keys}. It has its own short tour." as Key;
    expect(tour()).toContain(here);
    expect(tour()).toContain(there);
    i18n.choice = "fr";
    expect(tour()).toContain('wall: { title: "Lay it all out on a wall"');
    expect(t("Lay it all out on a wall")).toBe("Étalez tout sur un mur");
    expect(t(here, { keys: "Ctrl+Maj+W" })).toMatch(/^Chaque tableau a un second côté : son mur.*faites Ctrl\+Maj\+W\. Il a sa propre petite visite\.$/);
    // (The main board's switch shows its Wall side as an icon only: the words name the switch.)
    expect(t(there, { keys: "Ctrl+Maj+W" })).toContain("Ouvrez un tableau, Travail ou Perso, puis cliquez sur son sélecteur Colonnes · Mur");
    expect(t("Ten short steps, under a minute: dump, sort, give a time, see it on the calendar or a wall, pick a style.")).toMatch(/^Dix petits écrans/);
  });
});

describe("the help, as the app says it", () => {
  const md = (name: string, lang: "en" | "fr") => src(`/docs/help/${lang === "fr" ? "fr/" : ""}${name}.md`);

  it("the tour's steps in the tour's order, the Wall's eighth, with its title", () => {
    for (const [lang, title, n] of [["en", "**Lay it all out on a wall**", 10], ["fr", "**Étalez tout sur un mur**", 10]] as const) {
      const page = md("getting-started", lang);
      const at = page.indexOf(lang === "fr" ? "## La visite rapide" : "## The quick tour");
      const tourPart = page.slice(at, page.indexOf("\n## ", at + 4));
      const steps = [...tourPart.matchAll(/^(\d+)\. \*\*([^*]+)\*\*/gm)].map((m) => [Number(m[1]), m[2]] as const);
      expect(steps.map(([i]) => i), lang).toEqual(Array.from({ length: n }, (_, i) => i + 1));
      expect(`**${steps[STEPS.indexOf("wall")][1]}**`, lang).toBe(title);
    }
  });

  it("names the switch's wall side, never a word Wall the main board's switch doesn't show", () => {
    expect(md("whats-new", "en")).toContain("Click the wall side of **Columns · Wall**");
    expect(md("whats-new", "fr")).toContain("Cliquez sur le côté mur de **Colonnes · Mur**");
    expect(md("whats-new", "en")).not.toContain("Click **Wall**");
    expect(md("whats-new", "fr")).not.toContain("Cliquez sur **Mur**");
  });

  it("says the wheel follows Settings where it says what the wheel does", () => {
    const wheel = (text: string, row: RegExp) => text.split("\n").find((l) => row.test(l)) ?? "";
    expect(wheel(md("the-wall", "en"), /^- \*\*The wheel\*\*/)).toContain("**Settings › Calendar and Wall › The wheel on the wall** set to **Zooms**");
    expect(wheel(md("the-wall", "fr"), /^- \*\*La molette\*\*/)).toContain("**Paramètres › Calendrier et mur › La molette sur le mur** est sur **Zoome**");
    expect(wheel(md("keyboard-shortcuts", "en"), /^\| Wheel, or two fingers/)).toContain("set to **Zooms**");
    expect(wheel(md("keyboard-shortcuts", "fr"), /^\| Molette, ou deux doigts/)).toContain("est sur **Zoome**");
  });

  it("privacy: a picture dragged from a browser is taken only as the file the browser hands over", () => {
    expect(md("privacy", "en")).toContain("Dobo takes it only when the browser hands over the file itself, and otherwise asks you to copy it there and paste it.");
    expect(md("privacy", "fr")).toContain("Dobo ne la prend que si le navigateur lui donne le fichier lui-même, et sinon vous propose de la copier");
  });

  it("in French, a board's other side is its « côté », as Settings' « Dernier côté utilisé » and the tour say", () => {
    expect(tIn("fr", "Last side used")).toBe("Dernier côté utilisé");
    for (const name of ["the-wall", "getting-started", "README", "the-board", "style-and-themes", "whats-new"]) {
      const text = md(name, "fr");
      // (« face » for a side of a board: « sa face », « deux faces », « l’autre face », « une deuxième face »…; « se font face » is not one.)
      expect(text, name).not.toMatch(/\b(sa|la|une|deuxième|seconde|autre|deux) faces?\b/);
    }
    expect(md("the-wall", "fr")).toContain("Chaque tableau a un second côté");
  });
});

describe("What's new 1.5.0", () => {
  it("its section in both languages, its first highlight the Wall, with its guide", () => {
    for (const [lang, path] of [["en", "/docs/help/whats-new.md"], ["fr", "/docs/help/fr/whats-new.md"]] as const) {
      const md = src(path);
      const one = entriesOf(md).find((e) => e.version === "1.5.0")!;
      expect(one, lang).toBeTruthy();
      expect(one.blocks.length, lang).toBeGreaterThanOrEqual(5);
      const first = md.slice(md.indexOf("## 1.5.0"), md.indexOf("## 1.4.0"));
      expect(first, lang).toContain("](the-wall.md)");
    }
  });
  it("1.5.1 sits right above it in both languages: the Wall's tour with its part of the guide, then the same short list", () => {
    const part = (lang: "en" | "fr") => {
      const md = src(lang === "en" ? "/docs/help/whats-new.md" : "/docs/help/fr/whats-new.md");
      return md.slice(md.indexOf("## 1.5.1\n"), md.indexOf("## 1.5.0\n"));
    };
    expect(part("en")).toContain("](the-wall.md#tour-of-the-wall)");
    expect(part("fr")).toContain("](the-wall.md#visite-du-mur)");
    expect(part("en").match(/^- /gm)).toHaveLength(3);
    expect(part("fr").match(/^- /gm)).toHaveLength(3);
  });
});

describe("the Wall's Undo words, all of them", () => {
  /** Every label a step of the Wall is recorded with (wall.svelte.ts: `record`, `stepped` gives it, `change`,
   * `goneStep` and the labels picked before them), read from the source, so a new one can't be
   * left without its words. A label can reach a step only in a way this reads: words written
   * out (or picked between by a condition), or `label`, picked that way in a `const label: Key`
   * or passed through one of those three; any other way (a label kept in another variable, a
   * helper's) is reported by `unread`, so this test fails rather than miss it. */
  function labelsOf(s: string): { found: string[]; unread: string[] } {
    const found = new Set<string>();
    const unread: string[] = [];
    /** The first argument of the call whose "(" is at `i`, to its comma at depth 0. */
    const firstArg = (i: number) => {
      let depth = 0;
      for (let j = i + 1; j < s.length; j++) {
        const c = s[j];
        if (c === '"' || c === "'" || c === "`") {
          const end = s.indexOf(c, j + 1);
          j = end;
        } else if (c === "(" || c === "[" || c === "{") depth++;
        else if (c === ")" || c === "]" || c === "}") {
          if (depth === 0) return s.slice(i + 1, j);
          depth--;
        } else if (c === "," && depth === 0) return s.slice(i + 1, j);
      }
      return s.slice(i + 1);
    };
    /** Words written out, or picked between: every way out of a condition ends in words. */
    const written = (arg: string): string[] | null => {
      // (`a ? "x" : b ? "y" : "z"`: each part before a "?" is a condition, never a label; every
      // other part is a way out, and must be words.)
      const parts = arg.split(/([?:])/);
      const outs = parts.filter((p, k) => k % 2 === 0 && parts[k + 1] !== "?");
      const words = outs.map((p) => p.trim().match(/^"([^"]*)"$/)?.[1] ?? null);
      return words.every((w) => w != null) ? (words as string[]) : null;
    };
    const take = (arg: string, at: number) => {
      const w = written(arg.trim());
      if (w) return w.forEach((l) => found.add(l));
      if (arg.trim() !== "label") return unread.push(arg.trim().slice(0, 60));
      // (`label`: the nearest one before the call is the one it is.)
      const before = s.slice(0, at);
      const own = Math.max(before.lastIndexOf("const label: Key = "), before.lastIndexOf("(label: Key"));
      if (own < 0) return unread.push("label (never set)");
      if (before.startsWith("(label: Key", own)) {
        const head = before.slice(before.lastIndexOf("\n", own) + 1, own);
        if (!/^\s*(private |async )*(record|change|goneStep)$/.test(head)) unread.push(`label (${head.trim()})`);
        return;
      }
      const init = before.slice(own + "const label: Key = ".length, before.indexOf(";", own));
      const v = written(init);
      if (v) v.forEach((l) => found.add(l));
      else unread.push(`label = ${init.slice(0, 60)}`);
    };
    // (`record`: the one `stepped` gives a change, at its place in the list of Undo.)
    for (const m of s.matchAll(/(?:this\.(?:record|change|goneStep)|(?<![\w.])record)\((?!step: Step)/g)) take(firstArg(m.index + m[0].length - 1), m.index);
    // (A step recorded around the three: the history is written only by `stepped`'s `record`.)
    const own = s.indexOf("private async stepped<T>(");
    for (const m of s.matchAll(/history\.record\(/g)) if (own < 0 || m.index < own || m.index > own + 400) unread.push("history.record outside record");
    return { found: [...found], unread };
  }
  const wallLabels = () => labelsOf(src("/src/lib/wall.svelte.ts")).found;

  it("reads every label the wall store can record, and would see one passed any other way", () => {
    expect(labelsOf(src("/src/lib/wall.svelte.ts")).unread).toEqual([]);
    // (Ways it must not miss: they come out as unread, never as a pass.)
    const code = (body: string) => `class W {\n  private record(label: Key, a: X, b: X) {}\n  m() {\n${body}\n  }\n}`;
    expect(labelsOf(code('    const what: Key = "Fresh label";\n    this.record(what, a, b);')).unread.length).toBeGreaterThan(0);
    expect(labelsOf(code('    this.record(pick(x, y), a, b);')).unread.length).toBeGreaterThan(0);
    expect(labelsOf(code('    this.record(n > 1 ? names(a, b) : "One", a, b);')).unread.length).toBeGreaterThan(0);
    expect(labelsOf(`class W {\n  private wrap(label: Key) {\n    this.record(label, a, b);\n  }\n}`).unread.length).toBeGreaterThan(0);
    // (And the ways it reads: written out, picked between, through `const label: Key`.)
    expect(labelsOf(code('    this.record(n > 1 ? "Pictures added" : "Picture added", a, b);')).found).toEqual(["Pictures added", "Picture added"]);
    expect(labelsOf(code('    const label: Key = k === "note" ? "Put on the wall" : "Zone added";\n    this.record(\n      label,\n      a, b);')).found).toEqual(["Put on the wall", "Zone added"]);
  });

  it("finds every label, the ones known today among them", () => {
    const labels = wallLabels();
    for (const l of ["Moved on the wall", "Resized", "Brought to the front", "Sent to the back", "Put on the wall", "Taken off the wall", "Words added", "Words changed", "Zone added", "Zone changed", "Picture added", "Pictures added", "Put in the note", "Taken out of the note", "Thread drawn", "Thread changed", "Thread removed", "Removed from the wall", "Put back on the wall", "Duplicated"]) expect(labels, l).toContain(l);
    // (No other file of the Wall records a step of its own: they all go through the wall store.)
    for (const [path, text] of Object.entries(raw)) {
      if (!/\/(wall[^/]*|Wall[^/]*)\.(ts|svelte)$/.test(path) || path.endsWith(".test.ts") || path.endsWith("wall.svelte.ts")) continue;
      expect(text, path).not.toMatch(/history\.record\(/);
    }
  });

  it("each has its French, and its own words back both ways, in both languages", () => {
    for (const label of wallLabels()) {
      expect(isKey(label), label).toBe(true);
      expect(tIn("fr", label as Key), label).not.toBe(label);
      for (const way of [0, 1] as const) {
        i18n.choice = "en";
        const en = backWords(label as Key, way);
        i18n.choice = "fr";
        const fr = backWords(label as Key, way);
        expect(en, `${label} (en, ${way})`).not.toMatch(/^(Undone|Redone)/);
        expect(fr, `${label} (fr, ${way})`).not.toMatch(/^(Annulé|Rétabli)/);
        // (Its own French words, never the English ones shown as they are.)
        expect(fr, `${label} (fr, ${way})`).not.toBe(en);
      }
      i18n.choice = "en";
    }
  });
});
