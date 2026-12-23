// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The notes' code of Dobo 1.5.3, 1.5.4 and 1.6.0 as it was released, for the tests of going back
// (vault_back.rs): taken from git, comments and tests left out, `crate::` pointed at that version's own
// files, nothing else changed. 1.5.5's to 1.5.7's is 1.5.4's to the letter, 1.6.0's adds a card's colour
// (`notes.ground`), 1.6.1's is 1.6.0's to the letter, and all share places.rs, wall.rs and what is used of look.rs: this stops when that
// isn't so.
//   node src-tauri/src/vault_back/take.mjs           writes the files
//   node src-tauri/src/vault_back/take.mjs --check   says whether they are as git has them
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const VERSIONS = { "1.5.3": "a1a95d3", "1.5.4": "477aa69", "1.5.5": "172d1d7", "1.5.6": "2d658b7", "1.5.7": "21aef22", "1.6.0": "159dc16", "1.6.1": "4423f57" };
/** That version's own files: anything else a file names is today's (dates, repeats, pictures' names). */
const OWN = "db|things|places|wall|look|reminders|backup";

const git = (version, file) => execFileSync("git", ["show", `${VERSIONS[version]}:src-tauri/src/${file}.rs`], { cwd: here, encoding: "utf8", maxBuffer: 1 << 26 });

