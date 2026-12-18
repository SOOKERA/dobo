// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The words & system fixes of the last fix round: the theme's halves top-aligned (M2), Settings'
// path fitted for every page, and words that must be in no tracked file.
import { describe, expect, it } from "vitest";

const node = async () => ({
  fs: await import(/* @vite-ignore */ "node:fs" as string),
  cp: await import(/* @vite-ignore */ "node:child_process" as string),
});

describe("words & system (last fix round)", () => {
  it("Style › Theme: each half's words start at the top, so « Clair » and « Sombre » share a line (M2)", async () => {
    const { fs } = await node();
    const src: string = fs.readFileSync("src/components/style/pages/MainPage.svelte", "utf8");
    const rule = (sel: string) => src.match(new RegExp(`\\n  ${sel.replace(".", "\\.")} \\{([^}]*)\\}`))?.[1] ?? "";
    expect(rule(".half")).toMatch(/align-items: flex-start;/);
    // The swatch centred on the label and the name's first line, as on one line.
    expect(rule(".hsw")).toMatch(/margin-top: 3px;/);
  });

  it("Settings names every page, in contents order, for its path", async () => {
    const { fs } = await node();
    const src: string = fs.readFileSync("src/components/Settings.svelte", "utf8");
    const nav: string = fs.readFileSync("src/lib/settingsNav.ts", "utf8");
    const list = nav.slice(nav.indexOf("export const PAGES"), nav.indexOf("];", nav.indexOf("export const PAGES")));
    expect([...list.matchAll(/key: "([a-z]+)"/g)].map((m) => m[1])).toEqual(["general", "window", "days", "calwall", "keyboard", "notes", "help", "updates"]);
    // (Every page's name: the path takes one shape per width from page to page. Not All keys and
    // gestures': its length cut every page's name in the smallest window, in French.)
    expect(src).toMatch(/let steady = \$derived\(PAGES\.map\(\(p\) => t\(p\.name\)\)\);/);
    expect(src).toMatch(/<ViewHeader \{crumbs\} \{steady\}/);
  });

  it("the private words live outside the tracked files, and none of them is in one (L4)", async () => {
    const { fs, cp } = await node();
    const script: string = fs.readFileSync("scripts/publish-source.ps1", "utf8");
    // No account id or other long hex written into the script itself; it reads them at run time.
    expect(script).not.toMatch(/[0-9a-f]{32}/);
    expect(script).toContain("$env:DOBO_PRIVATE_WORDS");
    expect(script).toContain('".env.private-words"');
    expect(fs.readFileSync(".gitignore", "utf8")).toMatch(/^\.env\.\*$/m);
    // On a PC that has the list (the owner's), no tracked file holds any of its words.
    if (!fs.existsSync(".env.private-words")) return;
    const words = (fs.readFileSync(".env.private-words", "utf8") as string)
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));
    for (const w of words) {
      const r = cp.spawnSync("git", ["grep", "-l", "-F", "-e", w], { encoding: "utf8" });
      expect(r.status, "git grep failed").not.toBe(2);
      expect(r.stdout.trim(), "a tracked file holds a private word").toBe("");
    }
  });
});
