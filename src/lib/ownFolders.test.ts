// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Audit D14: Dobo's own folders are asked again when the pictures and files move, so pictures
// pointed at their new place show at once (ownFolders.ts `ownFolderList`).
import { describe, expect, it, vi } from "vitest";
import { ownFolderList } from "./ownFolders";
import { ownFile } from "./ownFiles";

describe("Dobo's own folders, asked again after a move", () => {
  it("knows the new place once asked again, and a reading waits for the answer", async () => {
    let now = ["C:\\Data\\pictures"];
    let answer: (() => void) | null = null;
    const ask = vi.fn(() => new Promise<string[]>((ok) => (answer = () => ok([...now]))));
    const list = ownFolderList(ask);
    expect(list.get()).toEqual([]);
    const first = list.refresh();
    answer!();
    await first;
    const moved = "E:\\Dobo\\pictures\\1-0.png";
    expect(ownFile(moved, list.get())).toBe(false);
    // The move: "files-place", then "reload" (which waits for the answer).
    now = ["C:\\Data\\pictures", "E:\\Dobo\\pictures"];
    void list.refresh();
    let read = false;
    const reading = list.settled().then(() => (read = true));
    await Promise.resolve();
    expect(read).toBe(false);
    answer!();
    await reading;
    expect(ownFile(moved, list.get())).toBe(true);
  });

  it("asks once more when asked again meanwhile, and keeps what it knew when an answer fails", async () => {
    const answers: Array<(f: string[] | Error) => void> = [];
    const ask = vi.fn(() => new Promise<string[]>((ok, no) => answers.push((f) => (f instanceof Error ? no(f) : ok(f)))));
    const list = ownFolderList(ask);
    void list.refresh();
    void list.refresh();
    expect(ask).toHaveBeenCalledTimes(1);
    answers[0](["A"]);
    await vi.waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    const done = list.settled();
    answers[1](["A", "B"]);
    await done;
    expect(list.get()).toEqual(["A", "B"]);
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = list.refresh();
    answers[2](new Error("no"));
    await failed;
    expect(list.get()).toEqual(["A", "B"]);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});
