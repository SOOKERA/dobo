// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Smoothness round, S13 (the integrator, G3's notes for the shell and the Calendar): a `:hover`,
// `:focus-within` or `:active` rule's parts are looked for in everything whose state changes, and
// the browser keeps one list of them for the whole page, so a bare `span`, `.box` or `.acts` there
// had every span, box or ⋯ of a note restyled as the pointer entered it.
import { describe, expect, it } from "vitest";

const SRC = import.meta.glob<string>(["/src/App.svelte", "/src/components/calendar/FilterMenu.svelte", "/src/components/calendar/AgendaRow.svelte"], {
  query: "?raw",
  import: "default",
  eager: true,
});
/** Each selector of a component's style, as written. */
function selectors(path: string): string[] {
  const css = (SRC[path].split("<style>")[1] ?? "").replace(/\/\*[\s\S]*?\*\//g, "");
  return [...css.matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap((m) => m[1].split(",").map((s) => s.trim().replace(/\s+/g, " ")));
}
const COMMON = /^(span|svg|div|button|li|ul|input|\.box|\.acts|\.where|\.text|\.count|\.pill|\.row)$/;

describe("no state rule of the shell or the Calendar looks into a whole note (S13)", () => {
  it("their `:hover` / `:focus-within` / `:active` parts are their own", () => {
    for (const path of Object.keys(SRC))
      for (const sel of selectors(path)) {
        const m = sel.match(/:(hover|focus-within|active|focus-visible)\S*\s+(?:>\s*)?(.+)$/);
        if (!m) continue;
        const last = m[2].split(/\s+|>/).filter(Boolean).at(-1)!.replace(/:global\((.+)\)/, "$1").replace(/[:[].*$/, "");
        expect(last, `${path} ${sel}`).not.toMatch(COMMON);
      }
  });
  it("the grip's bar, the filter's boxes and a Calendar line's buttons say so by their own names", () => {
    expect(SRC["/src/App.svelte"]).toMatch(/\.dock-grip:hover \.bar,/);
    expect(SRC["/src/components/calendar/FilterMenu.svelte"]).toMatch(/\[role="checkbox"\]:hover \.fbox \{/);
    const row = SRC["/src/components/calendar/AgendaRow.svelte"];
    expect(row).toMatch(/\.inline:hover \{\s*--end-acts: 1;\s*--end-where: 0;/);
    expect(row).toMatch(/opacity: var\(--end-acts, 0\);/);
  });
});
