// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// No control character (U+0000 to U+001F, but tab, line feed and carriage return) hides in the help
// pages or the app's words: a stray one once stood where French semicolons belonged.
import { describe, expect, it } from "vitest";

const files = {
  ...import.meta.glob<string>("/docs/help/**/*.md", { query: "?raw", import: "default", eager: true }),
  ...import.meta.glob<string>("/src/lib/i18n/*.ts", { query: "?raw", import: "default", eager: true }),
};
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;

describe("no control characters", () => {
  it("finds the files", () => {
    expect(Object.keys(files).some((f) => f.endsWith("/docs/help/fr/calendar.md"))).toBe(true);
    expect(Object.keys(files).some((f) => f.endsWith("/src/lib/i18n/fr-views.ts"))).toBe(true);
  });
  it("in the help pages (EN, FR) and the app's words", () => {
    const found = Object.entries(files).flatMap(([f, text]) =>
      text.split("\n").flatMap((line, i) => (CONTROL.test(line) ? [`${f}:${i + 1} U+${line.codePointAt(line.search(CONTROL))!.toString(16).toUpperCase().padStart(4, "0")}`] : [])),
    );
    expect(found).toEqual([]);
  });
});
