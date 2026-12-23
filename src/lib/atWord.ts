// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A card opened by a word (kindsUi.svelte.ts `At`): under it, or over it where there is more room there,
// whole inside Dobo's window. What it holds may grow (a detail more, a field): its edge by the word
// stays where it is, the other moves; past the room there is, it scrolls inside itself.
import { zoomOf } from "./cardPlace";
import { capEdges } from "./rightclick.svelte";
import type { At } from "./kindsUi.svelte";

const EDGE = 8;

export function atWord(node: HTMLElement, opts: { at: At; motion?: { y?: number } }) {
  const { at, motion } = opts;
  const host = node.offsetParent as HTMLElement | null;
  const place = () => {
    if (!host) return;
    const h = host.getBoundingClientRect();
    const z = zoomOf(host, h) || 1;
    const shell = (node.closest(".shell") ?? document.documentElement).getBoundingClientRect();
    const room = { left: Math.max(0, shell.left) + EDGE, top: Math.max(0, shell.top) + EDGE, right: Math.min(innerWidth, shell.right) - EDGE, bottom: Math.min(innerHeight, shell.bottom) - EDGE };
    const s = node.style;
    s.maxHeight = "";
    const [w, tall] = [node.offsetWidth * z, node.scrollHeight * z];
    const over = (at.top ?? at.y) - 4;
    const [under, above] = [room.bottom - at.y, over - room.top];
    const up = node.dataset.up === "" ? true : node.dataset.down === "" ? false : tall > under && above > under;
    // (Decided once: it never jumps to the other side of its word as it grows.)
    node.dataset[up ? "up" : "down"] = "";
    const left = Math.max(room.left, Math.min(at.x, room.right - w));
    s.left = `${((left - h.left) / z).toFixed(1)}px`;
    s.maxHeight = `${(Math.max(120, up ? above : under) / z).toFixed(1)}px`;
    if (up) {
      s.top = "auto";
      s.bottom = `${((h.bottom - Math.min(over, room.bottom)) / z).toFixed(1)}px`;
    } else {
      s.bottom = "auto";
      // (A point near the window's foot, no room either side: whole, over it.)
      s.top = `${((Math.min(at.y, Math.max(room.top, room.bottom - Math.max(120, Math.min(tall, under)))) - h.top) / z).toFixed(1)}px`;
    }
    s.transformOrigin = `${Math.max(0, at.x - left + 16).toFixed(0)}px ${up ? "100%" : "0"}`;
    if (motion) motion.y = up ? 4 : -4;
  };
  place();
  node.dataset.capped = "";
  const edges = capEdges(node);
  addEventListener("resize", place);
  return {
    destroy() {
      removeEventListener("resize", place);
      edges.destroy();
    },
  };
}
