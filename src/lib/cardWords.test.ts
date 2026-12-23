// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// No word of a card's page beside its board is ever lost: another card's in its place while typing, given the
// whole place and back, the same page twice for a moment, the disk failing, a note deleted under it. Over the desk,
// with the sheet's and the whole page's own writing (testDesk.ts `Pane`; App.svelte and Sheet.svelte do these moves).
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { desk } from "./desk.svelte";
import { Pane, World, dice, withWord, wordsOf } from "./testDesk";

const steps = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("./store.svelte", () => ({ store: { writingStep: (s: unknown) => void steps.list.push(s), takePlace: () => ({}), givePlaceUp: () => {}, writingPlaced: (run: (step: (s: unknown) => void) => unknown) => run((s) => void steps.list.push(s)) } }));
vi.mock("./typedAhead.svelte", () => ({ ahead: { isFor: () => false, quiet: () => Promise.resolve() } }));
vi.mock("./writing", async (o) => ({ ...(await o<typeof import("./writing")>()), loadEditor: async () => ({}) }));
vi.mock("../components/page/writingSetup", () => ({ setUpWriting: () => {} }));
vi.mock("../components/page/pictures", () => ({ knowPictures: async () => {} }));

let w: World;
let n = 0;
let panes: Pane[] = [];
/** The file's answers, late as they are, until nothing waits. */
async function rest() {
  for (let i = 0; i < 400; i++) {
    await Promise.resolve();
    const act = w.tasks.shift();
    if (act) act();
    else if (i % 20 === 19) await new Promise((r) => setTimeout(r));
  }
}
async function show(note: number, where: "beside" | "full"): Promise<Pane> {
  const p = new Pane({ note }, where);
  panes.push(p);
  p.open();
  await rest();
  expect(p.drawn()).toBe(true);
  return p;
}
async function write(p: Pane): Promise<string> {
  void p.host!.click();
  await rest();
  const word = `w${++n}`;
  expect(p.host!.change((t) => withWord(t, word, 9))).toBe(true);
  return word;
}
const kept = (note: number) => wordsOf(w.pages.get(note)?.doc).sort();
const aside = (note: number) => desk.unsavedOf({ note }).flatMap((u) => wordsOf(u.text));

beforeEach(() => {
  w = new World(dice(7));
  desk.door = w.door;
  panes = [];
  steps.list.length = 0;
});
afterEach(async () => {
  w.failing = false;
  for (const p of panes) void p.close();
  await rest();
  desk.forget();
});

it("another card's page in the sheet while one types: each keeps its own words", async () => {
  const a = await show(1, "beside");
  const one = await write(a);
  // (`turnTo`: the keyboard out and all saved, the next page there while this one fades.)
  a.host!.blur();
  void desk.flush();
  const b = await show(2, "beside");
  const two = await write(b);
  void a.close();
  const three = await (async () => {
    const word = `w${++n}`;
    b.host!.change((t) => withWord(t, word, 9));
    return word;
  })();
  void b.close();
  await rest();
  expect([kept(1), kept(2)]).toEqual([[one], [two, three].sort()]);
});

it("given the whole place in the middle of a word, and beside again: one writer all along", async () => {
  const sheet = await show(1, "beside");
  const words = [await write(sheet)];
  // (Whole: the sheet under it asleep, its words handed over; it goes once the page has landed.)
  sheet.sleep(true);
  const whole = await show(1, "full");
  words.push(await write(whole));
  expect(wordsOf(whole.text).sort()).toEqual([...words].sort());
  void sheet.close();
  words.push(await write(whole));
  // (Beside again: the sheet there under it first, asleep.)
  const again = new Pane({ note: 1 }, "beside");
  panes.push(again);
  again.sleep(true);
  again.open();
  await rest();
  again.drawn();
  words.push(await write(whole));
  again.sleep(false);
  void whole.close();
  words.push(await write(again));
  void again.close();
  await rest();
  expect(kept(1)).toEqual([...words].sort());
  expect(aside(1)).toEqual([]);
});

it("the panel hidden or Dobo closed in the middle of a word: saved as it is, the page still there to go on with", async () => {
  const a = await show(1, "beside");
  const words = [await write(a)];
  // (App.svelte's `hidden`, and what a quit waits for.)
  void desk.flush();
  await rest();
  expect(kept(1)).toEqual(words);
  words.push(await write(a));
  void a.close();
  await rest();
  expect(kept(1)).toEqual([...words].sort());
});

it("its note archived, deleted or its board left while one types: all it holds is saved as it goes, there when it is back", async () => {
  const a = await show(1, "beside");
  const one = await write(a);
  // (`page.leaveThese` and `closeAside`: the words first, then the page.)
  void desk.flush();
  void a.close();
  await rest();
  expect(kept(1)).toEqual([one]);
  const back = await show(1, "beside");
  expect(wordsOf(back.text)).toEqual([one]);
  const two = await write(back);
  void back.close();
  await rest();
  expect(kept(1)).toEqual([one, two].sort());
});

it("the disk failing as the page is put away: the words wait, and are in it once it can be saved", async () => {
  const a = await show(1, "beside");
  w.failing = true;
  const one = await write(a);
  a.host!.blur();
  void a.close();
  await rest();
  expect(kept(1)).toEqual([]);
  w.failing = false;
  void desk.flush();
  await rest();
  expect(kept(1)).toEqual([one]);
});

it("the page's note changed under it (an Undo, another way in): what was typed is in it or under “Not saved”", async () => {
  const a = await show(1, "beside");
  const one = await write(a);
  w.pages.set(1, { rev: 9, doc: withWord("", "w900", 0) });
  void a.close();
  await rest();
  expect([...kept(1), ...aside(1)].sort()).toEqual([one, "w900"].sort());
});
