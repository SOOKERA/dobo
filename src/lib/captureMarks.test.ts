// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { describe, expect, it } from "vitest";
import { parseCapture, shiftKept } from "./capture";

const REF = new Date(2026, 11, 21, 10, 0);
const marked = (line: string, opts: Parameters<typeof parseCapture>[3] = {}) => {
  const p = parseCapture(line, "task", REF, opts);
  return (p.marks ?? []).map(([a, b]) => line.slice(a, b));
};

describe("where the time is in the line", () => {
  it.each([
    ["Call Paul tomorrow at 17h", ["tomorrow at 17h"]],
    ["Call Chenby at 5pm", ["at 5pm"]],
    ["Dentiste à 15 heures", ["à 15 heures"]],
    ["Call Paul at 5pm about the roof", ["at 5pm"]],
    ["tomorrow call Paul at 17h", ["tomorrow"]],
    ["Every Monday water plants at 9am", ["Every Monday", "at 9am"]],
    ["Water plants every Monday at 9am", ["every Monday at 9am"]],
    ["Loyer tous les 15", ["tous les 15"]],
    ["#home Call Paul tomorrow 9am", ["tomorrow 9am"]],
    ["Pay rent tomorrow!", ["tomorrow"]],
    ["Call Paul (tomorrow at 17h)", ["tomorrow at 17h"]],
    ["Movie night", []],
    ["2h of yoga", []],
  ])("%s", (line, want) => {
    expect(marked(line)).toEqual(want);
  });
  it("an @board taken out leaves the marks where they were typed", () => {
    expect(marked("Plan @garden tomorrow 9am", { board: (w) => w === "garden" })).toEqual(["tomorrow 9am"]);
  });
  it("an idea has none", () => {
    expect(parseCapture("Idea tomorrow", "idea", REF).marks).toBeUndefined();
  });
});

/** The range of `words` in `line` (its `n`th time). */
const at = (line: string, words: string, n = 0): [number, number] => {
  let i = -1;
  for (let k = 0; k <= n; k++) i = line.indexOf(words, i + 1);
  return [i, i + words.length];
};

describe("a time kept as words", () => {
  it("is read as nothing, its words left whole", () => {
    const line = "Call Paul tomorrow at 17h";
    const p = parseCapture(line, "task", REF, { keep: [at(line, "tomorrow at 17h")] });
    expect(p.due).toBeNull();
    expect(p.text).toBe(line);
    expect(p.marks).toBeUndefined();
  });
  it("leaves a time typed after it to be read", () => {
    const line = "Movie Friday night, book tickets at 6pm";
    const p = parseCapture(line, "task", REF, { keep: [at(line, "Friday night")] });
    expect(p.text).toBe("Movie Friday night, book tickets");
    expect(p.due?.getHours()).toBe(18);
    expect(p.marks?.map(([a, b]) => line.slice(a, b))).toEqual(["at 6pm"]);
  });
  it("keeps only those words, not the same ones typed again", () => {
    const line = "Call tomorrow, dentist tomorrow 3pm";
    const p = parseCapture(line, "task", REF, { keep: [at(line, "tomorrow")] });
    expect(p.due?.getDate()).toBe(22);
    expect(p.due?.getHours()).toBe(15);
    expect(p.text).toBe("Call tomorrow, dentist");
  });
  it("keeps several, and a #note and a deadline still read", () => {
    const line = "#home 2pm call, then 5pm walk !";
    const p = parseCapture(line, "task", REF, { keep: [at(line, "2pm"), at(line, "5pm")] });
    expect(p.tag).toBe("home");
    expect(p.text).toBe("2pm call, then 5pm walk");
    expect(p.due).toBeNull();
  });
  it("gives back a line's own private-use letters as they were", () => {
    const line = "Pay \ue000 rent tomorrow";
    const p = parseCapture(line, "task", REF, { keep: [at(line, "tomorrow")] });
    expect(p.text).toBe(line);
  });
});

describe("marks round a #note or an @board", () => {
  it("never cover them, and keeping the marks keeps the #note", () => {
    const line = "Plan tomorrow #home 9am";
    const p = parseCapture(line, "task", REF);
    expect(p.marks?.map(([a, b]) => line.slice(a, b))).toEqual(["tomorrow", "9am"]);
    const q = parseCapture(line, "task", REF, { keep: p.marks });
    expect(q.tag).toBe("home");
    expect(q.due).toBeNull();
    expect(q.text).toBe("Plan tomorrow 9am");
  });
});

describe("kept words follow the line", () => {
  const k: [number, number][] = [[5, 13]];
  it("move with what is typed before them, stay with what is typed after", () => {
    expect(shiftKept("Call tomorrow", "Please call tomorrow", [[5, 13]])).toEqual([[12, 20]]);
    expect(shiftKept("Call tomorrow", "Call tomorrow at 5pm", k)).toEqual(k);
  });
  it("are let go once changed, joined to a word, deleted or the line emptied", () => {
    expect(shiftKept("Call tomorrow", "Call tomorow", k)).toEqual([]);
    expect(shiftKept("Call tomorrow", "Call tomorrows", k)).toEqual([]);
    expect(shiftKept("Call tomorrow", "Call ", k)).toEqual([]);
    expect(shiftKept("Call tomorrow", "", k)).toEqual([]);
  });
});
