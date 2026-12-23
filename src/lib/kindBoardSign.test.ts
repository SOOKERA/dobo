// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A link to a kind's own board ("Books") shows that kind's symbol where a board's square is, wherever it is
// drawn without a component: in the writing (writing/dom.ts), in a detail's cell (cellHtml.ts) and after a
// line (ThingLink.svelte), as the sidebar and the pickers draw it (ThingSign.svelte). A plain board keeps
// its square.
import { afterEach, describe, expect, it } from "vitest";
import { signHtml } from "./cellHtml";
import { render } from "./writing/render";
import { configureWriting, type ThingLook } from "./writing/setup";
import { WEBSITE } from "./writing/testPages";
import type { PageDoc } from "./writing/types";

const readFile = async (path: string): Promise<string> => (await import(/* @vite-ignore */ "node:fs" as string)).readFileSync(path.slice(1), "utf8");
const doc: PageDoc = { format: 1, type: "doc", content: [{ type: "paragraph", attrs: { id: "a" }, content: [{ type: "thing", attrs: { to: WEBSITE, name: "Books" } }] }] };
const drawn = (look: ThingLook) => {
  configureWriting({ thing: (to) => (to === WEBSITE ? look : null) });
  return render(doc);
};
afterEach(() => configureWriting({ thing: () => null }));

describe("a kind's board, in line", () => {
  it("the writing: the symbol, in the square's place", () => {
    expect(drawn({ name: "Books", sign: "board", symbol: "book" })).toContain('<span class="sign kind-board" data-sign="book"');
    expect(drawn({ name: "Website", sign: "board" })).toContain('<span class="sign" data-sign="board"');
  });

  it("a cell: the same", () => {
    expect(signHtml({ name: "Books", sign: "board", symbol: "book" })).toContain('class="dc-sign kind-board" data-sign="book"');
    expect(signHtml({ name: "Website", sign: "board" })).toContain('class="dc-sign board" data-sign="board"');
  });

  it("each draws the symbol's shape as the square is drawn, with no white symbol in a dot", async () => {
    const page = await readFile("/src/lib/writing/page.css");
    expect(page).toMatch(/\.writing \.thing \.sign\.kind-board \{[^}]*mask: var\(--symbol/);
    expect(page).toMatch(/\.writing \.thing \.sign\.kind-board::after \{[^}]*content: none/);
    expect(await readFile("/src/components/kinds/cells.css")).toMatch(/\.dc-sign\.kind-board \{[^}]*mask: var\(--symbol/);
    const link = await readFile("/src/components/page/ThingLink.svelte");
    expect(link).toMatch(/\.sign\.kind-board \{[^}]*mask: var\(--symbol/);
    expect(link).toMatch(/now\?\.symbol/);
  });
});
