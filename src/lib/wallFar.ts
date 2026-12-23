// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What reads far away on the Wall (under 50 %), the small decisions W4 made, as rules: a zone's
// name drawn over the cards and pictures it holds (and typed there), the words it would hide
// lifted over it, a far card's label. W4 fix round (audit M3, M4, L6).
import type { Box } from "./arrange";
import { meets } from "./wallGeo";
import { t } from "./i18n.svelte";

/** How a zone's name is drawn: by WallView over the cards (`label`), typed there too (`input`),
 * its own name line kept only for its room and its presses (`lifted`: unseen, yet still read
 * out), and what it holds said beside it (`count`, only from half size up). Near, it is all the
 * zone's own; far, a zone with a name, or one being named, has it over the cards (named under
 * the cards, what was typed showed only between them: audit M4). */
export function farZoneName(far: boolean, naming: boolean, text: string): { label: boolean; input: boolean; lifted: boolean; count: boolean } {
  if (!far) return { label: false, input: false, lifted: false, count: true };
  const label = naming || !!text;
  return { label, input: naming, lifted: label, count: false };
}

/** How far a far name on its zone's edge is moved up (its `px`s): its chip's middle on the edge. */
export const EDGE_UP = 13 / 19 + 1.25 / 2;

/** The chip a zone's far name is drawn on (world px): its line of `px` under the padding above it
 * (13/19 of it, the zone's name line's), as wide as the zone at most; on the zone's edge
 * (`edged`), its middle on the zone's top. */
export function farLabelBox(zone: Box, px: number, edged = false): Box {
  return { x: zone.x, y: zone.y + px * (13 / 19) - (edged ? px * EDGE_UP : 0), w: zone.w, h: px * 1.25 };
}

/** Far away, zones' names and the words in their way (they grow as the name does: a heading
 * drawn just under a zone's name at 100 % went under its chip at 25 %, audit M3). A name meeting
 * words is drawn on its zone's edge instead (`edged`: half over it, as a tab), clear of a heading
 * that was clear of it near; words that still meet a name are drawn over it (`lifted`), never
 * under. */
export function farLabels(zones: readonly { id: string; box: Box }[], words: readonly { id: string; box: Box }[], px: number): { edged: Set<string>; lifted: Set<string> } {
  const edged = new Set<string>();
  const lifted = new Set<string>();
  if (!zones.length || !words.length) return { edged, lifted };
  for (const z of zones) {
    const at = farLabelBox(z.box, px);
    if (words.some((w) => meets(at, w.box))) edged.add(z.id);
  }
  for (const w of words) if (zones.some((z) => meets(farLabelBox(z.box, px, edged.has(z.id)), w.box))) lifted.add(w.id);
  return { edged, lifted };
}

/** A far card's label (read out) and its tooltip (at the map's zoom, where its title isn't
 * drawn): woken, "Up next: …"; a visitor, the board it lives on. */
export function farNoteLabel(title: string, woke: boolean, from: readonly string[] | null, map: boolean): { label: string; tip: string | null } {
  const label = [woke ? t("Up next: {note}", { note: title }) : title, from?.length ? t("From {board}", { board: from.join(" › ") }) : ""].filter(Boolean).join(", ");
  const tip = map ? (from?.length ? `${title} · ${from.at(-1)}` : title) : null;
  return { label, tip };
}
