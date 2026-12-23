// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Carrying one line (task, idea, step, Inbox entry) to another place:
// - onto a task: it becomes one of its steps;
// - onto an idea: it becomes the idea's first step;
// - onto a note: it goes into that note (top level);
// - onto the Inbox strip: back into the Inbox (of the space it says);
// - onto the dashed "+ New note" card at the end of the board (it shows while a line is carried):
//   a new note there, titled with its words, the line inside it (lineNote.ts, store.noteFromLine);
//   onto the board's empty space: the same, where it was dropped (as the board's right-click
//   New note: it appears there, then glides up its column under the note above);
// - onto a day of the Calendar (while it is open, its days and the Inbox strip are all it drops
//   on): the line's When card opens there, its time filled in (dayDrop.ts), nothing changed until
//   its Set (`held`, `settle`).
// A small paper slip follows the pointer (lift with a tilt, settles when dropped).
import { store } from "./store.svelte";
import { LIVE, liveLine, liveNote } from "./keys";
import { spaceForLine } from "./lineNote";
import { reduced } from "./motion";
import { FOOT, edgeStep, slipOnLeft, within } from "./hoursDock";
import { topRoom } from "./boardTop";
import { heldX, liveDayAt, slipFit, zoneDrop } from "./dayDrop";
import type { Item, Space } from "./types";
import { holdHand, under } from "./dragHand";
import { wallUi } from "./wallUi.svelte";
import { edgePan } from "./wallPick";

/** A slip landing on its hour (a short animation after the drop). Several can be in flight. */
export interface Landing {
  key: number;
  /** Onto an hour (the hours show while it lands), or onto a new note's card (they don't). */
  kind: "hour" | "new";
  text: string;
  idea: boolean;
  from: { x: number; y: number };
  to: { x: number; y: number };
  tilt: number;
  /** The slip's size as it was carried (the same words: the landing one is as big). */
  size?: { w: number; h: number } | null;
  /** How big it is as it ends (0.15: into an hour's dot; near 1: onto a new note's card). */
  scale?: number;
  /** Where it ends, looked at each frame (the new note, wherever the board puts it as the line
   * leaves its place; null until it is there: `to`). */
  follow?: () => { x: number; y: number } | null;
}
let landed = 0;

/** Over the hours, the slip rides higher than elsewhere and a little further right, so the hour
 * labels under the pointer and the time it would get above it stay in sight (App.svelte). A slip
 * landing or going back starts from there too. Near the hours' end it moves to the pointer's
 * left instead (`liftX`), so it never covers Tomorrow as the pointer heads there. */
export const HOURS_LIFT = { x: 12, y: 34 };

/** A slip going back to its line (the carry was called off with Esc). */
export interface Back {
  key: number;
  /** The line it goes back to. */
  id: number;
  text: string;
  idea: boolean;
  from: { x: number; y: number };
  tilt: number;
  /** Its width, when it was narrowed over the hours (`ItemDrag.cap`). */
  cap?: number | null;
  /** `from` is where the line's words start (their left edge, their middle), not the pointer:
   * the slip takes the line's place exactly (an undo lifting it off a note). */
  onLine?: boolean;
  /** How long it waits there, lifting a touch, before it glides back (ms). */
  wait?: number;
  /** Where its line's words are, when they aren't a board's line (the Calendar's: K3). */
  find?: () => HTMLElement | null;
}

export interface DropTarget {
  kind: "note" | "task" | "idea" | "inbox" | "new" | "day";
  /** The note or the line (0 for the Inbox: it is found, or made, on the drop). */
  id: number;
  /** Its line in the page beside the board, not on its card. */
  beside?: boolean;
  /** The Inbox's space. */
  space?: Space;
  /** A new note at the spot dropped on (the board's empty space), not at the card. */
  spot?: boolean;
  /** A day of the Calendar (dayDrop.ts): its key, the time the line would get there, and where
   * the mark goes among its lines (null: on the day itself). */
  day?: string;
  hm?: string;
  mark?: number | null;
}

/** Calendar K3: a line dropped on a day of the Calendar. Its slip waits where it was dropped while
 * the When card asks (nothing changes until Set); Set lands it on its new place, Esc (or a click
 * away) sends it back to its line (`settle`). */
