// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Settings › Your notes: what the backups' lines say as the folder goes out of reach and comes back,
// and where the keyboard is asked to go after a restore.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsState } from "./settingsState.svelte";
import { store } from "./store.svelte";

// (The preview's backend needs a page: the one below stands in for it.)
vi.mock("./backendMock", () => ({ mockBackend: () => ({}) }));

const one = { path: "a.sqlite", at: 1, bytes: 10, kind: "daily" };
// (One made before an update, in the data folder: there whatever the chosen folder does.)
const kept = { path: "b.sqlite", at: 2, bytes: 10, kind: "before-update" };
let gone = false;
let broken = false;
beforeEach(() => {
  gone = broken = false;
  vi.spyOn(Object.getPrototypeOf(store) as typeof store, "backend", "get").mockReturnValue({
    backupFolder: async () => "E:\\Backups",
    backupList: async () => {
      if (broken) throw "can’t tell";
      return gone ? { backups: [kept], out_of_reach: true } : { backups: [one], out_of_reach: false };
    },
    backupStatus: async () => ({ error: gone ? "no drive" : null, notice: null }),
    backupNow: async () => one,
    backupRestore: async () => {},
  } as unknown as typeof store.backend);
});
afterEach(() => vi.restoreAllMocks());
const said = (s: SettingsState) => (typeof s.backupMsg === "function" ? s.backupMsg() : s.backupMsg);

describe("the backups read again", () => {
  it("says why they can't be read, and no longer once they can", async () => {
    const s = new SettingsState();
    broken = true;
    await s.loadBackups();
    expect(said(s)).toBe("can’t tell");
    expect(s.backupsKnown).toBe(false);
    broken = false;
    gone = true;
    s.confirmRestore = one.path;
    await s.loadBackups();
    expect(said(s)).toBe("");
    expect(s.outOfReach).toBe(true);
    // (The failed automatic backup is still said beside it, and a question whose row went goes too.)
    expect(s.backupFail?.error).toBe("no drive");
    expect(s.confirmRestore).toBeNull();
    expect(s.backupDir).toBe("E:\\Backups");
    // (Nothing said of the last backup, with those of the folder unknown; what can be read is listed.)
    expect(s.backupsKnown).toBe(false);
    expect(s.lastBackup).toBeUndefined();
    expect(s.backups).toEqual([kept]);
    gone = false;
    await s.loadBackups();
    expect(s.outOfReach).toBe(false);
    expect(s.backupsKnown).toBe(true);
  });
  it("keeps a word of anything else", async () => {
    const s = new SettingsState();
    broken = true;
    await s.loadBackups();
    broken = false;
    await s.backupNow();
    expect(said(s)).toContain("Backed up");
    await s.loadBackups();
    expect(said(s)).toContain("Backed up");
  });
});

describe("a restore", () => {
  it("asks for the keyboard back on its row, as Keep mine does", async () => {
    const s = new SettingsState();
    s.confirmRestore = one.path;
    vi.spyOn(store, "reload").mockResolvedValue(undefined as never);
    const done = s.restore(one.path);
    expect([s.confirmRestore, s.keptRestore]).toEqual([null, one.path]);
    await done;
    expect(said(s)).toContain("Restored");
  });
});
