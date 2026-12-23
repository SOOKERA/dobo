// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Settings' pages and where you are in them (lib/settingsNav.ts): today's section names still go
// where they did, the two layouts and the width between them, a place kept across a switch, Back
// and Forward in each layout, the path.
import { describe, expect, it } from "vitest";
import { back, forward, pagesAt, type Pages } from "./nav";
import { chipY, crumbsOf, layoutFor, moveOf, nameOf, navTo, pageOf, PAGES, premakeOrder, resolveAt, SWITCH_AT, SWITCH_BACK, toLayout, type Place } from "./settingsNav";
import { isKey } from "./i18n.svelte";

const at = (here: Place, trail: Place[] = []): Pages<Place> => pagesAt(here, trail);

describe("Settings' pages", () => {
  it("eight, in contents order, each named in both languages", () => {
    expect(PAGES.map((p) => p.key)).toEqual(["general", "window", "days", "calwall", "keyboard", "notes", "help", "updates"]);
    expect(PAGES.map((p) => p.icon)).toEqual(["settings", "window", "bell", "calendar", "keyboard", "archive", "help", "refresh"]);
    for (const p of [...PAGES.map((x) => x.key), "keys", "contents"] as Place[]) expect(isKey(nameOf(p)), p).toBe(true);
  });
});

describe("`at`: today's section names go where they did", () => {
  it("all sixteen", () => {
    const where = {
      Appearance: { place: "general", part: "appearance" },
      Notes: { place: "general", part: "size" },
      Start: { place: "general", part: "start" },
      Window: { place: "window", part: "mode" },
      Screen: { place: "window", part: "screen" },
      "My day": { place: "days", part: "day" },
      "Work hours": { place: "days", part: "work" },
      Reminders: { place: "days", part: "reminders" },
      Calendar: { place: "calwall", part: "calendar" },
      "The Wall": { place: "calwall", part: "wall" },
      Keyboard: { place: "keys", from: "keyboard" },
      Backups: { place: "notes", part: "backups" },
      Archive: { place: "notes", part: "archive" },
      Help: { place: "help" },
      Updates: { place: "updates", part: "updates" },
      About: { place: "updates", part: "about" },
    };
    expect(Object.keys(where).length).toBe(16);
    expect(Object.fromEntries(Object.keys(where).map((k) => [k, resolveAt(k)]))).toEqual(where);
  });
  it("new places as given; anything else, the contents", () => {
    expect(resolveAt("keyboard")).toEqual({ place: "keyboard" });
    // A place the help names, not an old section: Your notes › Pictures and files.
    expect(resolveAt("Pictures and files")).toEqual({ place: "notes", part: "files" });
    expect(resolveAt("notes:archive")).toEqual({ place: "notes", part: "archive" });
    expect(resolveAt("keys")).toEqual({ place: "keys", from: "keyboard" });
    expect(resolveAt("contents")).toEqual({ place: "contents" });
    expect(resolveAt("Nowhere")).toEqual({ place: "contents" });
  });
});

describe("the layout by the sheet's width", () => {
  it("B from 860 px, back to A only below 850", () => {
    expect([SWITCH_AT, SWITCH_BACK]).toEqual([860, 850]);
    expect(layoutFor(859, null)).toBe("A");
    expect(layoutFor(860, null)).toBe("B");
    expect(layoutFor(859, "A")).toBe("A");
    expect(layoutFor(851, "B")).toBe("B");
    expect(layoutFor(850, "B")).toBe("B");
    expect(layoutFor(849, "B")).toBe("A");
    expect(layoutFor(855, "A")).toBe("A");
  });
});

describe("crossing keeps your place", () => {
  it("A's list → B's General; a page → the same page; B's page → A's, with the list above it", () => {
    expect(toLayout(at("contents"), "B")).toEqual(at("general"));
    expect(toLayout(at("window", ["contents"]), "B")).toEqual(at("window"));
    expect(toLayout(at("window"), "A")).toEqual(at("window", ["contents"]));
    // (Already right: unchanged.)
    expect(toLayout(at("contents"), "A")).toEqual(at("contents"));
  });
  it("All keys stays All keys, under the page it came from", () => {
    expect(toLayout(at("keys", ["contents", "keyboard"]), "B")).toEqual(at("keys", ["keyboard"]));
    expect(toLayout(at("keys", ["help"]), "A")).toEqual(at("keys", ["contents", "help"]));
  });
});

describe("Back and Forward", () => {
  it("A: All keys → its page → the list → closed (null)", () => {
    let n = navTo(navTo(at("contents"), "keyboard", "A"), "keys", "A", "keyboard");
    expect(n).toEqual({ trail: ["contents", "keyboard"], here: "keys", ahead: [] });
    n = back(n)!;
    expect(n.here).toBe("keyboard");
    n = back(n)!;
    expect(n.here).toBe("contents");
    expect(back(n)).toBeNull();
    // (Forward comes down again.)
    expect(forward(n)!.here).toBe("keyboard");
    expect(forward(forward(n)!)!.here).toBe("keys");
  });
  it("B: All keys → its page → closed; a page is the top level", () => {
    let n = navTo(at("general"), "help", "B");
    expect(n).toEqual(at("help"));
    n = navTo(n, "keys", "B", "help");
    expect(n).toEqual({ trail: ["help"], here: "keys", ahead: [] });
    n = back(n)!;
    expect(n.here).toBe("help");
    expect(back(n)).toBeNull();
    expect(forward(n)!.here).toBe("keys");
  });
  it("a place above is gone back up to; B's list is its General", () => {
    const n = navTo(at("keys", ["contents", "keyboard"]), "contents", "A");
    expect(n.here).toBe("contents");
    expect(n.ahead).toEqual(["keys", "keyboard"]);
    expect(navTo(at("window"), "contents", "B")).toEqual(at("general"));
    // (Another page from a page: a new path under the list.)
    expect(navTo(at("window", ["contents"]), "days", "A")).toEqual(at("days", ["contents"]));
  });
  it("the page under All keys", () => {
    expect(pageOf(at("keys", ["contents", "help"]))).toBe("help");
    expect(pageOf(at("window", ["contents"]))).toBe("window");
    expect(pageOf(at("contents"))).toBeNull();
  });
});