export interface Held {
  key: number;
  it: Item;
  day: string;
  hm: string;
  /** Where the slip rests (as `Back.from`), and its tilt. */
  x: number;
  y: number;
  tilt: number;
  /** The slip's size as it was carried. */
  size: { w: number; h: number } | null;
  /** Its When card had no room but over it (a short window): it waits faded out under it. */
  under?: boolean;
  /** The words of the line it was carried from, as pressed (a line shown twice, in the Deadlines
   * card and on its day: called off, it goes back to the one it came from). */
  from?: HTMLElement | null;
}

class ItemDrag {
  item = $state<Item | null>(null);
  x = $state(0);
  y = $state(0);
  tilt = $state(-2);
  target = $state<DropTarget | null>(null);
  /** Over the time ruler: the time it would get (set by the ruler). */
  time = $state<number | null>(null);
  /** Where on screen that time's dot is (the slip shrinks into it when dropped). */
  timeAt = $state<{ x: number; y: number } | null>(null);
  /** Over the hours, how far right of its usual place the slip rides: HOURS_LIFT.x, or (near
   * Tomorrow) less than nothing, to the pointer's left (set by the ruler). */
  liftX = $state(HOURS_LIFT.x);
  /** Over the hours, the slip's width when the room beside the pointer is less than its words
   * need (set by the ruler; null: as wide as they need, up to 260 px). */
  cap = $state<number | null>(null);
  /** Calendar fix F7 (when L3): away from the hours, the slip's width when neither side of the
   * pointer has room for all its words (a narrow docked window): its words cut, its time before
   * them kept (null: as wide as they need, up to 260 px). */
  fit = $state<number | null>(null);
  /** The panel's left and right edges for the carry going on (the window's pixels). */
  private edges = { left: 0, right: 0 };
  /** The slip's words changed under a still pointer (its time over a day coming in): narrowed
   * again to its room (App.svelte, when the slip's size changes). */
  refit() {
    if (!this.item || this.time != null) return;
    const fit = slipFit(this.x, this.slip?.full ?? this.slip?.w ?? 0, this.leftSide, this.edges.left, this.edges.right);
    if (fit !== this.fit) this.fit = fit;
  }
  /** The carried slip's size, as laid out, and the width its words need (App.svelte). */
  slip: { w: number; h: number; full?: number } | null = null;
  /** Slips landing on the ruler. */
  landings = $state<Landing[]>([]);
  /** Slips going back to their lines (a carry called off with Esc). Several can be in flight. */
  backs = $state<Back[]>([]);
  /** The lines slips are going back to: each stays dimmed until its slip is on it. */
  away = $state<number[]>([]);
  /** A line dropped on a Calendar day, waiting for its When card (K3; `Held`). */
  held = $state.raw<Held | null>(null);
  /** When the last carry ended (performance.now()): the click its release makes, back over its
   * own line, is not a click on it (a Calendar line would start an edit). */
  carryEnded = 0;
  /** The slip is on today's strip or the open hours, or near them (set by the ruler): no new
   * note from the board's empty space there, and the board doesn't scroll under it. */
  atDock = false;
  /** The strip's (or the open hours') top on screen while a task is carried (set by the ruler):
   * above it, the board's top edge still scrolls. */
  dockTop: number | null = null;
  /** Away from the hours, the slip rides on the pointer's left: on its right, its words would
   * cross the window's edge (a long line over the board's right column). */
  leftSide = $state(false);

  /** Where the slip's own place starts for the pointer at `x`, away from the hours (the landing
   * and going-back slips start from there). */
  private slipX(x: number): number {
    return this.leftSide ? x - (this.slip?.w ?? 0) - 28 : x;
  }

  /** "Make a new note of it" (a line's menu): what a drop on "+ New note" does, the line lifting
   * off as a slip and landing on the new note as it grows in at the end of the board. */
  async toNewNote(it: Item) {
    const words = document.querySelector(`${liveLine(it.id)} ${it.kind === "idea" ? ".idea-text" : ".text"}`)?.getBoundingClientRect();
    const made = { id: 0 };
    if (words?.width) {
      // (The slip's words where the line's are: 13 px in from its edge.)
      const h = 34;
      const w = Math.min(260, words.width + 28);
      const from = { x: words.left - 13 - 14, y: words.top + words.height / 2 - h / 2 - 10 };
      const follow = () => {
        const r = made.id ? document.querySelector(liveNote(made.id))?.getBoundingClientRect() : null;
        return r?.width ? { x: r.left + 12 + Math.min(w, r.width - 24) / 2, y: r.top + 10 + h / 2 } : null;
      };
      this.landings = [...this.landings, { key: ++landed, kind: "new", text: it.text, idea: it.kind === "idea", from, to: { x: from.x + 14 + w / 2, y: from.y + 10 + h / 2 }, tilt: 0, size: { w, h }, scale: 0.94, follow }];
    }
    const n = await store.noteFromLine(it, spaceForLine(store.view, store.noteOf(it)?.space, store.space));
    if (!n) return;
    made.id = n.id;
    requestAnimationFrame(() => requestAnimationFrame(() => bringIntoView(n.id)));
  }

