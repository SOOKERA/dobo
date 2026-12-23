// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A group of controls easing to its new width as its parts change (the board's corner: A A A, or
// the Wall's zoom, or neither): from the width it was last laid out at (a size observer's, never
// a layout asked of the page before the change: W4), to the one it has now. Changed again while
// it eases (a window resized across the narrow width with the Wall up), it eases on from where it
// is drawn then, the first ease let go: never from the width before the first change, and the
// first ease's end never writes its own width over the second's (W4 fix round, audit L4).

/** What it needs of the group (an element; a stand-in in tests). */
export interface EaseGroup {
  readonly offsetWidth: number;
  readonly classList: { add(c: string): void; remove(c: string): void };
  animate(frames: Keyframe[], o: KeyframeAnimationOptions): { finished: Promise<unknown>; cancel(): void };
}

export class WidthEase {
  /** The width it eases from next: the last one laid out while it wasn't easing. */
  was = 0;
  private run: { finished: Promise<unknown>; cancel(): void } | null = null;

  /** Easing now (its observer's widths are its ease's, not a new start). */
  get easing(): boolean {
    return this.run != null;
  }
  /** Its size observer's width. */
  observed(width: number) {
    if (!this.run) this.was = width;
  }
  /** Its parts changed: ease from where it is to its width now. `drawn`: its width as drawn this
   * moment (read only while an ease runs: the animated one). `animate` false (reduced motion):
   * the new width at once. */
  change(g: EaseGroup, drawn: () => number, o: { duration: number; easing: string; animate?: boolean }) {
    let from = this.was;
    const running = this.run;
    if (running) {
      from = drawn();
      this.run = null;
      running.cancel();
    }
    if (o.animate === false) {
      // (Its observer says its new width; nothing laid out here.)
      g.classList.remove("easing");
      return;
    }
    const w = g.offsetWidth;
    if (!from || Math.abs(w - from) < 1) {
      g.classList.remove("easing");
      this.was = w;
      return;
    }
    g.classList.add("easing");
    const a = g.animate([{ width: `${from}px` }, { width: `${w}px` }], { duration: o.duration, easing: o.easing });
    this.run = a;
    const done = () => {
      // (Let go for a newer one: that one's now.)
      if (this.run !== a) return;
      this.run = null;
      g.classList.remove("easing");
      this.was = w;
    };
    void a.finished.then(done, done);
  }
}
