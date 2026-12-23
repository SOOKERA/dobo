// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { describe, expect, it } from "vitest";
import { boardCovered, closeTopLayer, layerBack, layerCount, pageCovered, pushLayer } from "./layers";

describe("layers", () => {
  it("a card beside the board doesn't cover it; a view does", () => {
    const closed: string[] = [];
    const popCard = pushLayer(() => closed.push("card"), undefined, { beside: true });
    expect(layerCount()).toBe(1);
    expect(boardCovered()).toBe(false);
    const popView = pushLayer(() => closed.push("view"));
    expect(boardCovered()).toBe(true);
    popView();
    expect(boardCovered()).toBe(false);
    // Back with only the card open closes it.
    expect(layerBack()).toBe(true);
    expect(closed).toEqual(["card"]);
    popCard();
    expect(layerCount()).toBe(0);
    expect(closeTopLayer()).toBe(false);
  });

  it("a view in the board's place (the Calendar) covers the board, not the page: Page Up / Down and F1 still work", () => {
    const back: string[] = [];
    const popCal = pushLayer(() => back.push("calendar"), { back: () => back.push("calendar") }, { place: true });
    expect(boardCovered()).toBe(true);
    expect(pageCovered()).toBe(false);
    // (Settings over it: covered; closed again, it is the Calendar alone.)
    const popSettings = pushLayer(() => back.push("settings"));
    expect(pageCovered()).toBe(true);
    popSettings();
    expect(pageCovered()).toBe(false);
    // Esc and Back close it like any view.
    expect(layerBack()).toBe(true);
    expect(back).toEqual(["calendar"]);
    popCal();
    expect(layerCount()).toBe(0);
  });
});