  /** A line lifts off its note as a slip (its words where the line's were), waits a moment, then
   * glides back to wherever the line is by then (store.lineLifts: an undo). */
  liftBack(it: Item, at: { x: number; y: number }, wait: number) {
    this.away = [...this.away, it.id];
    this.backs = [...this.backs, { key: ++landed, id: it.id, text: it.text, idea: it.kind === "idea", from: at, tilt: 0, onLine: true, wait }];
  }

  /** The When card of a line held on a Calendar day closed (K3). Set (`set`): its slip settles on
   * the line in its new place as it fades (`find`: the line's words there, looked at each frame as
   * the Calendar redraws; not in sight: where it rests). Else (Esc, ×, a click away) it glides
   * back onto its line (`find`, or the board's line), which shows again as it lands. */
  settle(set: boolean, find: () => HTMLElement | null) {
    const h = this.held;
    if (!h) return;
    this.held = null;
    const idea = h.it.kind === "idea";
    if (!set) {
      this.away = [...this.away, h.it.id];
      this.backs = [...this.backs, { key: ++landed, id: h.it.id, text: h.it.text, idea, from: { x: h.x, y: h.y }, tilt: h.tilt, find }];
      return;
    }
    const w = h.size?.w ?? 160;
    const hh = h.size?.h ?? 34;
    // (The slip's words onto the line's: 13 px in from its edge, as a slip going back.)
    const follow = () => {
      const r = find()?.getBoundingClientRect();
      return r?.width ? { x: r.left - 13 + w / 2, y: r.top + r.height / 2 } : null;
    };
    this.landings = [...this.landings, { key: ++landed, kind: "new", text: h.it.text, idea, from: { x: h.x, y: h.y }, to: { x: h.x + 14 + w / 2, y: h.y + 10 + hh / 2 }, tilt: h.tilt, size: h.size, scale: 0.96, follow }];
  }

  private findTarget(x: number, y: number): DropTarget | null {
    const it = this.item;
    if (!it) return null;
    // (Through the hand's layer: lib/dragHand.)
    const el = under(x, y) as HTMLElement | null;
    if (!el) return null;
    // (The Calendar open: its days take the line (dayDrop.ts); the Inbox strip as always; nothing
    // else, the board's empty space least of all: the board is out of sight under it.)
    if (store.calendar.open) {
      // (Never a day on a page sliding out: the one under it. Last smoothness round, calendar L2.)
      const day = liveDayAt(el, x, y);
      if (day) {
        const d = zoneDrop(day.zone, day.el, it.id, it.due_at, y, store.now, store.zoom);
        return d ? { kind: "day", id: 0, ...d } : null;
      }
      if (!el.closest("[data-inbox-strip]")) return null;
    }
    const hasSteps = (store.stepsOf.get(it.id)?.length ?? 0) > 0;
    const row = el.closest<HTMLElement>("[data-drop-item]");
    if (row && !hasSteps) {
      const id = Number(row.dataset.dropItem);
      const kind = row.dataset.dropKind as "task" | "idea";
      if (id !== it.id && id !== it.parent_id) return row.closest("[data-beside]") ? { kind, id, beside: true } : { kind, id };
    }
    const tray = el.closest<HTMLElement>("[data-drop-inbox]");
    if (tray) {
      const space = tray.dataset.dropInbox as Space;
      // (Already one of that Inbox's own lines: nothing to do.)
      const home = store.notes.find((n) => n.id === it.note_id);
      if (it.parent_id == null && home && store.inboxIds.has(home.id) && home.space === space) return null;
      return { kind: "inbox", id: 0, space };
    }
    const card = el.closest<HTMLElement>("[data-drop-note]");
    if (card) {
      const id = Number(card.dataset.dropNote);
      if (id !== it.note_id || it.parent_id != null) return { kind: "note", id };
      return null;
    }
    if (el.closest("[data-drop-new]")) return NEW;
    // The board's own empty space (not a note, the Inbox, the hours, a button on it), clear of
    // them by a little: a drop that just misses a note never makes a new one.
    if (el.dataset.dropEmpty != null && !this.atDock && this.clear(x, y)) return NEW_HERE;
    return null;
  }

