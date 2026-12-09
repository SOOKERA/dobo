// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar fix F3: a Calendar line (AgendaRow) and its menu: its path for every choice of Names at
// once, fitted to its room; its marks kept with its last word; a late deadline's red edge; what
// its box says; a late line carried from the bar's list; the line's menu in the Calendar; the
// field over its words; the formatters kept.
import { afterEach, describe, expect, it } from "vitest";
import { fitPath, lastWord, pathSpans, type PathSpan } from "./rowParts";
import { dateFmt, i18n, list, num, t } from "./i18n.svelte";

afterEach(() => {
  i18n.choice = "en";
});

const SOURCES = import.meta.glob<string>("/src/components/**/*.svelte", { query: "?raw", import: "default", eager: true });
const src = (path: string): string => SOURCES[path];
const ROW = src("/src/components/calendar/AgendaRow.svelte");

/** What a line shows for a choice of Names, as the CSS picks it. */
function shows(spans: PathSpan[], names: "path" | "note"): string {
  const on = spans.filter((s) => (names === "path" ? s.path : s.note));
  return on.map((s, i) => (i && !(names === "path" ? s.pathFirst : s.noteFirst) ? " › " : "") + s.text).join("");
}

describe("a line's path, fitted to its room", () => {
  // (Each part 50 wide, a separator 10, the "…" 8.)
  const w = (n: number) => Array.from({ length: n }, () => 50);

  it("shows every part while it fits, or before its room is measured", () => {
    expect(fitPath(w(4), 0, 10, 8)).toEqual([0, 1, 2, 3]);
    expect(fitPath(w(4), 230, 10, 8)).toEqual([0, 1, 2, 3]);
    expect(fitPath(w(1), 20, 10, 8)).toEqual([0]);
  });

  it("folds its middle from the start, the first and the last kept", () => {
    // 50+10+8+10+50+10+50 = 188
    expect(fitPath(w(4), 190, 10, 8)).toEqual([0, -1, 2, 3]);
    // 50+10+8+10+50 = 128
    expect(fitPath(w(4), 130, 10, 8)).toEqual([0, -1, 3]);
  });

  it("is its last part alone when even folded it can't fit (agenda L6: « Tra… › Logitech »)", () => {
    expect(fitPath(w(2), 100, 10, 8)).toEqual([1]);
    expect(fitPath(w(2), 110, 10, 8)).toEqual([0, 1]);
    expect(fitPath(w(4), 120, 10, 8)).toEqual([3]);
  });
});

