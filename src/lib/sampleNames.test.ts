// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Guards the sample data, tests, comments and help against names of real people, clients and projects:
// the ones once there must never come back, so they are kept here only as salted hashes.
import { describe, expect, it } from "vitest";

const SALT = "dobo-sample-names";
/** The names, of one to three words, in lower case. */
const NAMES = new Set([
  "06c86de07cbe827d", "194e4dfd108551a6", "271b085941d3e1f8", "4fb8f7ece43e4c01", "5aa4474c5331394b",
  "5bf84dc6ac5223f0", "61eb36b98d1ff394", "635d8d3f5f1dc85d", "6a70eb22a09f3c9b", "708be59ea6a07920",
  "80a5785d40f588c7", "8c66eec78e8c8fce", "8f08494ace6abf12", "9db5bfb5afc191fa", "9e7f69177a867717",
  "b9990a3259750f07", "bbd541b5a60b36f3", "c429dd06dd9c04ab", "c4c6625244786a8b", "c657239b1138c853",
  "c97e74fdacbdae1b", "d7a988bf92f8c5e3", "e186ede1a55f3711", "f3317c58e88b3bd3", "f410fec6fffd85c7",
  "fcd4a9f0fe78bc91",
]);
/** The first word of those of several words (only what follows one is hashed). */
const STARTS = new Set([
  "22ee1fe2a0811b93", "28cf536a7f2f3750", "4dadf679a3f7831c", "554308635ef716e4", "5b7403c12782233a",
  "6dfab5bf92930a06", "85b5449b5f4d3368", "8852ed679a912105", "8e45e8a6911ecc8b", "c9be2f61b0bb0bef",
  "cb1054109dba6a67",
]);
const TEXT = /\.(ts|js|mjs|svelte|rs|json|md|css|html|svg|toml|nsh|nsi|ps1|ya?ml|txt)$/;

describe("the names in the samples", () => {
  it("are invented: none of the real ones is back in a tracked file, nor in a file's name", async () => {
    const fs = await import(/* @vite-ignore */ "node:fs" as string);
    const { createHash } = await import(/* @vite-ignore */ "node:crypto" as string);
    const { execFileSync } = await import(/* @vite-ignore */ "node:child_process" as string);
    let files: string[];
    try {
      files = (execFileSync("git", ["ls-files", "-z"], { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] }) as string).split("\0").filter(Boolean);
    } catch {
      return; // (A copy of the source without git: nothing is tracked.)
    }
    const known = new Map<string, string>();
    const hash = (words: string): string => {
      let h = known.get(words);
      if (h === undefined) known.set(words, (h = createHash("sha256").update(`${SALT} ${words}`).digest("hex").slice(0, 16) as string));
      return h;
    };
    /** The lines of `text` that hold a name (one written over two lines: the first). */
    const found = (text: string): number[] => {
      const words = [...text.normalize("NFC").matchAll(/\p{Lu}?\p{Ll}+|\p{Lu}+(?!\p{Ll})/gu)];
      const low = words.map((m) => m[0].toLowerCase());
      const at = low.flatMap((w, i) => {
        const real = NAMES.has(hash(w)) || (STARTS.has(hash(w)) && [2, 3].some((n) => NAMES.has(hash(low.slice(i, i + n).join(" ")))));
        return real ? [text.slice(0, words[i].index).split("\n").length] : [];
      });
      return [...new Set(at)];
    };
    const back = files.flatMap((f) => [
      ...(found(f).length ? [`${f} (its name)`] : []),
      // (Lock files hold random letters; a file deleted and not yet staged isn't there to read.)
      ...(TEXT.test(f) && !f.endsWith("package-lock.json") && fs.existsSync(f) ? found(fs.readFileSync(f, "utf8")).map((n) => `${f}:${n}`) : []),
    ]);
    expect(back, "a real name is back: write an invented one").toEqual([]);
  }, 30_000);
});