  /** Nothing to drop on within REACH of the point (four looks around it). */
  private clear(x: number, y: number): boolean {
    for (const [dx, dy] of [[REACH, 0], [-REACH, 0], [0, REACH], [0, -REACH]]) {
      const el = under(x + dx, y + dy);
      if (el?.closest("[data-drop-note], [data-drop-inbox], [data-drop-none]")) return false;
    }
    return true;
  }

  /** A new target only when it is another one: every line and note on the board looks at it, so
   * the same target given again as a new object would have all of them looked at again. */
  private setTarget(t: DropTarget | null) {
    const c = this.target;
    if (c === t || (c && t && c.kind === t.kind && c.id === t.id && c.beside === t.beside && c.space === t.space && c.spot === t.spot && c.day === t.day && c.hm === t.hm && c.mark === t.mark)) return;
    this.target = t;
  }

  /** The page moved under a still pointer (the ruler opening or folding): look again at what
   * is under it. */
  recheck() {
    if (this.item && this.time == null) this.setTarget(this.findTarget(this.x, this.y));
  }

  // What is under the pointer is looked at once a frame, however many moves came in it. And at
  // the frame's start, before any of the frame's changes (the slip's place, its side and width,
  // the lines and notes showing the drop): the page is then as the last frame drew it, and the
  // look costs nothing to work out. Looked at after the changes, it worked their style out once
  // for the look and again for the frame (smoothness S10). So a move only notes where the pointer
  // is; the frame's step looks, then moves the slip.
  /** The frame's step to come: the pointer's place and speed, and whether to look under it. */
  private pend: { x: number; y: number; vx: number; look: boolean } | null = null;
  private aimFrame = 0;
  private aim(x: number, y: number, vx: number | null, look = true) {
    const p = this.pend;
    this.pend = { x, y, vx: vx ?? p?.vx ?? 0, look: look || !!p?.look };
    // (The edge's scrolling: the slip stays where it is, only the look again.)
    if (vx == null && !p) this.pend.vx = Number.NaN;
    if (!this.aimFrame) this.aimFrame = requestAnimationFrame(() => this.hit());
  }
  /** The frame's step now (one still to come is done at once): looks under the pointer, then
   * moves the slip there. `look` false: the slip only (the carry called off). */
  private hit(look = true) {
    if (this.aimFrame) cancelAnimationFrame(this.aimFrame);
    this.aimFrame = 0;
    const p = this.pend;
    this.pend = null;
    if (!p || !this.item) return;
    // Looks first... (Over the ruler, the ruler decides: it set `time` on the same move.)
    const t = look && p.look && this.time == null ? this.findTarget(p.x, p.y) : undefined;
    // ...then changes.
    if (!Number.isNaN(p.vx)) this.place(p.x, p.y, p.vx);
    if (this.time != null) this.setTarget(null);
    else if (t !== undefined) this.setTarget(t);
  }
  private unaim() {
    if (this.aimFrame) cancelAnimationFrame(this.aimFrame);
    this.aimFrame = 0;
    this.pend = null;
  }
  /** The panel's edges for the carry going on, as the slip is placed (`press`). */
  private rightEdge = 0;
  private leftEdge = 0;
  /** The slip at the pointer: its place, its tilt from the pointer's speed, its side and width. */
  private place(x: number, y: number, vx: number) {
    this.tilt += (-2 + Math.max(-4, Math.min(4, vx * 6)) - this.tilt) * 0.3;
    this.x = x;
    this.y = y;
    // (By the width its words need: narrowed to fit (`fit`), it would never change sides.)
    const full = this.slip?.full ?? this.slip?.w ?? 0;
    const left = slipOnLeft(x, full, this.rightEdge, this.leftSide);
    if (left !== this.leftSide) this.leftSide = left;
    const fit = slipFit(x, full, left, this.leftEdge, this.rightEdge);
    if (fit !== this.fit) this.fit = fit;
  }