describe("a line's path for every choice of Names at once", () => {
  const parts = ["Work", "Clients", "Acme", "Website", "Launch day"];

  it("draws the full path and the note's parts in one row, each saying where it shows", () => {
    const spans = pathSpans(parts, 3, [0, 1, 2, 3, 4], [0, 1]);
    expect(spans.map((s) => s.text)).toEqual(parts);
    expect(shows(spans, "path")).toBe("Work › Clients › Acme › Website › Launch day");
    expect(shows(spans, "note")).toBe("Website › Launch day");
    expect(spans.filter((s) => s.last).map((s) => s.text)).toEqual(["Launch day"]);
  });

  it("keeps a note's part the fold hid, for the note alone", () => {
    const spans = pathSpans(parts, 3, [0, -1, 4], [0, 1]);
    expect(spans.map((s) => s.text)).toEqual(["Work", "…", "Website", "Launch day"]);
    expect(shows(spans, "path")).toBe("Work › … › Launch day");
    expect(shows(spans, "note")).toBe("Website › Launch day");
    expect(spans.find((s) => s.text === "Website")).toMatchObject({ path: false, note: true, noteFirst: true });
    expect(spans.find((s) => s.text === "…")).toMatchObject({ path: true, note: false });
  });

  it("the note alone, too long: its last part (a step's task)", () => {
    const spans = pathSpans(parts, 3, [4], [1]);
    expect(shows(spans, "path")).toBe("Launch day");
    expect(shows(spans, "note")).toBe("Launch day");
  });

  it("a note with no name and no task: nothing for the note alone", () => {
    const spans = pathSpans(["Work", "Clients"], 2, [0, 1], []);
    expect(shows(spans, "note")).toBe("");
    expect(spans.every((s) => !s.note)).toBe(true);
  });

  it("is drawn by the Calendar's `data-names`, never by redrawing the lines", () => {
    // Each line draws every part; the Calendar and the bar's late list say which ones show.
    expect(ROW).toMatch(/:global\(\[data-names="note"\]\) \.part\.ponly/);
    expect(ROW).toMatch(/:global\(\[data-names="none"\]\) \.part/);
    expect(ROW).not.toMatch(/namesFor\(/);
    expect(src("/src/components/calendar/CalendarView.svelte")).toMatch(/<div class="calendar"[^>]*data-names=\{calendarNames\(store\.settings\)\}/);
    expect(src("/src/components/calendar/CalendarBar.svelte")).toMatch(/data-names=\{calendarNames\(store\.settings\)\}/);
  });
});

describe("a late line's path, fitted beside its day (agenda L6)", () => {
  it("counts its day as drawn (the day, the dot and their gaps), with a px to spare", () => {
    // (« Mer. 9 · » measured as one string came out ~1.4 px short: the page cut « Trav… › Ac… ».)
    expect(ROW).toMatch(/const lead = when && !inline && !slip \? width\(when, `600 12px[^`]*`\) \+ width\("·", regular\) \+ 8 : 0;/);
    expect(ROW).toMatch(/const fits = room \? \(slip \? room - 6 : room - lead - 1\) : 0;/);
  });

  it("keeps each separator and its gap whole when the page cuts a part short", () => {
    expect(ROW).toMatch(/\.part::before \{\s*content: "›" \/ "";\s*display: inline-block;\s*margin-right: 4px;/);
  });
});

describe("a line's words and marks", () => {
  it("splits before the last word, to keep it with the marks (week-month M2)", () => {
    expect(lastWord("Water the plants")).toEqual(["Water the ", "plants"]);
    expect(lastWord("Vitamins")).toEqual(["", "Vitamins"]);
    expect(lastWord("Back up  the NAS ")).toEqual(["Back up  the ", "NAS "]);
    expect(lastWord("")).toEqual(["", ""]);
  });

  it("puts the marks inside the last word's unbreakable tail, except on one line", () => {
    expect(ROW).toMatch(/<span class="tail">\{split\[1\]\}\{@render markIcons\(\)\}<\/span>/);
    expect(ROW).toMatch(/split = \$derived\(marks && !inline \?/);
    expect(ROW).toMatch(/\.tail \{\s*display: inline-block;\s*max-width: 100%;/);
  });
});

describe("a line's slip, box and carry", () => {
  it("outlines a late deadline in red: worked out in the script, an inline colour beats any rule (week-month M1)", () => {
    expect(ROW).toMatch(/edge = \$derived\(line\.deadline && line\.late \? "var\(--late-ink\)" : dot\)/);
    expect(ROW).toMatch(/style:--slip=\{edge\}/);
    expect(ROW).not.toMatch(/\.slip\.deadline\.late/);
  });

  it("says late and deadline in its box's description (agenda L4)", () => {
    // (As the box's own description: no hidden element per line, speed M5d.)
    expect(ROW).toMatch(/aria-description=\{about\}/);
    expect(ROW).not.toMatch(/\{about\}<\/span>/);
    expect(ROW).toMatch(/line\.late \? t\("Late"\) : ""/);
    expect(ROW).toMatch(/line\.deadline \? t\("Deadline"\) : ""/);
  });

  it("is light to make and throw away: no effect, no attribute spread, no element per separator (speed M5)", () => {
    expect(ROW).not.toMatch(/\$effect\(/);
    expect(ROW).not.toMatch(/\{\.\.\.rowAttrs\}/);
    expect(ROW).not.toMatch(/class="sep"/);
    expect(ROW).toMatch(/\.part::before \{\s*content: "›" \/ "";/);
  });

  it("a late line in the bar's list is carried, and the list makes way (when M2)", () => {
    const inline = ROW.slice(ROW.indexOf("{#snippet inlineRow()}"), ROW.indexOf("{#snippet slipRow()}"));
    expect(inline).toMatch(/data-drop-of=\{line\.item\.id\}/);
    expect(inline).toMatch(/onpointerdown=\{inlineDown\}/);
    expect(ROW).toMatch(/function inlineDown[\s\S]*?carryLine\(e, line\)/);
    expect(src("/src/components/calendar/CalendarBar.svelte")).toMatch(/itemDrag\.item;\s*if \(it && lateOpen && untrack\(\(\) => popEl\?\.querySelector\(`\[data-drop-of="\$\{it\.id\}"\]`\)\)\) lateOpen = false;/);
  });

  it("a day's card names itself once, by its heading (agenda L4)", () => {
    const card = src("/src/components/calendar/DayCard.svelte");
    expect(card).not.toMatch(/<section[^>]*aria-label/);
    expect(card).toMatch(/<h3 class="head"[^>]*aria-label=/);
  });

  it("its words' field opens with them where they were: back by padding and border (agenda L7), on the board too", () => {
    const edit = src("/src/components/calendar/LineEdit.svelte");
    expect(edit).toMatch(/margin: -2px 0 -2px -7px;/);
    expect(edit).toMatch(/\.mirror \{\s*position: absolute;\s*left: -7px;/);
    // (The board's own fields did the same.)
    expect(src("/src/components/ItemRow.svelte")).toMatch(/margin: -2px 0 -2px -7px;/);
    expect(src("/src/components/ItemRow.svelte")).toMatch(/\.mirror \{\s*position: absolute;\s*left: -7px;/);
    expect(src("/src/components/IdeaRow.svelte")).toMatch(/margin: -2px 0 -2px -7px;/);
  });
});

describe("a repeat ticked and waiting (words M6)", () => {
  const day = new Date(2026, 11, 15, 9);
  const said = () => t("Back on {day}", { day: dateFmt({ weekday: "long", day: "numeric", month: "long" }).format(day) });

  it("says when it comes back, its day in lower case in French", () => {
    expect(said()).toBe("Back on Tuesday 15 December");
    i18n.choice = "fr";
    expect(said()).toBe("Revient le mardi 15 décembre");
    expect(ROW).toMatch(/t\("Back on \{day\}"/);
  });
});

describe("the line's menu in the Calendar (agenda M5)", () => {
  it("leaves out the board's hints for Add a step and Make it an idea", () => {
    const menu = src("/src/components/ItemMenu.svelte");
    expect(menu).toMatch(/\{#if !onShow\}<span class="keys">\{t\("or drop a line on it"\)\}<\/span>\{\/if\}/);
    expect(menu).toMatch(/\{#if !onShow\}<span class="keys">\{keysText\("Backspace"\)\}<\/span>\{\/if\}/);
  });
});

describe("Make it an idea from the Calendar (agenda L9, owner call)", () => {
  it("says what became of the line, with Undo: it leaves the Calendar", () => {
    const menu = src("/src/components/ItemMenu.svelte");
    // (Its words read before the menu closes: closed, it holds no line.)
    expect(menu).toMatch(/const calendar = !!onShow;\s*const text = item\.text[^\n]*\n\s*const made = store\.flipKind\(item\);\s*onClose\(\);\s*if \(calendar\) \{[\s\S]*?made\.then\(\(\) => store\.showToast\(\(\) => t\("\{what\}: “\{text\}”", \{ what: t\("Made an idea"\), text \}\), \{ label: \(\) => t\("Undo"\), run: \(\) => void store\.undo\(\) \}\)\)/);
  });

  it("in words both languages have", () => {
    const words = () => t("{what}: “{text}”", { what: t("Made an idea"), text: "Call Paul" });
    expect(words()).toBe("Made an idea: “Call Paul”");
    i18n.choice = "fr";
    expect(words()).toBe("Devenue une idée : « Call Paul »");
  });
});

describe("lists and numbers (speed M5e)", () => {
  it("keeps one formatter per language, each still in its language", () => {
    expect(list(["a", "b", "c"])).toBe("a, b and c");
    expect(num(1.5, 1)).toBe("1.5");
    i18n.choice = "fr";
    expect(list(["a", "b", "c"])).toBe("a, b et c");
    expect(num(1.5, 1)).toBe("1,5");
    i18n.choice = "en";
    expect(list(["a", "b"])).toBe("a and b");
  });
});
