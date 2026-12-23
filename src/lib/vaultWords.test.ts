// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The vault's refusals in words: each code, in both languages, with what its words name.
import { afterEach, describe, expect, it, vi } from "vitest";
import { i18n } from "./i18n.svelte";
import { vaultWords, type RefusalWhy } from "./vaultWords";

afterEach(() => {
  i18n.choice = "en";
  vi.restoreAllMocks();
});
const say = (why: RefusalWhy, ...names: string[]) => vaultWords({ why, names });

describe("a refusal, said", () => {
  it("each code a person can meet has its words, in English and in French, nothing left to fill in", () => {
    const codes: RefusalWhy[] = ["restored", "gone", "inbox", "newer", "name", "folder", "away", "round", "unread", "type", "limit", "stale", "too-big", "full", "not-writable"];
    const en = codes.map((c) => say(c, "Cost"));
    i18n.choice = "fr";
    const fr = codes.map((c) => say(c, "Cost"));
    for (const [i, c] of codes.entries()) {
      expect(en[i], c).toMatch(/\S.*\.$/);
      expect(fr[i], c).toMatch(/\S.*\.$/);
      expect(fr[i], c).not.toBe(en[i]);
      expect(en[i] + fr[i], c).not.toMatch(/[{}]/);
    }
  });
  it("a name: taken, missing, or too long", () => {
    expect(say("name", "Cost")).toBe("There’s already one called “Cost”.");
    expect(say("name", " ")).toBe("It needs a name.");
    expect(say("name")).toBe("It needs a name.");
    expect(say("name", "x".repeat(81))).toBe("A name can have at most 80 characters.");
    i18n.choice = "fr";
    expect(say("name", "Coût")).toBe("Il y en a déjà un du nom de «\u00a0Coût\u00a0».");
  });
  it("going round says the way, the first again last", () => {
    expect(say("round", "Project › Cost", "Client › Cost", "Project › Cost")).toBe("This would go round in circles: Project › Cost → Client › Cost → Project › Cost.");
  });
  it("a value of another type says which was wanted, and names what was given when it can", () => {
    expect(say("type", "number")).toBe("That isn’t a number.");
    expect(say("type", "date", "soon")).toBe("“soon” isn’t a date.");
    expect(say("type", "a newer Dobo’s")).toBe("That can’t go in this detail.");
  });
  it("the two a person never causes say nothing on screen, and are noted", () => {
    const noted = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(say("id", "zz")).toBe("");
    expect(say("not-yet")).toBe("");
    expect(noted).toHaveBeenCalledTimes(2);
  });
});
