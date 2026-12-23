// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Settings › Your notes › Pictures and files and the search index's row (B4b): sizes and drives as
// the help says them, which state the row shows, refusals said by the row alone (never the
// store's toast), the rows findable in both languages, and the privacy line as the help quotes it.
import { afterEach, describe, expect, it, vi } from "vitest";
import { i18n, tIn } from "./i18n.svelte";
import { driveOf, filesPlaceRow as fp, movedShare, placeSize, placeState } from "./filesPlaceRow.svelte";
import { matchSettings } from "./settingsFind";
import type { FilesPlace } from "./types";

// (The row's calls go to a backend of the test's own: the real store would start the preview's
// mock, which reads the page's address, and there is no page here.)
const fake = vi.hoisted(() => {
  const heard: Record<string, ((p: unknown) => void)[]> = {};
  return {
    heard,
    emit: (name: string, p: unknown) => heard[name]?.forEach((cb) => cb(p)),
    backend: {
      onEvent: (name: string, cb: (p: unknown) => void) => void (heard[name] ??= []).push(cb),
    } as Record<string, unknown>,
  };
});
vi.mock("./store.svelte", () => ({ store: { backend: fake.backend } }));

const NB = "\u00a0";
const raw = import.meta.glob<string>(["/src/lib/backend.ts", "/src/components/Settings.svelte", "/src/components/settings/HelpPage.svelte", "/src/components/settings/NotesPage.svelte", "/src/components/settings/UpdatesPage.svelte", "/docs/help/privacy.md", "/docs/help/fr/privacy.md"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const src = (p: string) => raw[p].replace(/\r\n/g, "\n");
const at: FilesPlace = { path: "C:\\data", default: true, reachable: true, moving: null, waiting: 0, stuck: null, lost: false };

afterEach(() => (i18n.choice = "system"));

describe("the words of the row", () => {
  it("says sizes as the help does, a no-break space before the unit, in both languages", () => {
    i18n.choice = "en";
    expect(placeSize(3.2 * 1024 ** 3)).toBe(`3.2${NB}GB`);
    expect(placeSize(412 * 1024 ** 3)).toBe(`412${NB}GB`);
    expect(placeSize(1)).toBe(`1${NB}byte`);
    i18n.choice = "fr";
    expect(placeSize(3.2 * 1024 ** 3)).toBe(`3,2${NB}Go`);
    expect(tIn("fr", "Move {size} to {path}?", { size: placeSize(3.2 * 1024 ** 3), path: "D:\\Files" })).toBe(`Déplacer 3,2${NB}Go vers D:\\Files${"\u202f"}?`);
  });
  it("names the drive a folder is on", () => {
    expect(driveOf("d:\\Dobo files")).toBe("D:");
    expect(driveOf("E:\\")).toBe("E:");
    expect(driveOf("\\\\nas\\share\\Dobo")).toBe("\\\\nas\\share");
  });
  it("shows what matters most: a move, one that stopped, a folder not this Dobo's, a folder away", () => {
    expect(placeState(null)).toBe("none");
    expect(placeState(at)).toBe("none");
    const away = { ...at, default: false, reachable: false, path: "D:\\Files" };
    expect(placeState(away)).toBe("away");
    expect(placeState({ ...away, lost: true })).toBe("lost");
    expect(placeState({ ...away, looking: true })).toBe("looking");
    expect(placeState({ ...away, stuck: { to: "D:\\Files", why: "away", switched: false } })).toBe("stuck");
    expect(placeState({ ...away, moving: { done: 1, total: 2, bytes_done: 1, bytes_total: 2, to: "D:\\Files" } })).toBe("moving");
    expect(movedShare({ done: 1, total: 4, bytes_done: 30, bytes_total: 120, to: "" })).toBe(0.25);
    expect(movedShare({ done: 1, total: 4, bytes_done: 0, bytes_total: 0, to: "" })).toBe(0.25);
  });
});

describe("in Settings", () => {
  it("a refusal is said by the row alone: the folder's calls aren't among the writes", () => {
    const writes = src("/src/lib/backend.ts").split("const WRITES = [")[1].split("] as const")[0];
    for (const c of ["filesPlaceChoose", "filesPlaceDefault", "filesPlaceRetry", "filesPlaceCancel", "filesPlaceForget"]) expect(writes).not.toContain(`"${c}"`);
    const notes = src("/src/components/settings/NotesPage.svelte");
    expect(notes).toContain("{refusalWords(fp.refused)}");
    expect(notes).toMatch(/<Part key="files" title=\{t\("Pictures and files"\)\} bucket="files">/);
    expect(notes).toContain('<div class="line" data-find="index">');
    expect(notes).toContain("backupFilesAwayWords()");
  });
  it("its rows are found by their other words, in English and French", () => {
    const files = { section: "Your notes Pictures and files", key: "files", text: "Folder Default folder Choose…" };
    const index = { section: "Your notes On this computer", key: "index", text: "Rebuild the search index" };
    const other = { section: "General Appearance", key: "look", text: "Look" };
    for (const q of ["usb", "photos", "external drive", "clé usb", "disque", "images"]) expect(matchSettings(q, [files, index, other]).show, q).toEqual([true, false, false]);
    for (const q of ["rebuild", "reconstruire", "index de recherche"]) expect(matchSettings(q, [files, index, other]).show, q).toEqual([false, true, false]);
  });
  it("the privacy line is the one the help quotes, word for word, in both languages", () => {
    const key = src("/src/components/settings/UpdatesPage.svelte").match(/t\("(\{app\} goes online only[^"]+)"/)![1];
    const quote = (lang: "en" | "fr") => tIn(lang, key as never, { app: "Dobo" });
    expect(src("/docs/help/privacy.md")).toContain(`"${quote("en")}"`);
    expect(src("/docs/help/fr/privacy.md")).toContain(`«${NB}${quote("fr")}${NB}»`);
    expect(quote("en")).toMatch(/a web page you dump or show as a card in a page, once a day/);
  });
});

describe("the row", () => {
  const away: FilesPlace = { path: "E:\\", default: false, reachable: false, moving: null, waiting: 2, stuck: null, lost: false };
  const moved: FilesPlace = { ...at, path: "D:\\Files", default: false };
  const use = (calls: Record<string, unknown>) => Object.assign(fake.backend, calls);
  afterEach(() => fp.reset());

  it("off a folder another Dobo may need too: the question says they're copied, and moves nothing until it's answered", async () => {
    const calls: string[] = [];
    use({
      filesPlaceGet: () => Promise.resolve(moved),
      filesPlaceSize: (p: string | null) => (calls.push(`size ${p}`), Promise.resolve({ bytes: 10, free: 100, copies: true })),
      filesPlaceDefault: () => (calls.push("default"), Promise.resolve(at)),
    });
    fp.place = moved;
    expect(fp.state).toBe("none");
    await fp.back("C:\\data");
    expect(fp.ask).toEqual({ to: null, path: "C:\\data", bytes: 10, free: 100, copies: true });
    await fp.go();
    expect(calls).toEqual(["size null", "default"]);
    expect(fp.place).toEqual(at);
  });

  it("never shows a command's answer over a newer word from Rust (a move with nothing to carry ends before its command answers)", async () => {
    use({ filesPlaceGet: () => Promise.resolve(at) });
    fp.load();
    await vi.waitFor(() => expect(fp.place).toEqual(at));
    const before = { ...at };
    use({
      filesPlacePick: () => Promise.resolve("D:\\Files"),
      filesPlaceSize: () => Promise.resolve({ bytes: 0, free: 1 }),
      // (Rust's thread ends and says so; the command's answer, made before, comes after.)
      filesPlaceChoose: () => (fake.emit("files-place", moved), Promise.resolve(before)),
      filesPlaceGet: () => Promise.resolve(moved),
    });
    await fp.choose();
    expect(fp.place).toEqual(moved);
  });

  it("the question closes on Cancel or Esc with the keyboard back on the button that asked, and never outlives Settings", async () => {
    fake.emit("files-place", moved);
    use({ filesPlaceSize: () => Promise.resolve({ bytes: 5, free: 9 }) });
    await fp.back("C:\\data");
    expect(fp.ask).toEqual({ to: null, path: "C:\\data", bytes: 5, free: 9 });
    fp.dismiss();
    expect([fp.ask, fp.land]).toEqual([null, "back"]);
    // (Settings closing: the question and any refusal go; one being worked out is dropped.)
    let size!: (v: unknown) => void;
    use({ filesPlaceSize: () => new Promise((r) => (size = r)) });
    const asking = fp.back("C:\\data");
    await vi.waitFor(() => expect(size).toBeTypeOf("function"));
    fp.refused = "full";
    fp.reset();
    size({ bytes: 5, free: 9 });
    await asking;
    expect([fp.ask, fp.refused, fp.land]).toEqual([null, null, null]);
    const shell = src("/src/components/Settings.svelte");
    expect(shell).toMatch(/if \(askingMove\) return pushLayer\(\(\) => filesPlaceRow\.dismiss\(\)\);/);
    expect(src("/src/components/settings/NotesPage.svelte")).toContain("$effect(() => () => fp.reset());");
  });

  it("a refusal of Try again, Cancel or Forget is said under the state, beside its button; Choose…'s under the folder", async () => {
    fake.emit("files-place", away);
    use({ filesPlaceForget: () => Promise.reject("moving") });
    await fp.forget();
    expect([fp.refused, fp.refusedAt]).toEqual(["moving", "state"]);
    fake.emit("files-place", at);
    use({ filesPlacePick: () => Promise.resolve("D:\\Files"), filesPlaceSize: () => Promise.reject("away") });
    await fp.choose();
    expect([fp.refused, fp.refusedAt]).toEqual(["away", "top"]);
  });

  it("a move waiting for a drive can always be given up; Forget shows only for a folder away", () => {
    const notes = src("/src/components/settings/NotesPage.svelte");
    const stuck = notes.split('{#if place.stuck.why === "away"}')[1].split("{:else}")[0];
    expect(stuck).not.toContain("switched");
    expect(stuck).toContain("fp.cancel()");
    expect(notes.split('fp.state === "away" || fp.state === "lost"')[1]).toContain("fp.forget()");
  });

  it("Help's tour of writing closes Settings only when there is a note to take it on", () => {
    const help = src("/src/components/settings/HelpPage.svelte");
    expect(help).toMatch(/if \(no\) return void \(cant = \{ title, why: no \}\);\s*cant = null;\s*s\.close\(\);/);
    expect(help).toContain('elsewhere("Tour of writing", "Five short steps on the page itself: writing, the block menu, the bar, pictures, the way back.", () => (writingTourCanStart() ? null : "The tour takes place on a note’s page: make a note first."), () => askWritingTour("settings"))');
    expect(tIn("fr", "The tour takes place on a note’s page: make a note first.")).toBe(`La visite se fait sur la page d’une note${NB}: créez d’abord une note.`);
  });
});
