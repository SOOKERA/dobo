// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The places of one page over the desk, case by case (audit 2; deskRandom.test.ts does them at random):
// a place out of sight or only to read writes nothing and hands its words over first, a spell of writing
// and what is done in the middle of it are each their own step, and no Undo leaves words nowhere.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { desk, type DeskDoor } from "./desk.svelte";
import { Pane, parse, withWord, wordsOf } from "./testDesk";
import type { PageInfo, SaveAnswer } from "./types";

type Step = { note: number; before: string | null; after: string; aside?: { id: number; text: string } };
const steps = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("./store.svelte", () => ({ store: { writingStep: (s: unknown) => void steps.list.push(s), takePlace: () => ({}), givePlaceUp: () => {}, writingPlaced: (run: (step: (s: unknown) => void) => unknown) => run((s) => void steps.list.push(s)) } }));
vi.mock("./typedAhead.svelte", () => ({ ahead: { isFor: () => false, quiet: () => Promise.resolve() } }));
vi.mock("./writing", async (o) => ({ ...(await o<typeof import("./writing")>()), loadEditor: async () => ({}) }));
vi.mock("../components/page/writingSetup", () => ({ setUpWriting: () => {} }));
vi.mock("../components/page/pictures", () => ({ knowPictures: async () => {} }));

const of = { note: 7 };
let file = { rev: 1, doc: "" };
let failing = false;
const info = (rev: number): PageInfo => ({ address: "a", note: 7, format: 1, rev, summary: "", holds: 1, kind: null, krev: 0, details: 0, cover: null });
const door = {
  readPage: async () => ({ address: "a", note: 7, format: 1, ...file }),
  savePage: async (_n: number, base: number, doc: string): Promise<SaveAnswer> => {
    await Promise.resolve();
    if (failing) throw new Error("disk full");
    if (base !== file.rev) return { ok: false, why: "stale", saved: { address: "a", note: 7, format: 1, ...file } };
    file = { rev: base + 1, doc };
    desk.saved(of, info(file.rev), doc);
    return { ok: true, info: info(file.rev) };
  },
} as unknown as DeskDoor;

const words = () => wordsOf(file.doc).sort();
const aside = () => desk.unsavedOf(of).flatMap((u) => wordsOf(u.text));
const done = () => steps.list as Step[];
const sides = () => done().map((s) => [wordsOf(s.before).sort(), wordsOf(s.after).sort()]);
let panes: Pane[] = [];
async function place(where: "full" | "beside" | "wall"): Promise<Pane> {
  const p = new Pane(of, where);
  panes.push(p);
  p.open();
  await vi.waitFor(() => expect(p.drawn()).toBe(true));
  return p;
}
const type = (p: Pane, word: string) => expect(p.host!.change((t) => withWord(t, word, 9))).toBe(true);
/** A change from outside its editor, with its own step, as the Wall's tick makes one. */
async function outside(word: string) {
  let [before, after] = ["", ""];
  const a = await desk.edit(of, (d) => ((before = JSON.stringify(d)), parse((after = withWord(before, word, 9)))));
  expect(a?.ok).toBe(true);
  steps.list.push({ note: 7, before, after });
}
const undo = async (s: Step) => {
  expect((await desk.put(of, s.before ?? "", s.after)).ok).toBe(true);
  if (s.aside) desk.keepAgain(of, s.aside);
};

beforeEach(() => {
  desk.door = door;
  file = { rev: 1, doc: withWord("", "w1", 0) };
  failing = false;
  steps.list.length = 0;
  panes = [];
});
afterEach(async () => {
  failing = false;
  for (const p of panes) await p.close();
  desk.forget();
  desk.door = null;
});

it("D1: a line sent to a page whose editor went out of sight stays in it", async () => {
  const sheet = await place("beside");
  await sheet.host!.click();
  type(sheet, "w2");
  await desk.flush();
  sheet.sleep(true);
  await outside("w3");
  await desk.flush();
  expect(words()).toEqual(["w1", "w2", "w3"]);
  sheet.sleep(false);
  expect(wordsOf(sheet.text).sort()).toEqual(["w1", "w2", "w3"]);
  // (And it is written in again as it is clicked.)
  await sheet.host!.click();
  type(sheet, "w4");
  await desk.flush();
  expect(words()).toEqual(["w1", "w2", "w3", "w4"]);
});

