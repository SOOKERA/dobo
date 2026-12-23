// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A note's card colour (`Note.ground`, owner 2026-12-21): its key, the pastel ground it gives in
// light and dark, Undo, templates, and that every place that draws a note's card follows it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GROUND_DARK, GROUND_LIGHT, customSwatches, groundFor, groundKey, groundLook, groundOf, groundRuleOf, groundSwatch, vividSwatches } from "./palette";
import { floatFeed, type FeedKit } from "../float/feed";
import type { Note, WallItem } from "./types";
import { defaultCustom } from "./palette";
import { fr } from "./i18n/fr";

const src = import.meta.glob<string>(
  ["/src/components/NoteCard.svelte", "/src/components/NoteMenu.svelte", "/src/components/Archive.svelte", "/src/components/Search.svelte", "/src/components/wall/WallNote.svelte", "/src/components/Peek.svelte", "/src/components/Templates.svelte", "/src-tauri/src/db.rs"],
  { query: "?raw", import: "default", eager: true },
);

describe("a card colour's key", () => {
  it("names a swatch of one of the three palettes", () => {
    expect(groundKey("vivid", "Coral")).toBe("vivid:Coral");
    expect(groundSwatch("vivid:Coral", defaultCustom)?.name).toBe("Coral");
    expect(groundSwatch("soft:Butter", defaultCustom)?.light.dot).toBe("#D9A928");
    expect(groundSwatch("custom:2", defaultCustom)?.name).toBe(customSwatches(defaultCustom)[2].name);
  });

  it("is none when empty, missing or unknown (a newer Dobo's), so the card keeps its paper", () => {
    for (const g of [undefined, null, "", "Coral", "vivid:", "vivid:Nope", "ink:Midnight", "custom:42"]) expect(groundSwatch(g, defaultCustom), String(g)).toBeNull();
    expect(groundFor({ ground: "ink:Midnight" }, defaultCustom, false)).toBeNull();
    expect(groundFor({}, defaultCustom, true)).toBeNull();
  });
});