describe("the path", () => {
  it("A: Settings, then the page; All keys under its page", () => {
    expect(crumbsOf(at("contents"), "A")).toEqual([{ name: "Settings", to: null }]);
    expect(crumbsOf(at("window", ["contents"]), "A")).toEqual([{ name: "Settings", to: "contents" }, { name: "Window", to: null }]);
    expect(crumbsOf(at("keys", ["contents", "keyboard"]), "A")).toEqual([
      { name: "Settings", to: "contents" },
      { name: "Keyboard", to: "keyboard" },
      { name: "All keys and gestures", to: null },
    ]);
  });
  it("B: its Settings opens General; searching, just Settings", () => {
    expect(crumbsOf(at("days"), "B")).toEqual([{ name: "Settings", to: "general" }, { name: "Days and reminders", to: null }]);
    expect(crumbsOf(at("days"), "B", true)).toEqual([{ name: "Settings", to: null }]);
  });
});

describe("Back, all the way (A and B)", () => {
  it("A: every page → the list → closed; Forward retraces it", () => {
    for (const p of PAGES.map((x) => x.key)) {
      const n = navTo(at("contents"), p, "A");
      expect(n.trail, p).toEqual(["contents"]);
      const up = back(n)!;
      expect(up.here, p).toBe("contents");
      expect(back(up), p).toBeNull();
      expect(forward(up)!.here, p).toBe(p);
    }
  });
  it("B: every page closes on Back; All keys first goes back to the page it came from", () => {
    for (const p of PAGES.map((x) => x.key)) {
      expect(back(navTo(at("general"), p, "B")), p).toBeNull();
      const k = navTo(navTo(at("general"), p, "B"), "keys", "B", p);
      expect(back(k)!.here, p).toBe(p);
    }
  });
  it("a switch keeps the chain: A's All keys in B goes back to its page, then closes; B's page in A goes back to the list", () => {
    const b = toLayout(at("keys", ["contents", "help"]), "B");
    expect(back(b)!.here).toBe("help");
    expect(back(back(b)!)).toBeNull();
    const a = toLayout(at("days"), "A");
    expect(back(a)!.here).toBe("contents");
  });
});

describe("the moves between places", () => {
  it("A: a deeper place slides in over the one it came from, Back slides it out", () => {
    expect(moveOf("contents", "window", "A")).toEqual({ kind: "push", back: false });
    expect(moveOf("window", "contents", "A")).toEqual({ kind: "push", back: true });
    expect(moveOf("keyboard", "keys", "A")).toEqual({ kind: "push", back: false });
    expect(moveOf("keys", "keyboard", "A")).toEqual({ kind: "push", back: true });
    expect(moveOf("keys", "contents", "A")).toEqual({ kind: "push", back: true });
    // (A page to another, `at` or the tour while a page is open: it comes in.)
    expect(moveOf("window", "days", "A")).toEqual({ kind: "push", back: false });
    expect(moveOf("days", "days", "A")).toEqual({ kind: "none" });
  });
  it("B: between two pages a drift, down the column 1, up -1; All keys the push, both ways", () => {
    expect(moveOf("general", "notes", "B")).toEqual({ kind: "drift", dir: 1 });
    expect(moveOf("updates", "window", "B")).toEqual({ kind: "drift", dir: -1 });
    expect(moveOf("keyboard", "keys", "B")).toEqual({ kind: "push", back: false });
    expect(moveOf("keys", "help", "B")).toEqual({ kind: "push", back: true });
  });
  it("B's chip: 38 px a row, 19 more from Your notes on (8 + 1 + 8 of hairline, one more 2 px gap)", () => {
    expect(PAGES.map((_, i) => chipY(i))).toEqual([0, 38, 76, 114, 152, 209, 247, 285]);
  });
});

describe("pages made in the background", () => {
  it("A: the list's order, All keys last, never the place open", () => {
    expect(premakeOrder("A", "contents")).toEqual(["general", "window", "days", "calwall", "keyboard", "notes", "help", "updates", "keys"]);
    expect(premakeOrder("A", "days")).toEqual(["general", "window", "calwall", "keyboard", "notes", "help", "updates", "keys"]);
  });
  it("B: nearest first, the one below before the one above, All keys last", () => {
    expect(premakeOrder("B", "days")).toEqual(["calwall", "window", "keyboard", "general", "notes", "help", "updates", "keys"]);
    expect(premakeOrder("B", "general")).toEqual(["window", "days", "calwall", "keyboard", "notes", "help", "updates", "keys"]);
    // (On All keys: its page first, then from there.)
    expect(premakeOrder("B", "keys")).toEqual(["keyboard", "notes", "calwall", "help", "days", "updates", "window", "general"]);
  });
});