it("D1: what was typed a moment before it went out of sight is saved, and an Undo there holds", async () => {
  const sheet = await place("beside");
  await sheet.host!.click();
  type(sheet, "w2");
  sheet.sleep(true);
  expect(desk.writing).toBe(false);
  await desk.settle();
  expect(sides()).toEqual([[["w1"], ["w1", "w2"]]]);
  await undo(done()[0]);
  await desk.flush();
  expect(words()).toEqual(["w1"]);
  sheet.sleep(false);
  expect(wordsOf(sheet.text)).toEqual(["w1"]);
});

it("a picture that lands in an editor out of sight is in the page as it shows again, or kept aside", async () => {
  const sheet = await place("beside");
  for (const [word, other] of [["w2", ""], ["w3", "w4"]]) {
    await sheet.host!.click();
    sheet.sleep(true);
    sheet.host!.focused = true;
    type(sheet, word);
    await desk.flush();
    expect(words()).not.toContain(word);
    if (other) await outside(other);
    sheet.host!.focused = false;
    sheet.sleep(false);
    await desk.flush();
    expect(other ? aside() : words()).toContain(word);
  }
  expect(words()).toEqual(["w1", "w2", "w4"]);
});

it("D2: put back in the page is a step of its own, and its Undo has the words wait again", async () => {
  const sheet = await place("beside");
  await sheet.host!.click();
  type(sheet, "w2");
  sheet.host!.blur();
  await desk.flush();
  desk.keepAside(of, withWord(withWord("", "w1", 0), "w3", 9));
  await sheet.writing.putBack(desk.unsavedOf(of)[0]);
  expect([words(), aside()]).toEqual([["w1", "w2", "w3"], []]);
  expect(sides()).toEqual([
    [["w1"], ["w1", "w2"]],
    [["w1", "w2"], ["w1", "w2", "w3"]],
  ]);
  await undo(done()[1]);
  expect(words()).toEqual(["w1", "w2"]);
  expect(aside()).toContain("w3");
  await undo(done()[0]);
  expect(words()).toEqual(["w1"]);
  expect(aside()).toContain("w3");
});

it("D2: an Undo of writing keeps aside what neither side of its step has, shown or not", async () => {
  for (const shown of [true, false]) {
    file = { rev: file.rev + 1, doc: withWord("", "w1", 0) };
    const sheet = shown ? await place("beside") : null;
    const after = withWord(withWord("", "w1", 0), "w2", 9);
    file = { rev: file.rev + 1, doc: withWord(after, "w3", 9) };
    desk.wrote([info(file.rev)]);
    await undo({ note: 7, before: withWord("", "w1", 0), after });
    expect(words()).toEqual(["w1"]);
    expect(aside()).toEqual(["w3"]);
    await sheet?.close();
    desk.forget();
  }
});

it("D3: a tick elsewhere in the middle of a spell: three steps, one after the other", async () => {
  const sheet = await place("beside");
  await sheet.host!.click();
  type(sheet, "w2");
  await desk.flush();
  await outside("w3");
  type(sheet, "w4");
  sheet.host!.blur();
  await desk.flush();
  expect(sides()).toEqual([
    [["w1"], ["w1", "w2"]],
    [["w1", "w2"], ["w1", "w2", "w3"]],
    [["w1", "w2", "w3"], ["w1", "w2", "w3", "w4"]],
  ]);
});

it("D3: saved by another way in the middle of a spell: what it wrote isn't the spell's", async () => {
  const sheet = await place("beside");
  await sheet.host!.click();
  type(sheet, "w2");
  await desk.flush();
  await door.savePage(7, file.rev, withWord(file.doc, "w3", 9));
  type(sheet, "w4");
  sheet.host!.blur();
  await desk.flush();
  expect(sides()).toEqual([
    [["w1"], ["w1", "w2"]],
    [["w1", "w2", "w3"], ["w1", "w2", "w3", "w4"]],
  ]);
});