  /** Called on pointerdown on a line's text; the carry starts after a few pixels. */
  press(e: PointerEvent, it: Item) {
    if (e.button !== 0) return;
    const sx = e.clientX;
    const sy = e.clientY;
    let started = false;
    let lastX = sx;
    let lastT = performance.now();
    // The very first move skips the hit test (see below); a carry that ends right there (a
    // quick flick, all of it in one frame) works it out on the drop instead.
    let skipped = false;
    // Near the board's top or bottom edge, it scrolls (to a note far down, to the "+ New note"
    // card at the end), except on or near the hours, which stay put under the slip. (Only once
    // the slip has been away from both edges: a line picked up near one doesn't set it going.)
    // (A line picked up in the Inbox at the board's top that stays: the board under it.)
    const from = e.target as HTMLElement | null;
    const words = from?.closest?.("[data-drop-of]")?.querySelector<HTMLElement>(".text") ?? null;
    // (On a Wall, its stage: near its edges the view pans, as the board would scroll.)
    const board = from?.closest<HTMLElement>("[data-carry-scroll]") ?? (wallUi.shows ? document.querySelector<HTMLElement>(`[data-wall][data-carry-scroll]${LIVE}`) : null) ?? from?.closest("[data-board-col]")?.querySelector<HTMLElement>("[data-carry-scroll]") ?? null;
    const onWall = !!board?.hasAttribute("data-wall");
    let scrollTimer: ReturnType<typeof setInterval> | null = null;
    /** The hand shown for the carry (lib/dragHand), let go as it ends. */
    let letHandGo: (() => void) | null = null;
    const handBack = () => {
      letHandGo?.();
      letHandGo = null;
    };
    /** The Inbox strips (one or two), found once for the carry: never a look through the whole
     * page on each step of the edge's scrolling (app audit speed M2). */
    let strips: HTMLElement[] | null = null;
    const stripsNow = () => (strips?.every((el) => el.isConnected) ? strips : (strips = [...document.querySelectorAll<HTMLElement>("[data-inbox-strip]")]));
    let armed = false;
    const edgeScroll = () => {
      if (!board) return;
      if (onWall) {
        // (Its camera moves, the line staying under the pointer; looked at again where it is.)
        const p = edgePan({ x: this.x, y: this.y }, board.getBoundingClientRect());
        if (!p.x && !p.y) armed = true;
        if ((!p.x && !p.y) || !armed || !wallUi.hands) return;
        wallUi.hands.pan(p.x, p.y);
        this.aim(this.pend?.x ?? this.x, this.pend?.y ?? this.y, null);
        return;
      }
      const dy = edgeStep(this.y, board.getBoundingClientRect(), EDGE, { overHour: this.time != null, atDock: this.atDock, dockTop: this.dockTop, overInbox: overInbox(stripsNow(), this.x, this.y) });
      if (!dy) armed = true;
      if (!dy || !armed) return;
      const was = board.scrollTop;
      board.scrollTop = was + Math.max(-12, Math.min(12, dy));
      if (board.scrollTop !== was) this.aim(this.pend?.x ?? this.x, this.pend?.y ?? this.y, null);
    };
    const move = (ev: PointerEvent) => {
      let first = false;
      if (!started) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
        started = true;
        first = true;
        this.item = it;
        // (The panel's own right edge: past it, the slip would hang over the window's margin.)
        const shell = document.querySelector(".shell")?.getBoundingClientRect();
        this.rightEdge = shell?.right ?? window.innerWidth;
        this.leftEdge = shell?.left ?? 0;
        this.edges = { left: this.leftEdge, right: this.rightEdge };
        if (board) scrollTimer = setInterval(edgeScroll, 16);
        // The grabbing hand (lib/dragHand) and the cleared selection come a frame later: the
        // selection cleared makes the browser restyle the page, which would land in the same frame
        // as the ruler opening.
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            // (By its id: `item` is the state's own copy of the line, never `it` itself.)
            if (this.item?.id !== it.id || letHandGo) return;
            letHandGo = holdHand();
            window.getSelection()?.removeAllRanges();
          }),
        );
      }
      const now = performance.now();
      const vx = (ev.clientX - lastX) / Math.max(1, now - lastT);
      lastX = ev.clientX;
      lastT = now;
      // Over the ruler, the ruler decides (it sets `time`); elsewhere, notes and lines, looked at
      // with the frame (`aim`). (Not on the very first move: still on its own line, and asking
      // would force the whole page's style to be worked out twice in the frame the ruler opens.
      // The slip is placed at once then: it comes in where the pointer is.)
      if (first) {
        this.unaim();
        this.place(ev.clientX, ev.clientY, vx);
        this.setTarget(null);
      } else this.aim(ev.clientX, ev.clientY, vx, this.time == null);
      skipped = first && this.time == null;
    };
    const stop = () => {
      if (scrollTimer) clearInterval(scrollTimer);
      scrollTimer = null;
      this.atDock = false;
      this.dockTop = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      this.fit = null;
      handBack();
    };
    // Esc calls the carry off: nothing changes, the ruler folds and the slip goes back to its
    // line (which shows again as it lands).
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !started) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      callOff();
      // (Its release, still to come, ends the carry too: `carryEnded`.)
      window.addEventListener("pointerup", () => (this.carryEnded = performance.now()), { once: true, capture: true });
    };
    // The system took the pointer (a pen or touch gesture, Windows taking it mid-carry): called
    // off the same way, never dropped on whatever was last under it.
    const cancel = () => {
      if (started) callOff();
      else stop();
    };
    const callOff = () => {
      stop();
      // (The slip where the pointer last was, nothing looked at: it goes back from there.)
      this.hit(false);
      this.away = [...this.away, it.id];
      const over = this.time != null;
      this.backs = [...this.backs, { key: ++landed, id: it.id, text: it.text, idea: it.kind === "idea", from: over ? { x: this.x + this.liftX, y: this.y - HOURS_LIFT.y } : { x: this.slipX(this.x), y: this.y }, tilt: this.tilt, cap: over ? this.cap : null }];
      this.item = null;
      this.leftSide = false;
      this.target = null;
      this.time = null;
      this.timeAt = null;
    };
    const up = async () => {
      stop();
      if (!started) return;
      this.carryEnded = performance.now();
      this.hit();
      if (skipped && this.time == null) this.target = this.findTarget(this.x, this.y);
      const t = this.target;
      const time = this.time;
      const to = this.timeAt;
      const from = time != null ? { x: this.x + this.liftX, y: this.y - HOURS_LIFT.y } : { x: this.slipX(this.x), y: this.y };
      // (The dashed card, read before it goes: the slip lands on it, when it is in sight on the
      // board.)
      const spot = t?.kind === "new" && !t.spot ? document.querySelector("[data-drop-new]")?.getBoundingClientRect() : null;
      // (Dropped on the board's empty space: the new note goes there, the board's own point.)
      const here = t?.kind === "new" && t.spot ? (store.board?.point({ x: this.x, y: this.y }) ?? null) : null;
      const area = board?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
      const seen = !!spot && spot.width > 0 && spot.top + 24 > area.top && spot.top + 24 < area.bottom;
      this.item = null;
      this.leftSide = false;
      this.target = null;
      this.time = null;
      this.timeAt = null;
      if (time != null) {
        // Dropped on an hour: the slip shrinks into its dot, the line gets the time.
        if (to) this.landings = [...this.landings, { key: ++landed, kind: "hour", text: it.text, idea: it.kind === "idea", from, to, tilt: this.tilt, size: this.slip }];
        await store.setDue(it, time);
        return;
      }
      if (!t) return;
      if (t.kind === "day") {
        // On a Calendar day: the slip waits there, the When card asks (CalendarDrop).
        // (Whole inside the panel: a slip on the pointer's left may hang past its left edge, a
        // long one on its right past its right edge. Waiting, it keeps its width: narrowed to
        // its room, it stays so, where it was.)
        const size = this.slip;
        const x = heldX(from.x, size?.w ?? 160, this.leftEdge, this.rightEdge);
        this.held = { key: ++landed, it, day: t.day!, hm: t.hm!, x, y: from.y, tilt: this.tilt, size, from: words };
        return;
      }
      if (t.kind === "new") {
        // The slip settles onto the dashed card's top, where the new note's words will be, as
        // the note grows in there; and once the note is there, onto the note itself, wherever the
        // board puts it (the line leaving its place can move the notes: an unfolded Inbox
        // getting shorter, the note above it in its column).
        const made = { id: 0 };
        if (here) {
          // Onto the new note's title, where it appears under the pointer (then wherever it goes).
          const h = this.slip?.h ?? 34;
          const follow = () => {
            const r = made.id ? document.querySelector(liveNote(made.id))?.getBoundingClientRect() : null;
            return r?.width ? { x: r.left + 12 + Math.min(this.slip?.w ?? 160, r.width - 24) / 2, y: r.top + 10 + h / 2 } : null;
          };
          this.landings = [...this.landings, { key: ++landed, kind: "new", text: it.text, idea: it.kind === "idea", from, to: { x: from.x + 14 + (this.slip?.w ?? 160) / 2, y: from.y + 10 + h / 2 }, tilt: this.tilt, size: this.slip, scale: 0.94, follow }];
        } else if (spot && seen) {
          const w = Math.min(this.slip?.w ?? 160, spot.width - 24);
          const h = this.slip?.h ?? 34;
          const to = { x: spot.left + 12 + w / 2, y: spot.top + 10 + h / 2 };
          const follow = () => {
            const r = made.id ? document.querySelector(liveNote(made.id))?.getBoundingClientRect() : null;
            return r?.width ? { x: r.left + 12 + Math.min(this.slip?.w ?? w, r.width - 24) / 2, y: r.top + 10 + h / 2 } : null;
          };
          this.landings = [...this.landings, { key: ++landed, kind: "new", text: it.text, idea: it.kind === "idea", from, to, tilt: this.tilt, size: this.slip, scale: 0.94, follow }];
        }
        const space = spaceForLine(store.view, store.noteOf(it)?.space, store.space);
        const n = await store.noteFromLine(it, space, here);
        if (n) made.id = n.id;
        // (At the spot dropped on, it is in sight: the board keeps it so as it glides up.)
        if (here) return;
        // Out of sight, or partly (dropped on empty space higher up a long board, a card at the
        // window's foot): it comes into view, as little as it takes, clear of the note sizes and
        // the toast at the foot.
        if (n) requestAnimationFrame(() => requestAnimationFrame(() => bringIntoView(n.id)));
        return;
      }
      if (t.kind === "note") await store.moveItem(it, { noteId: t.id, parentId: null });
      else if (t.kind === "inbox") await store.moveItem(it, { noteId: await store.inboxId(t.space ?? store.space), parentId: null });
      else {
        const parent = store.items.find((x) => x.id === t.id);
        if (parent) await store.moveItem(it, { noteId: parent.note_id, parentId: parent.id, kind: "task" });
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  }
}

