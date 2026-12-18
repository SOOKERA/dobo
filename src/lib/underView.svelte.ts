// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The board and the header while a view hides them whole (Settings, Tidy, the Archive, Report a
// problem, What's new: a sheet over all of it; not the picture viewer, which lets a little of it
// through, nor a veiled dialog). A new width of the window (Settings › Window › Width, a floating
// window resized) laid every note out again at each step under a sheet nobody sees through: 95 to
// 160 ms frames on a slow computer, in Settings' own moves. Hidden, they keep the layout they have
// and owe one round (`Owed`): done once in a calm moment, or just as the view starts to go, so the
// first frame that shows them is right. Nothing glides then: it was never seen where it was.
import { calmMoment } from "./calm";

export const underView = $state({
  /** Hidden whole under a view (App sets it, in the update that opens or closes one). */
  hidden: false,
});

/** One round owed by something hidden: `run` does it, once. */
export class Owed {
  #on = false;
  #waiting = false;
  #gone = false;
  #run: () => void;
  #calm: typeof calmMoment;
  constructor(run: () => void, calm: typeof calmMoment = calmMoment) {
    this.#run = run;
    this.#calm = calm;
  }
  get on() {
    return this.#on;
  }
  /** Owed from now on: in a calm moment, unless it is paid before. */
  add() {
    this.#on = true;
    if (this.#waiting) return;
    this.#waiting = true;
    void this.#calm(() => this.#gone || !this.#on).then(() => {
      this.#waiting = false;
      if (!this.#gone) this.pay();
    });
  }
  /** Paid now, if it is owed. */
  pay() {
    if (!this.#on) return;
    this.#on = false;
    this.#run();
  }
  /** No longer owed (done another way). */
  drop() {
    this.#on = false;
  }
  /** Its owner has gone. */
  end() {
    this.#gone = true;
    this.#on = false;
  }
}