describe("the ground it gives (owner: pastel, it's a background)", () => {
  const coral = vividSwatches.find((s) => s.key === "Coral")!;

  it("is a light wash of its colour over the card's own, lighter still in dark", () => {
    expect(groundOf(coral, false)).toBe(`color-mix(in srgb, ${coral.light.dot} ${GROUND_LIGHT}%, var(--card-plain))`);
    expect(groundOf(coral, true)).toBe(`color-mix(in srgb, ${coral.light.dot} ${GROUND_DARK}%, var(--card-plain))`);
    expect(GROUND_LIGHT).toBeLessThanOrEqual(25);
    expect(GROUND_DARK).toBeLessThanOrEqual(GROUND_LIGHT);
    expect(groundOf(null, false)).toBeNull();
  });

  it("draws its lines a little stronger than its ground, as a plain card's are", () => {
    const pct = (s: string) => Number(/ (\d+)%/.exec(s)![1]);
    expect(pct(groundRuleOf(coral, false))).toBeGreaterThan(GROUND_LIGHT);
    expect(pct(groundRuleOf(coral, true))).toBeGreaterThan(GROUND_DARK);
  });

  it("is the card's colour everywhere a note's card is drawn, and never its menu's", () => {
    expect(src["/src/components/NoteCard.svelte"]).toMatch(/\.card\.tinted \{\s*--card: var\(--tint-ground\);/);
    expect(src["/src/components/Archive.svelte"]).toMatch(/\.card\.tinted \{\s*--card: var\(--tint-ground\);/);
    expect(src["/src/components/wall/WallNote.svelte"]).toMatch(/\.far\.tinted \{\s*--card: var\(--tint-ground\);/);
    expect(src["/src/components/NoteMenu.svelte"]).toMatch(/\.menu \{[^}]*--card: var\(--card-plain\);/);
    expect(src["/src/components/NoteCard.svelte"]).toMatch(/\.card\.tinted :global\(\[role="dialog"\]\) \{\s*--card: var\(--card-plain\);/);
    expect(src["/src/components/Search.svelte"]).toContain("groundFor(n, store.custom, look.dark)");
    expect(src["/src/components/Peek.svelte"]).toContain("groundFor(now, store.custom, dark)");
    expect(src["/src/components/Templates.svelte"]).toContain("--pv-ground");
  });
});

describe("a whole card in its colour (groundLook)", () => {
  const coral = vividSwatches.find((s) => s.key === "Coral")!;
  it("gives its ground, lines, ideas' slip (apart from the ground, light and dark) and its own ink", () => {
    for (const dark of [false, true]) {
      const g = groundLook(coral, dark)!;
      expect(g.ground).toBe(groundOf(coral, dark));
      expect(g.rule).toBe(groundRuleOf(coral, dark));
      expect(g.ideas).not.toBe(g.ground);
      expect(g.ideas).toContain(coral.light.dot);
      expect(g.ink).toBe((dark ? coral.dark : coral.light).ink);
    }
    expect(groundLook(null, false)).toBeNull();
  });
  it("takes Soft's Paper as no colour, as the menu does", () => {
    expect(groundSwatch("soft:Paper", defaultCustom)).toBeNull();
  });
});

describe("a floated Wall zone (feed.ts)", () => {
  const row = (over: Partial<WallItem>): WallItem => ({ id: "Z", board: "7", kind: "zone", note_id: null, x: 0, y: 0, w: 600, h: 500, text: "Refs", rotation: 0, z: 0, style: { colour: "Sage" }, created_at: 1, deleted_at: null, ...over }) as WallItem;
  const note = (id: number, ground: string): Note => ({ id, title: `N${id}`, space: "work", palette: "soft", color: "Sky", sort: 0, archived: false, created_at: 1, wide: false, folded: false, paper: "plain", board_id: 7, ground }) as Note;
  const notes = [note(1, "vivid:Coral"), note(2, "")];
  const kit: FeedKit = {
    row: (id) => rows.find((r) => r.id === id),
    rowsOn: () => rows,
    note: (_b, id) => notes.find((n) => n.id === id),
    lines: () => [],
    tone: () => ({ light: vividSwatches[0].light, dark: vividSwatches[0].dark }),
    ground: (n) => {
      const s = groundSwatch(n.ground, defaultCustom);
      return s ? { light: groundLook(s, false)!, dark: groundLook(s, true)! } : null;
    },
    height: () => 100,
  };
  const rows = [row({}), row({ id: "N1", kind: "note", note_id: 1, x: 20, y: 20, w: 240, h: 100 }), row({ id: "N2", kind: "note", note_id: 2, x: 300, y: 20, w: 240, h: 100 })];
  it("sends a coloured card's ground, ideas and ink, light and dark, and nothing for a plain one", () => {
    const cards = floatFeed("Z", "zone", kit).zone!.cards;
    const red = cards.find((c) => c.id === 1)!;
    const coral = groundLook(groundSwatch("vivid:Coral", defaultCustom), false)!;
    expect(red.ground?.light).toEqual({ ground: coral.ground, ideas: coral.ideas, ink: coral.ink });
    expect(red.ground?.dark.ground).toContain(`${GROUND_DARK}%`);
    expect("ground" in cards.find((c) => c.id === 2)!).toBe(false);
  });
});

describe("the menu's Dot | Card", () => {
  it("has its words in English and French", () => {
    const keys = ["Dot", "Card", "Colour the dot or the card", "The dot by its title", "The whole card", "{name} card", "Edit these on Dot", "No card colour", "Card colour changed", "Old card colour back", "New card colour back"] as const;
    for (const k of keys) expect((fr as unknown as Record<string, unknown>)[k], k).toBeTruthy();
    expect(fr["{name} card"]).toContain("{name}");
  });

  it("opens on the dot, and never edits a Custom colour from Card", () => {
    const m = src["/src/components/NoteMenu.svelte"];
    expect(m).toContain('let target = $state<"dot" | "card">("dot");');
    expect(m).toContain('if (tab !== "custom" || onCard || e.defaultPrevented) return;');
    expect(m).toContain('{#if tab === "custom" && !onCard}');
  });
});

describe("in the store", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  async function start() {
    const { testStore } = await import("./testStore");
    return testStore();
  }

  it("is set, undone and redone as one step, the dot untouched", async () => {
    const { store } = await start();
    const n = store.notes.find((x) => x.title !== "Inbox")!;
    const dot = [n.palette, n.color];
    expect(n.ground ?? "").toBe("");
    await store.setGround(n, "vivid:Coral");
    const now = () => store.notes.find((x) => x.id === n.id)!;
    expect(now().ground).toBe("vivid:Coral");
    expect([now().palette, now().color]).toEqual(dot);
    await store.undo();
    expect(now().ground ?? "").toBe("");
    await store.redo();
    expect(now().ground).toBe("vivid:Coral");
    await store.setGround(now(), "");
    expect(now().ground).toBe("");
  });

  it("does nothing, and adds no Undo step, when it is the colour it has", async () => {
    const { store } = await start();
    const n = store.notes.find((x) => x.title !== "Inbox")!;
    await store.setGround(n, "soft:Sky");
    await store.setGround(store.notes.find((x) => x.id === n.id)!, "soft:Sky");
    // (One Undo takes it back to none, and there is nothing left to undo: the second set added no step.)
    await store.undo();
    expect(store.notes.find((x) => x.id === n.id)!.ground ?? "").toBe("");
    expect((store as unknown as { history: { canUndo: boolean } }).history.canUndo).toBe(false);
  });

  it("leaves a template's card colour out when it isn't one (a damaged settings file)", async () => {
    const { store } = await start();
    expect(groundSwatch(42 as unknown as string, defaultCustom)).toBeNull();
    const made = await store.fromTemplate({ id: 1, name: "Odd", palette: "soft", color: "Sky", paper: "plain", ground: 42 as unknown as string, lines: [] }, "Odd");
    expect(store.notes.find((x) => x.id === made.id)!.ground ?? "").toBe("");
  });

  it("goes into a template made from the note, and into the notes made from it", async () => {
    const { store } = await start();
    const n = store.notes.find((x) => x.title !== "Inbox")!;
    await store.setGround(n, "vivid:Lime");
    await store.saveTemplate(store.notes.find((x) => x.id === n.id)!);
    const t = store.templates.find((x) => x.name === n.title)!;
    expect(t.ground).toBe("vivid:Lime");
    const made = await store.fromTemplate(t, "From it");
    expect(store.notes.find((x) => x.id === made.id)!.ground).toBe("vivid:Lime");
  });
});

describe("kept by Rust (the backups copy the notes file whole)", () => {
  const db = src["/src-tauri/src/db.rs"];
  it("is a column of its own, added to older files, read, saved and put back by Undo", () => {
    expect(db).toContain(`add_column(conn, "notes", "ground", "TEXT NOT NULL DEFAULT ''")`);
    expect(db).toMatch(/const NOTE_COLS: &str = "[^"]*, ground";/);
    expect(db).toContain("ground = ?15");
    expect(db).toContain("ground = excluded.ground");
  });
});

describe("the warm colours in dark (release 1.6.0 audits)", () => {
  const pct = (css: string) => Number(/ (\d+)%/.exec(css)![1]);
  const sw = (k: string) => vividSwatches.find((s) => s.key === k)!;
  it("take a lighter wash, lines and ideas alike; the duller warm ones and the others do not", () => {
    const lemon = groundLook(sw("Lemon"), true)!;
    const coral = groundLook(sw("Coral"), true)!;
    expect(pct(lemon.ground)).toBeLessThan(pct(coral.ground));
    expect(pct(lemon.rule)).toBeLessThan(pct(coral.rule));
    expect(pct(lemon.ideas)).toBeLessThan(pct(coral.ideas));
    expect(pct(groundLook(sw("Kraft"), true)!.ground)).toBe(GROUND_DARK);
    expect(pct(groundLook(sw("Lemon"), false)!.ground)).toBe(GROUND_LIGHT);
  });
});
