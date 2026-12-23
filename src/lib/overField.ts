// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What opens by a field being written in (a date's month, a choice's list, why a value can't be kept):
// drawn over everything, so a table that scrolls sideways or a page's edge never cuts it, yet a part of the
// field in the page (the keyboard and a click in it are the field's). It stays by its field as the page
// scrolls, under it, or over it where there is more room there; whole inside Dobo's window.
export interface OverOpts {
  /** The field it belongs to. */
  by: HTMLElement | undefined;
  /** Over the field rather than under it, when both have room. */
  above?: boolean;
  /** In the field's place, hiding it. */
  cover?: boolean;
  /** As wide as the field, up to a list's width (a page's field is as wide as its words). */
  wide?: boolean;
  /** What it holds changed: placed again. */
  fit?: unknown;
}

/** Between the field and it, and from the window's edges (px). */
const GAP = 5;
const EDGE = 8;

export function overField(node: HTMLElement, opts: OverOpts) {
  let o = opts;
  let frame = 0;
  node.popover = "manual";
  if (node.isConnected) node.showPopover?.();
  function place() {
    const by = o.by;
    if (!by?.isConnected) return;
    const f = by.getBoundingClientRect();
    const shell = (by.closest(".shell") ?? document.documentElement).getBoundingClientRect();
    const room = { left: Math.max(0, shell.left) + EDGE, top: Math.max(0, shell.top) + EDGE, right: Math.min(innerWidth, shell.right) - EDGE, bottom: Math.min(innerHeight, shell.bottom) - EDGE };
    // (A zoomed board's: its own px are larger.)
    const z = (node as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1;
    const s = node.style;
    s.minWidth = o.wide || o.cover ? `${Math.min(f.width / z, o.cover ? Infinity : 260).toFixed(1)}px` : "";
    s.removeProperty("--room");
    const [w, h] = [node.offsetWidth * z, node.offsetHeight * z];
    const gap = o.cover ? -f.height : GAP;
    const [under, over] = [room.bottom - f.bottom - gap, f.top - room.top - gap];
    const up = o.above ? h <= over || over > under : h > under && over > under;
    // (Its own CSS keeps to it.)
    s.setProperty("--room", `${(Math.max(60, up ? over : under) / z).toFixed(1)}px`);
    const top = up ? f.top - gap - Math.min(h, Math.max(60, over)) : f.bottom + gap;
    s.left = `${(Math.max(room.left, Math.min(f.left, room.right - w)) / z).toFixed(1)}px`;
    s.top = `${(top / z).toFixed(1)}px`;
    s.transformOrigin = `${Math.round(Math.min(40, f.width / 2))}px ${up ? "100%" : "0"}`;
    // (Its field scrolled out of sight: it goes with it.)
    s.visibility = f.bottom < room.top - EDGE || f.top > room.bottom + EDGE ? "hidden" : "";
  }
  const again = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      place();
    });
  };
  place();
  addEventListener("scroll", again, true);
  addEventListener("resize", again);
  const grew = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(again);
  grew?.observe(node);
  if (o.by) grew?.observe(o.by);
  return {
    update(next: OverOpts) {
      o = next;
      place();
    },
    destroy() {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", again, true);
      removeEventListener("resize", again);
      grew?.disconnect();
    },
  };
}
