// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// "Save as Markdown…": what is typed is saved before anything is written, or nothing is; then what
// was saved is said, with what couldn't be in it; cancelled, nothing; refused, its words.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";

let s: Awaited<ReturnType<typeof testStore>>;
let out: typeof import("./markdownOut");
let desk: (typeof import("./desk.svelte"))["desk"];
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  out = await import("./markdownOut");
  desk = (await import("./desk.svelte")).desk;
  (await import("./i18n.svelte")).i18n.choice = "en";
  s.store.toast = null;
});
const said = () => {
  const w = s.store.toast?.text;
  return typeof w === "function" ? w() : w;
};
const dune = () => ({ note: s.store.notes.find((n) => n.title === "Dune")!.id });

describe("saved as Markdown", () => {
  it("the writing first, then the file; said, with a way to it", async () => {
    const order: string[] = [];
    const flush = desk.flush.bind(desk);
    vi.spyOn(desk, "flush").mockImplementation(async (of) => (await flush(of), void order.push("saved")));
    const write = vi.spyOn(s.store.backend, "exportPage").mockImplementation(async () => (order.push("written"), { ok: true, path: "C:\\Notes\\Dune.md", pages: 1, files: 2, missing: 1 }));
    expect(await out.saveAsMarkdown(dune())).toBe(true);
    expect(write).toHaveBeenCalledWith(dune());
    expect(order).toEqual(["saved", "written"]);
    expect(said()).toBe("Saved as Markdown, its 2 pictures and files beside it. 1 picture or file isn’t here now, so it isn’t in it");
    const reveal = vi.spyOn(s.store.backend, "reveal").mockResolvedValue();
    s.store.toast!.action!.run();
    expect(reveal).toHaveBeenCalledWith("C:\\Notes\\Dune.md");
  });

  it("words that couldn't be saved: nothing is written, and it says why", async () => {
    vi.spyOn(desk, "pageOf").mockReturnValue({ trouble: { why: "error", error: "full" } } as never);
    const one = vi.spyOn(s.store.backend, "exportPage");
    const all = vi.spyOn(s.store.backend, "exportAll");
    expect([await out.saveAsMarkdown(dune()), await out.saveAllAsMarkdown()]).toEqual([false, false]);
    expect([one.mock.calls.length, all.mock.calls.length]).toEqual([0, 0]);
    expect(said()).toMatch(/aren’t saved yet/);
  });

  it("everything: how many pages; cancelled, nothing; refused or failed, said", async () => {
    const all = vi.spyOn(s.store.backend, "exportAll");
    all.mockResolvedValueOnce(null);
    expect([await out.saveAllAsMarkdown(), s.store.toast]).toEqual([false, null]);
    all.mockResolvedValueOnce({ ok: true, path: "\\\\server\\notes\\Dobo", pages: 41, files: 9, missing: 0 });
    expect(await out.saveAllAsMarkdown()).toBe(true);
    expect(said()).toBe("41 pages saved as Markdown");
    expect(s.store.toast!.action, "a folder on another computer is opened by hand").toBeUndefined();
    all.mockResolvedValueOnce({ ok: false, why: "full", names: [] });
    expect(await out.saveAllAsMarkdown()).toBe(false);
    expect(said()).toBeTruthy();
    all.mockRejectedValueOnce("no");
    expect(await out.saveAllAsMarkdown()).toBe(false);
    expect(said()).toBe("Couldn’t save as Markdown: no");
  });
});
