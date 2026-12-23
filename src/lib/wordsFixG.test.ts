// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The words fixed in the whole-app audit's fix round (fixer G): one wording per shortcut, the
// tour naming everything in the "?" menu, "click" (never "tap"), « Pense‑bêtes » kept whole,
// and the help's quotes and French spaces.
import { describe, expect, it } from "vitest";
import { tIn, type Key } from "./i18n.svelte";
import { fr } from "./i18n/fr";

const help = import.meta.glob<string>(["/docs/help/*.md", "/docs/help/fr/*.md"], { query: "?raw", import: "default", eager: true });
const keys = Object.keys(fr) as Key[];

describe("words (app audit, fixer G)", () => {
  it("the tour's last step names What's new and Report a problem, both ways (L10)", () => {
    const k = "The tour again, keyboard shortcuts, the Archive, what’s new, reporting a problem, Help & settings: one click away." as Key;
    expect(tIn("en", k)).toMatch(/what’s new.*reporting a problem/);
    expect(tIn("fr", k)).toMatch(/nouveautés.*signaler/);
  });

  it("open or hide Dobo: one verb pair wherever the shortcut is named (L11)", () => {
    const named = keys.filter((k) => /\bor hide\b/i.test(k));
    expect(named.length).toBeGreaterThanOrEqual(3);
    for (const k of named) {
      // (Named inside a sentence too: the start's toast for a shortcut moved, W5 extra audit L3.)
      expect(k, k).toMatch(/\bopen or hide\b/i);
      expect(tIn("fr", k), k).toMatch(/\bouvrir ou masquer\b/i);
    }
  });

  it("the two shortcuts' « from anywhere » has one French wording, the tour's included (last round, words L3)", () => {
    const anywhere = keys.filter((k) => /(or hide|dump into).*from anywhere/i.test(k));
    expect(anywhere.length).toBeGreaterThanOrEqual(5);
    for (const k of anywhere) {
      expect(tIn("fr", k, { app: "Dobo", keys: "Ctrl+Alt+D" }), k).toContain("depuis n’importe où");
      expect(tIn("fr", k, { app: "Dobo", keys: "Ctrl+Alt+D" }), k).not.toMatch(/de partout/);
    }
  });

  it("English says click, never tap (L1)", () => {
    for (const k of keys) expect(k, k).not.toMatch(/\btap\b/i);
  });

  it("« Pense‑bêtes » never breaks at its hyphen (L6)", () => {
    for (const k of keys) {
      const v = JSON.stringify(fr[k as keyof typeof fr]);
      expect(v, k).not.toMatch(/[Pp]ense-bête/);
    }
    expect(tIn("fr", "Bring in your {n} Windows Sticky Notes?" as Key, { n: 3 })).toContain("Pense‑bêtes");
  });

  it("What's new uses typographic quotes (L9), the help no nested quotes of one kind (L13)", () => {
    expect(help["/docs/help/whats-new.md"]).not.toContain('"');
    expect(help["/docs/help/times-and-reminders.md"]).toContain(`asks "Is 'Send the report' really done?"`);
    expect(help["/docs/help/fr/times-and-reminders.md"]).not.toMatch(/« «/);
  });

  it("the French help puts its space before ! ? ; (L15) and names « À trier » in guillemets (L12)", () => {
    for (const [p, md] of Object.entries(help)) {
      if (!p.includes("/fr/")) continue;
      for (const line of md.split("\n")) {
        const prose = line.replace(/`[^`]*`/g, "").replace(/\]\([^)]*\)/g, "");
        expect(prose, p).not.toMatch(/[^\s  *][!?;](?!\*)/);
        // (A plain space never stands before ? ; : » or after «: those are U+00A0 / U+202F.)
        expect(prose, p).not.toMatch(/ [?;:»]|« /);
      }
    }
    expect(help["/docs/help/fr/getting-started.md"]).toContain("Il patiente dans « À trier »");
  });
});
