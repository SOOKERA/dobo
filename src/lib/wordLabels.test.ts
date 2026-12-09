// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The rows' shared words (lib/wordLabels.ts, components/WordLabels.svelte) and tooltips by key
// (lib/tip.ts `data-tip-key`). Smooth round, G0 (S6 a).
import { afterEach, describe, expect, it } from "vitest";
import { render } from "svelte/server";
import { i18n, tIn } from "./i18n.svelte";
import { tipOf } from "./tip";
import { WORDS, wordId } from "./wordLabels";
import WordLabels from "../components/WordLabels.svelte";

afterEach(() => {
  i18n.choice = "system";
});

describe("word labels", () => {
  it("one id per word, unique, safe in an id list", () => {
    const ids = WORDS.map(wordId);
    expect(new Set(ids).size).toBe(WORDS.length);
    for (const id of ids) expect(id).toMatch(/^w-[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(wordId("Done")).toBe("w-done");
    expect(wordId("Time, repeat, reminder, steps…")).toBe("w-time-repeat-reminder-steps");
  });

  it("every word has its French", () => {
    for (const w of WORDS) expect(tIn("fr", w)).not.toBe("");
    expect(tIn("fr", "Done")).not.toBe("Done");
  });

  it("the component says each word once, hidden, in the language of the moment", () => {
    const en = render(WordLabels).body;
    expect(en).toContain("hidden");
    for (const w of WORDS) expect(en).toContain(`id="${wordId(w)}"`);
    expect(en).toContain(">Fold to its title<");
    i18n.choice = "fr";
    const fr = render(WordLabels).body;
    expect(fr).toContain(`>${tIn("fr", "Fold to its title")}<`);
  });
});

describe("tooltips by key (data-tip-key)", () => {
  const ctl = (attrs: Record<string, string>, text = "") =>
    ({ textContent: text, getAttribute: (k: string) => attrs[k] ?? null, hasAttribute: (k: string) => k in attrs }) as unknown as Element;

  it("translated as it shows, so a language switch rewrites nothing on the rows", () => {
    const box = ctl({ "data-tip-key": "Done", "data-tip-keys": "Space", "aria-labelledby": "w-done" });
    expect(tipOf(box)).toEqual({ label: "Done", keys: [["Space"]] });
    i18n.choice = "fr";
    expect(tipOf(box)?.label).toBe(tIn("fr", "Done"));
  });

  it("data-tip still wins; a key that isn't one shows as written", () => {
    expect(tipOf(ctl({ "data-tip": "Pinned", "data-tip-key": "Done" }))?.label).toBe("Pinned");
    expect(tipOf(ctl({ "data-tip-key": "Not a key of ours" }))?.label).toBe("Not a key of ours");
  });
});
