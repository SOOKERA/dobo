// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What the vault's refusals say (vault.rs, kinds.rs, calc.rs, export.rs answer a code; never an
// error). `names` is what the words name. Their French is in i18n/fr-vault-words.ts.
import { REFUSAL_WORDS } from "./filesPlaceWords";
import { t, type Key } from "./i18n.svelte";
import { NAME_MAX } from "./places";
import type { VaultWhy } from "./types";

/** Every code a refusal has ("figures": a number typed with more than can be kept, cells.ts). */
export type RefusalWhy = VaultWhy | "stale" | "too-big" | "figures";

/** A refusal, as an answer holds it. */
export interface VaultRefusal {
  why: RefusalWhy;
  names: string[];
}

const WORDS = {
  restored: "A backup was just put back: nothing was changed.",
  gone: "That isn’t there any more.",
  inbox: "The Inbox can’t do that.",
  newer: "That was made by a newer Dobo: this one leaves it as it is.",
  folder: "That can’t go there.",
  away: "Put it back first.",
  limit: "That’s too long for Dobo.",
  stale: "That page changed meanwhile. Try again.",
  "too-big": "This page is too big to save. Move some of it to another note.",
  figures: "Too many figures: keep it as text.",
  full: REFUSAL_WORDS.full,
  "not-writable": REFUSAL_WORDS["not-writable"],
} as const satisfies Partial<Record<RefusalWhy, Key>>;

/** A value that isn't of its detail's type, by that type. */
const NOT_A: Readonly<Record<string, Key>> = {
  number: "That isn’t a number.",
  date: "That isn’t a date.",
  text: "That isn’t text.",
  choice: "That isn’t one of the choices.",
  tick: "That isn’t a tick.",
  web: "That isn’t a web address.",
  link: "That isn’t the right kind of link.",
  back: "That isn’t the right kind of link.",
};
/** The same for a part of a calculation, named. */
const PART_NOT_A: Readonly<Record<string, Key>> = {
  number: "“{a}” isn’t a number.",
  date: "“{a}” isn’t a date.",
  text: "“{a}” isn’t text.",
};

/** A refusal in words, in the language shown. "" for the two a person never causes (an id that
 * isn't one, a command not made yet): a fault of Dobo's, noted in the console. */
export function vaultWords({ why, names }: VaultRefusal): string {
  const [a = "", b = ""] = names;
  switch (why) {
    case "name":
      if (!a.trim()) return t("It needs a name.");
      return [...a].length > NAME_MAX ? t("A name can have at most 80 characters.") : t("There’s already one called “{a}”.", { a });
    case "round":
      return t("This would go round in circles: {way}.", { way: names.join(" → ") });
    case "unread":
      return a ? t("Dobo doesn’t understand “{a}”.", { a }) : t("Dobo doesn’t understand that calculation.");
    case "type":
      return b && PART_NOT_A[a] ? t(PART_NOT_A[a], { a: b }) : t(NOT_A[a] ?? "That can’t go in this detail.");
    case "id":
    case "not-yet":
      console.error(`the vault refused: ${why}`, names);
      return "";
    default:
      return t(WORDS[why]);
  }
}
