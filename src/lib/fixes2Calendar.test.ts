// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Pre-release fix round, the Calendar (design/app-audit/fixes2-audit/calendar.md): the reminder
// offered under a line's words never cut (L2). (M1's drawing back by the idle time left and L1's
// skip while closed: breakFixCalendar.test.ts, with the rules they change.)
import { afterAll, describe, expect, it } from "vitest";
import { offeredTime } from "./lineOffer";
import { i18n } from "./i18n.svelte";

const files = import.meta.glob<string>(["/src/components/calendar/*.svelte"], { query: "?raw", import: "default", eager: true });
const cal = (name: string) => files[`/src/components/calendar/${name}.svelte`].replace(/\r\n/g, "\n");

describe("L2: the reminder offered under a Calendar line's words, its time never cut", () => {
  afterAll(() => {
    i18n.choice = "system";
    i18n.hour12 = false;
  });
  const now = new Date(2026, 11, 14, 10, 30);
  const today = new Date(2026, 11, 14, 17, 0);
  const tomorrow = new Date(2026, 11, 15, 9, 0);
  const thursday = new Date(2026, 11, 17, 9, 0);

  it("today's time alone, as the Calendar's lines say it; another day's as the board offers it (EN, FR)", () => {
    i18n.hour12 = false;
    i18n.choice = "en";
    expect(offeredTime(today, now)).toBe("17:00");
    expect(offeredTime(tomorrow, now)).toBe("Tomorrow 09:00");
    expect(offeredTime(thursday, now)).toBe("Thu 09:00");
    i18n.choice = "fr";
    expect(offeredTime(today, now)).toBe("17:00");
    expect(offeredTime(tomorrow, now)).toBe("Demain 09:00");
    i18n.hour12 = true;
    expect(offeredTime(today, now)).toMatch(/^5:00\sPM$/);
  });

  it("the offer wraps onto a second line rather than cut, one line as before (22 px, centred); the dot stays with the time", () => {
    const s = cal("LineEdit");
    // (A no-break space before the dot: "Tomorrow 09:00 ·" / "Remind?", never "· Remind?" starting a line.)
    expect(s).toContain('{offeredTime(found.due, store.now)} · {auto ? t("reminds") : t("Remind?")}');
    const offer = s.match(/\n {2}\.offer \{[^}]*\}/)![0];
    expect(offer).not.toMatch(/height:/);
    expect(offer).not.toMatch(/nowrap/);
    expect(offer).toMatch(/padding: 3px 8px;/);
    expect(offer).toMatch(/align-items: flex-start;/);
    expect(offer).toMatch(/white-space: normal;/);
    // (One line: 3 + 16 + 3 = 22 px, the 12 px clock 2 px down: centred on it, as it was.)
    expect(s).toMatch(/\.offer > :global\(svg\) \{\s*flex-shrink: 0;\s*margin-top: 2px;\s*\}/);
    expect(s).toMatch(/\.say \{[^}]*line-height: 16px;/);
  });
});
