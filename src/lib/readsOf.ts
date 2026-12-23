// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Tests only: how much some work reads of what it is given. "Quick" said by the clock failed a release's
// checks for nothing on a busy PC; what makes it slow is reading the same thing again and again, and that is
// counted the same whatever else runs.

/** `value` as it is, every read of a part of it counted (all it holds too). */
export function readsOf<T extends object>(value: T): { value: T; reads(): number } {
  let n = 0;
  const seen = new WeakMap<object, object>();
  const wrap = (o: object): object => {
    const had = seen.get(o);
    if (had) return had;
    const p = new Proxy(o, {
      get(at, key) {
        const v = Reflect.get(at, key, at) as unknown;
        if (typeof key === "symbol" || typeof v === "function") return v;
        n++;
        return v && typeof v === "object" ? wrap(v) : v;
      },
    });
    seen.set(o, p);
    return p;
  };
  return { value: wrap(value) as T, reads: () => n };
}
