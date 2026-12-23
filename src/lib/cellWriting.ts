// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A detail being written in (components/kinds/CellEdit.svelte), what isn't its drawing: what was typed and
// couldn't be kept, a choice's list as it is typed in, the things a link may name.
import { choiceNamed, choicesIn, type Choice } from "./cells";
import { change, changeFrom, fieldById, kindOfRef, newHex } from "./kinds.svelte";
import { answers, besides, makesWhere, type LinkAsk } from "./links.svelte";
import { store } from "./store.svelte";
import type { Cell, Ref, ThingField } from "./types";

/** How a field was left: what the list or the page does next (the line under, the next column, the cell
 * with the keyboard, nothing). */
export type Left = "enter" | "tab" | "back-tab" | "esc" | "away";

// ---- Typed, and not kept ----
// ("about 300" in a number, then a click on another cell: it is there when that field opens again, until
// it is put right, or left with Esc.)
const typed = new Map<string, string>();
const keyOf = (of: Ref, field: string): string => {
  const at = store.thingOf(of)?.address;
  return `${at ?? JSON.stringify(of)} ${field}`;
};
export const typedBefore = (of: Ref, field: string): string | undefined => typed.get(keyOf(of, field));
export function keepTyped(of: Ref, field: string, words: string | null): void {
  if (words == null) typed.delete(keyOf(of, field));
  else typed.set(keyOf(of, field), words);
}

// ---- A choice ----

/** One line of a choice's list: one of them, one to make, or nothing at all. */
export type PickLine = { pick: Choice } | { make: string } | { empty: true };
/** What the list shows for what is typed, and the line Enter takes. `same`: nothing typed yet (the field
 * says what is there): all of them. */
export function picksFor(f: Pick<ThingField, "options">, cell: Cell | null | undefined, words: string, same: boolean): { lines: PickLine[]; at: number } {
  const all = f.options.choices ?? [];
  const now = choicesIn(f, cell)[0];
  const said = words.trim();
  if (same || !said) {
    const lines: PickLine[] = all.map((pick) => ({ pick }));
    if (now) lines.push({ empty: true });
    // (Emptied by hand: that is what Enter keeps.)
    return { lines, at: !same && now ? lines.length - 1 : Math.max(0, now ? all.indexOf(now) : 0) };
  }
  const found = all.map((pick) => ({ pick, rank: answers(said, pick.name) })).filter((x) => x.rank >= 0);
  const lines: PickLine[] = found.map(({ pick }) => ({ pick }));
  if (!choiceNamed(f, said)) lines.push({ make: said });
  const best = found.length ? found.reduce((a, b, i) => (b.rank < found[a].rank ? i : a), 0) : 0;
  return { lines, at: best };
}

/** A choice made and picked, one step: the detail gains it, for every thing of its kind. (Added to those there
 * by its turn: another made a moment before stays; one of that name made meanwhile is the one picked.) */
export async function makeChoice(of: Ref, f: ThingField, name: string): Promise<boolean> {
  const id = newHex(4);
  return changeFrom("Detail changed", () => {
    const now = fieldById(f.id) ?? f;
    const had = choiceNamed(now, name);
    if (had) return [{ do: "cell", of, field: f.id, cell: had.id }];
    const choices = [...(now.options.choices ?? []), { id, name: name.trim() }];
    return [
      { do: "field_set", id: f.id, options: { ...now.options, choices } },
      { do: "cell", of, field: f.id, cell: id },
    ];
  });
}

// ---- A link ----

/** The kind a link detail names, or its other side shows (null: anything). */
export function kindLinked(f: ThingField): string | null {
  if (f.type === "back") return (f.options.of != null && fieldById(f.options.of)?.kind) || null;
  return f.options.to ?? null;
}
/** Several may be named: the other side of a link always can. */
export const linksMany = (f: ThingField): boolean => f.type === "back" || !!f.options.many;
/** The kind it names was removed: nothing more to link, nothing to make; what it names shows still, and can
 * be taken off. */
export const linkedGone = (f: ThingField): boolean => {
  const kind = kindLinked(f);
  return kind != null && store.kindById(kind)?.gone_at !== null;
};

/** Where a thing made for a link goes: on its kind's board, else beside the one it is linked from. */
const beside = (of: Ref, kind: string | null): Ref => {
  const board = kind == null ? null : (store.kindById(kind)?.place_id ?? null);
  return board != null && store.boardSpaces.has(board) ? { place: board } : of;
};
/** The picker for a link detail: the things of its kind, or one made of that name, on that kind's board, and
 * linked (`not`: those named already, kept with it). `pick`: its choice among those there. */
export function linkAskFor(of: Ref, f: ThingField, o: { at: { x: number; y: number }; now: string | null; typed?: string; not?: readonly string[]; pick: (address: string | null) => void }): LinkAsk {
  const kind = kindLinked(f);
  const gone = linkedGone(f);
  return {
    at: o.at,
    label: f.name,
    now: o.now,
    typed: o.typed,
    not: of,
    among: (l) => {
      if (gone || (kind != null && kindOfRef(l.ref)?.id !== kind)) return false;
      const at = store.thingOf(l.ref)?.address;
      return at == null || !o.not?.includes(at);
    },
    ...(gone ? {} : { make: async (name: string) => (await makeLinked(of, f, name, o.not ?? []), null), makeWhere: makesWhere(beside(of, kind)) }),
    pick: o.pick,
  };
}
/** A link detail's whole list, kept. */
export const setLinks = (of: Ref, field: string, to: readonly string[]): Promise<boolean> => change("Detail changed", [{ do: "cell", of, field, cell: to.length ? [...to] : null }]);
/** A thing made of that name for a link, told what it is and linked after `others`: one step, or nothing of it
 * (refused, and said). */
export async function makeLinked(of: Ref, f: ThingField, name: string, others: readonly string[]): Promise<boolean> {
  const kind = kindLinked(f);
  const link = async (note: number) => {
    const address = await store.addressOf({ note });
    if (address == null) return { ok: false as const, why: "gone" as const, names: [] };
    return store.backend.vaultWrite([...(kind != null ? [{ do: "give" as const, of: { address }, kind }] : []), { do: "cell", of, field: f.id, cell: [...others, address] }]);
  };
  return !!(await store.newWith(name, besides(beside(of, kind)), (n) => [{ change: () => link(n.id) }], "Detail changed"));
}