it("D3: refused after a part of it was saved: that part has its step, the rest waits aside", async () => {
  const sheet = await place("beside");
  await sheet.host!.click();
  type(sheet, "w2");
  await desk.flush();
  // (Another way, the desk not told of it yet.)
  file = { rev: file.rev + 1, doc: withWord(file.doc, "w3", 9) };
  type(sheet, "w4");
  sheet.host!.blur();
  await desk.flush();
  expect(words()).toEqual(["w1", "w2", "w3"]);
  expect(aside()).toContain("w4");
  expect(sides()).toEqual([[["w1"], ["w1", "w2"]]]);
});

it("a line sent while what was typed couldn't be saved: the writing's step comes before its own", async () => {
  const sheet = await place("beside");
  await sheet.host!.click();
  failing = true;
  type(sheet, "w2");
  await desk.flush();
  // (Kept by the line's own save, and written on before that one is answered.)
  const save = door.savePage;
  door.savePage = async (n, base, doc) => {
    if (!wordsOf(doc).includes("w3")) return save(n, base, doc);
    failing = false;
    type(sheet, "w4");
    return save(n, base, doc);
  };
  await outside("w3").finally(() => (door.savePage = save));
  sheet.host!.blur();
  await desk.flush();
  expect(sides()).toEqual([
    [["w1"], ["w1", "w2"]],
    [["w1", "w2"], ["w1", "w2", "w3"]],
    [["w1", "w2", "w3"], ["w1", "w2", "w3", "w4"]],
  ]);
});

it("D4: words whose first save failed have their step once they are saved", async () => {
  const sheet = await place("beside");
  await sheet.host!.click();
  failing = true;
  type(sheet, "w2");
  sheet.host!.blur();
  await desk.flush();
  expect(done()).toEqual([]);
  failing = false;
  await desk.flush();
  expect(words()).toEqual(["w1", "w2"]);
  expect(sides()).toEqual([[["w1"], ["w1", "w2"]]]);
});

it("D7: only to read under the caret: what was typed since the last save is in the page", async () => {
  const full = await place("full");
  await full.host!.click();
  type(full, "w2");
  await desk.flush();
  type(full, "w3");
  full.read(true);
  await desk.flush();
  expect(words()).toEqual(["w1", "w2", "w3"]);
  expect(sides()).toEqual([[["w1"], ["w1", "w2", "w3"]]]);
  expect(desk.writing).toBe(false);
});

it("out of sight, then only to read: it shows the page as it is now, not as it was in between", async () => {
  const sheet = await place("beside");
  sheet.sleep(true);
  await outside("w2");
  await outside("w3");
  sheet.read(true);
  expect(wordsOf(sheet.text).sort()).toEqual(["w1", "w2", "w3"]);
  sheet.sleep(false);
  expect(wordsOf(sheet.text).sort()).toEqual(["w1", "w2", "w3"]);
  await outside("w4");
  expect(wordsOf(sheet.text)).toContain("w4");
});

it("a place drawn while words are typed elsewhere, then taken back: it shows what is saved", async () => {
  const sheet = await place("beside");
  await sheet.host!.click();
  const was = sheet.text;
  const wall = new Pane(of, "wall");
  panes.push(wall);
  wall.open();
  await vi.waitFor(() => expect(wall.writing.ready).toBe(true));
  type(sheet, "w2");
  expect(wall.drawn()).toBe(true);
  expect(wordsOf(wall.text)).toContain("w2");
  sheet.host!.change(() => was);
  await desk.flush();
  expect(wordsOf(wall.text)).toEqual(["w1"]);
});

it("written back to what was saved while the save before it is on its way: that is what is kept", async () => {
  const sheet = await place("beside");
  await sheet.host!.click();
  const was = sheet.text;
  type(sheet, "w2");
  const first = desk.flush();
  sheet.host!.change(() => was);
  await Promise.all([first, desk.flush()]);
  expect(words()).toEqual(["w1"]);
});
