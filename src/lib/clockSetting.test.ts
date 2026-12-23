// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Settings › Appearance › Clock: 12-hour (AM/PM) or 24-hour, the 24-hour clock until chosen
// (every install from before the setting too, whatever Windows uses). Every time shown follows,
// in either language. The store over the preview's backend.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { matchSettings } from "./settingsFind";

async function start() {
  const { testStore } = await import("./testStore");
  const { store, api } = await testStore();
  const { i18n, clockTime, hourMark } = await import("./i18n.svelte");
  const { formatDue } = await import("./time");
  return { store, api, i18n, clockTime, hourMark, formatDue };
}

describe("the clock setting", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("reads « 12 » as the 12-hour clock, anything else (nothing saved included) as 24 hours", async () => {
    const { isHour12 } = await import("./i18n.svelte");
    expect(isHour12("12")).toBe(true);
    for (const v of ["24", undefined, null, 12, "system", "", true]) expect(isHour12(v)).toBe(false);
  });

  it("is the 24-hour clock with nothing saved", async () => {
    const { store, i18n, clockTime, formatDue } = await start();
    expect(store.settings.clock).toBeUndefined();
    i18n.hour12 = true;
    await store.reload();
    expect(i18n.hour12).toBe(false);
    expect(clockTime(15, 0)).toBe("15:00");
    const now = new Date(2026, 10, 18, 9, 0);
    expect(formatDue(new Date(2026, 10, 18, 22, 0).getTime(), now)).toBe("22:00");
  });

  it("12-hour once chosen, kept over a restart, and back", async () => {
    const { store, api, i18n, clockTime, hourMark } = await start();
    await store.setSetting("clock", "12");
    await store.reload();
    expect(i18n.hour12).toBe(true);
    expect(clockTime(15, 0)).toBe("3:00 PM");
    expect(hourMark(14)).toBe("2 PM");
    // The other window asks the backend (the quick dump bar, at start).
    expect((await api.languageNow()).hour12).toBe(true);
    // In French too: the clock is the setting's, the words the app's.
    i18n.choice = "fr";
    expect(clockTime(9, 5)).toBe("9:05 AM");
    await store.setSetting("clock", "24");
    await store.reload();
    expect(i18n.hour12).toBe(false);
    // (A reload reads the language setting again: French once more.)
    i18n.choice = "fr";
    expect(clockTime(9, 5)).toBe("09:05");
    expect(hourMark(14)).toBe("14h");
    expect((await api.languageNow()).hour12).toBe(false);
    i18n.choice = "system";
  });

  it("is found by its words, in English and French", () => {
    const groups = [
      { section: "Appearance", text: "Light Dark Language / Langue Clock 12-hour (AM/PM) 24-hour" },
      { section: "Apparence", key: "Appearance", text: "Clair Sombre Langue / Language Horloge 12 h (AM/PM) 24 h" },
      { section: "Keyboard", text: "Open or hide" },
    ];
    for (const q of ["clock", "time format", "AM", "pm", "24h", "12-hour", "horloge", "format de l’heure", "24 heures"]) {
      const found = matchSettings(q, groups);
      expect(found.show, q).toEqual([true, true, false]);
    }
  });
});