/** A file's code: up to its tests, the lines of comment left out. */
function code(version, file) {
  const s = git(version, file).replaceAll("\r\n", "\n");
  return s
    .split("\n#[cfg(test)]\nmod tests {\n")[0]
    .split("\n")
    .filter((l) => !/^\s*\/\//.test(l))
    .join("\n");
}

const pointed = (version, s) =>
  s
    .replace(new RegExp(`\\bcrate::(${OWN})\\b`, "g"), "super::$1")
    .replace(/\bcrate::(keep_inboxes|ensure_inbox)\b/g, "super::app::$1")
    .replaceAll('env!("CARGO_PKG_VERSION")', `"${version}"`);

/** The pieces named, each whole with its attributes, in the order they are in the file. */
function pieces(version, file, names) {
  const s = code(version, file);
  const found = names.map((name) => {
    const start = new RegExp(`^(?:#\\[.*\\]\\n)*(?:pub(?:\\(crate\\))? )?(?:fn|const|type|struct|enum) ${name}\\b`, "m").exec(s) ?? new RegExp(`^impl ${name.replace("impl ", "")} \\{`, "m").exec(s);
    if (!start) throw new Error(`${version} ${file}.rs has no ${name}`);
    const rest = s.slice(start.index);
    const flat = /^(?:#\[.*\]\n)*(?:pub(?:\(crate\))? )?(?:const|type) (?!fn)/.test(rest);
    const end = flat ? /;\n/.exec(rest) : /^\}\n/m.exec(rest);
    return [start.index, rest.slice(0, end.index + end[0].length).replace(/^#\[tauri::command.*\]\n/m, "").replace(/^(fn|const|type|struct|enum) /m, "pub $1 ")];
  });
  return found.sort((a, b) => a[0] - b[0]).map((f) => f[1]).join("\n");
}

const header = (version, file, what) => `// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Dobo ${version}'s own ${file}.rs${what}: taken from git by take.mjs, never edited by hand.

`;

const whole = (version, file) => pointed(version, code(version, file).replace(/^\n+/, ""));
const some = (version, file, uses, names) => `${uses}\n\n${pointed(version, pieces(version, file, names))}`;

const APP = ["ensure_inbox", "keep_inboxes", "save_note", "remove_note", "new_note", "put_back", "first_setup", "drop_stand_in", "file_key", "unused_files", "used_files", "purge_at_start", "purge_in"];
const APP_TRASH = ["trash_in", "Trashed", "untrash_in"];
const REMINDERS = ["MIN", "Rhythm", "impl Rhythm", "rhythm_of", "Ring", "slots"];
const BACKUP = [
  "open_checked_within", "Rows", "pinned_ok", "WALL_ROWS_MAX", "WALL_ROWS_ALL_MAX", "WallTable", "WALL_TABLES", "wall_table_ok", "PLACES_MAX",
  "put_back_notes", "put_ready", "prepared", "strip_foreign_schema", "sequences", "keep_given", "keep_local", "keep_shown", "keep_today", "LOCAL_SETTINGS", "SHOWN_ONCE",
  "repoint_moved", "repoint_previews", "repoint_pictures", "repoint_wall_pictures", "repoint_backgrounds", "copy_here",
  "OPENED_BY", "FAILED_ERROR", "NOTICE", "NOTICE_AT", "NOTICE_FILE",
];
const LOOK = ["LOOK_VERSION", "SOFT_DOTS", "hex_to_rgb", "migrate", "PICTURE_KEYS", "prune_board_looks", "prune_board_steps", "PICTURE_PATH_MAX", "in_backgrounds", "picture_name", "raw_setting", "background_pictures"];

const own = (v) => {
  const trash = v !== "1.5.3";
  const files = {
    db: ["", whole(v, "db")],
    app: [" (lib.rs: what its commands and its start do)", some(v, "lib", `use super::{db, look${trash ? ", things" : ""}, wall};\nuse super::db::{Item, Note, Picture};\nuse crate::{recovery, thumbs};\nuse rusqlite::Connection;\n\ntype R<T> = Result<T, String>;`, trash ? [...APP, ...APP_TRASH] : APP)],
    reminders: [", the part db.rs uses", some(v, "reminders", "use super::db::{self, Item};\nuse rusqlite::Connection;\nuse serde::{Deserialize, Serialize};", REMINDERS)],
    backup: [", what checks a backup and puts it back", some(v, "backup", "use super::db;\nuse std::path::Path;", trash ? [...BACKUP, "things_ok"] : BACKUP)],
  };
  if (trash) files.things = ["", whole(v, "things")];
  return files;
};
const shared = (v) => ({
  places: ["", whole(v, "places")],
  wall: ["", whole(v, "wall")],
  look: [", what a start does", some(v, "look", "use super::db;\nuse rusqlite::Connection;", LOOK)],
});

/** The same in two versions, but for the version they name. (1.5.5's list of tours shown once has one more.) */
function same(a, b, of) {
  const plain = ([, s]) => s.replace(/"1\.[56]\.\d"/g, "").replace(/(const SHOWN_ONCE: \[&str; )\d\] = \[.*\];/, "$1").replace(/(SHOWN_ONCE\[\d\](, )?)+/g, "");
  for (const file of Object.keys(of(a))) if (plain(of(a)[file]) !== plain(of(b)[file])) throw new Error(`${file}.rs isn't the same in ${a} and ${b}`);
}
for (const v of ["1.5.5", "1.5.6", "1.5.7"]) same("1.5.4", v, own);
same("1.6.0", "1.6.1", own);
for (const v of ["1.5.3", "1.5.5", "1.5.6", "1.5.7", "1.6.0", "1.6.1"]) same("1.5.4", v, shared);

const out = [
  ["v153", own("1.5.3"), "1.5.3"],
  ["v154", own("1.5.4"), "1.5.4"],
  ["v160", own("1.6.0"), "1.6.0"],
  ["all", shared("1.5.4"), "1.5.3 to 1.6.1"],
];
let odd = 0;
for (const [dir, files, versions] of out)
  for (const [file, [what, s]] of Object.entries(files)) {
    const path = join(here, dir, `${file}.rs`);
    const text = `${header(versions, file, what)}${s.trimEnd()}\n`;
    if (process.argv.includes("--check")) {
      if (!existsSync(path) || readFileSync(path, "utf8").replaceAll("\r\n", "\n") !== text) console.error(`Not as git has it: ${dir}/${file}.rs (${++odd})`);
    } else {
      mkdirSync(join(here, dir), { recursive: true });
      writeFileSync(path, text);
    }
  }
process.exitCode = odd ? 1 : 0;