/** The pointer is over an Inbox strip (where it is, whatever it would drop: a line carried back
 * over its own Inbox drops nothing there, and must not scroll the board either). At the board's
 * top that stays, its foot (INBOX_EDGE) is the board's edge too: with the strip just under it,
 * that is where a line carried up scrolls the notes (from anywhere above, too). */
function overInbox(strips: HTMLElement[], x: number, y: number): boolean {
  return strips.some((el) => {
    const r = el.getBoundingClientRect();
    const foot = el.closest(".top") ? INBOX_EDGE : 0;
    return within({ left: r.left, top: r.top, right: r.right, bottom: r.bottom - foot }, x, y);
  });
}
/** How much of the Inbox's foot, at the board's top that stays, scrolls a carried line up. */
const INBOX_EDGE = 14;

/** A new note made from a line comes into view on the board, as little as it takes: clear of
 * the board's top (and its fade, under a top that stays), and of the note sizes (FOOT) and the
 * toast at its foot. */
function bringIntoView(id: number) {
  const el = document.querySelector<HTMLElement>(liveNote(id));
  const board = el?.closest<HTMLElement>("[data-carry-scroll]");
  if (!el || !board) return;
  const r = el.getBoundingClientRect();
  const b = board.getBoundingClientRect();
  const toast = document.querySelector(".toast")?.getBoundingClientRect();
  const foot = Math.min(b.bottom - FOOT, toast?.height ? toast.top - 10 : Infinity);
  const top = b.top + topRoom(board, 8);
  let dy = 0;
  if (r.top < top) dy = r.top - top;
  else if (r.bottom > foot) dy = Math.min(r.bottom - foot, r.top - top);
  if (Math.abs(dy) >= 1) board.scrollBy({ top: dy, behavior: reduced() ? "auto" : "smooth" });
}

/** A new note: on the dashed card (at the end of the board), or on the board's empty space (there). */
const NEW: DropTarget = { kind: "new", id: 0 };
const NEW_HERE: DropTarget = { kind: "new", id: 0, spot: true };
/** How far round a drop on the board's empty space must be clear of notes, the Inbox and the hours. */
const REACH = 14;
/** How near the board's top or bottom edge a carried line scrolls it. */
const EDGE = 48;

export const itemDrag = new ItemDrag();
