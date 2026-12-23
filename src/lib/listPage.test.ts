// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { describe, expect, it, vi } from "vitest";
import { widePage } from "./listPage";
import type { NodeJSON, PageDoc } from "./writing/types";

// (No kind here: its details are the store's.)
vi.mock("./kinds.svelte", () => ({ fieldsOf: () => [] }));

const of = { board: "ab".repeat(16) };
const col = (n: number) => ({ col: n.toString(16).padStart(32, "0") });
const list = (columns: number | null, more: object = {}): NodeJSON => ({ type: "list", attrs: { id: "l", of, ...(columns == null ? {} : { columns: [{ col: "name" }, ...Array.from({ length: columns - 1 }, (_, i) => col(i))] }), ...more } });
const line = (text: string): NodeJSON => ({ type: "paragraph", content: text ? [{ type: "text", text }] : [] });
const page = (...content: NodeJSON[]): PageDoc => ({ format: 1, type: "doc", content });

describe("a page that is first of all a list", () => {
  it("has a wide sheet when its table asks for one, or it shows cards", () => {
    expect(widePage(page(list(9)))).toBe(true);
    expect(widePage(page(line(""), list(6), line("Words under it.")))).toBe(true);
    expect(widePage(page(list(5)))).toBe(false);
    expect(widePage(page(list(null)))).toBe(false);
    expect(widePage(page(list(3, { view: "cards" })))).toBe(true);
  });
  it("not a page of words with a list in it, nor an empty one", () => {
    expect(widePage(page(line("First, words."), list(9)))).toBe(false);
    expect(widePage(page())).toBe(false);
    expect(widePage({ format: 1, type: "doc" } as unknown as PageDoc)).toBe(false);
  });
});
