// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! The keeper of the calculations' results (calc.rs): one thread, woken after any commit to the
//! notes (the writing connection's own hook, so nothing that writes needs to call it), that works
//! out again what the change touched and tells the board (`vault-changed`). Everything again once
//! the board has loaded after a start, and after a restore; and what reads today when the day
//! turns. It also tells the board, and the search, which pages say something else since a rename (said.rs).
//! The notes are held only for a moment each time: what would take longer is worked out
//! beside (calc.rs `everything`). Should Dobo stop in between, the next start works everything
//! out: nothing needs keeping.

use crate::kinds::ResultRow;
use crate::{AppState, calc, clock, db, said, search};
use rusqlite::Connection;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::{Condvar, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

/// What the thread is asked: something was committed; everything is to be worked out again.
#[derive(Default, Clone, Copy, Debug, PartialEq)]
struct Asked {
    commit: bool,
    all: bool,
}

static ASKED: Mutex<Asked> = Mutex::new(Asked { commit: false, all: false });
static WAKE: Condvar = Condvar::new();
/// What the board is given to draw itself after a start before anything is worked out.
const FIRST_PAINT: Duration = Duration::from_secs(1);
/// How often the day is looked at.
const A_MINUTE: Duration = Duration::from_secs(60);

fn ask(f: impl FnOnce(&mut Asked)) {
    f(&mut ASKED.lock().unwrap_or_else(|e| e.into_inner()));
    WAKE.notify_one();
}

/// Everything worked out again soon: the notes were put back from a backup (backup.rs `restore`).
pub fn all_again() {
    ask(|a| a.all = true);
}

/// The board has read the notes (lib.rs `load_all`): the first time, everything is worked out
/// again (an older Dobo may have ticked tasks meanwhile), once the board has drawn itself.
pub fn loaded() {
    static ONCE: std::sync::Once = std::sync::Once::new();
    ONCE.call_once(|| {
        std::thread::spawn(|| {
            std::thread::sleep(FIRST_PAINT);
            all_again();
        });
    });
}

/// The connection that writes: what changes is noted (calc.rs `watch`), and each commit wakes the
/// keeper. Called once, when the notes are open.
pub fn watch(conn: &mut Connection) -> db::Result<()> {
    calc::watch(conn)?;
    said::watch(conn)?;
    on_commit(conn, || ask(|a| a.commit = true))
}

/// `f` after each commit of this connection, whatever writes. (Run inside the commit: `f` may not
/// touch the connection.)
fn on_commit(conn: &mut Connection, f: impl Fn() + Send + 'static) -> db::Result<()> {
    conn.commit_hook(Some(move || {
        f();
        false // (never a rollback)
    }))
    .map_err(db::err)
}

/// After a failure (a disk that doesn't answer, details changed all along), how long before
/// everything is tried again.
const AGAIN: Duration = Duration::from_secs(10);
/// More results than this in one go aren't sent one by one: the lists ask again.
const MANY: usize = 500;

/// More pages than this are read again by the search as it compares itself with the notes.
const A_FEW: usize = 50;

/// `vault-changed`: the results worked out, or everything again (lists ask again); the pages whose words say a
/// renamed thing's new name.
#[derive(Serialize, Clone, Debug, Default, PartialEq)]
struct Said {
    results: Vec<ResultRow>,
    all: bool,
    pages: Vec<said::PageSaid>,
}

/// What was asked, waited for (`most` at most: the day may have turned).
fn next(most: Duration) -> Asked {
    let mut a = ASKED.lock().unwrap_or_else(|e| e.into_inner());
    if *a == Asked::default() {
        a = WAKE.wait_timeout(a, most).unwrap_or_else(|e| e.into_inner()).0;
    }
    std::mem::take(&mut *a)
}

/// What the keeper goes by from one look to the next.
struct Keeper {
    /// The day, and the language numbers and dates are written in among words, of the results.
    day: String,
    french: bool,
    /// Everything is still to be worked out again: from when.
    owed: Option<Instant>,
    /// Results were written that the board hasn't been told of (a run may fail after some).
    untold: bool,
}

impl Keeper {
    fn new(now: i64) -> Keeper {
        Keeper { day: clock::local_date(now), french: crate::i18n::is_fr(), owed: None, untold: false }
    }

    /// One look at what was asked: what the board is to be told, if anything.
    fn look(&mut self, notes: &Mutex<Connection>, file: &Path, asked: Asked, now: i64) -> Option<Said> {
        let (today, french) = (clock::local_date(now), crate::i18n::is_fr());
        let turned = std::mem::replace(&mut self.day, today.clone()) != today;
        let mut all = asked.all || std::mem::replace(&mut self.french, french) != french || self.owed.is_some_and(|t| t <= Instant::now());
        if !(asked.commit || all || turned) {
            return None;
        }
        let pages = {
            let conn = notes.lock().unwrap_or_else(|e| e.into_inner());
            // (After a restore too, as the calculations' `watch`.)
            (if asked.all { said::watch(&conn) } else { Ok(()) }).and_then(|_| said::told(&conn)).unwrap_or_else(|e| {
                eprintln!("The pages that say a new name couldn't be told: {e}");
                vec![]
            })
        };
        let mut told = vec![];
        // (Twice at most: what can't be settled in a moment asks for everything, then for what
        // changed meanwhile.)
        for _ in 0..2 {
            if std::mem::take(&mut all) {
                self.owed = None;
                if let Err(e) = calc::everything_again(notes, file, now, &mut self.untold) {
                    eprintln!("The calculations couldn't be worked out again: {e}");
                    self.owed = Some(Instant::now() + AGAIN);
                }
            }
            let settled = {
                let conn = notes.lock().unwrap_or_else(|e| e.into_inner());
                (if turned && told.is_empty() { calc::day_turned(&conn) } else { Ok(()) }).and_then(|_| calc::settle_soon(&conn, now))
            };
            match settled {
                Ok(Some(results)) => {
                    told = results;
                    break;
                }
                Ok(None) => all = true,
                Err(e) => {
                    eprintln!("The calculations couldn't be worked out: {e}");
                    self.owed.get_or_insert(Instant::now() + AGAIN);
                    break;
                }
            }
        }
        if all {
            self.owed.get_or_insert(Instant::now() + AGAIN);
        }
        if std::mem::take(&mut self.untold) || told.len() > MANY {
            return Some(Said { results: vec![], all: true, pages });
        }
        (!(told.is_empty() && pages.is_empty())).then_some(Said { results: told, all: false, pages })
    }

    /// Pages read again by the search: one by one, or compared whole when they are many.
    fn search(pages: &[said::PageSaid]) {
        if pages.len() > A_FEW { search::reconcile_soon() } else { pages.iter().for_each(|p| search::touch(&p.address)) }
    }

    /// How long to sleep at most: till the day is looked at again, or what is owed is due.
    fn sleep(&self) -> Duration {
        self.owed.map_or(A_MINUTE, |t| t.saturating_duration_since(Instant::now()).clamp(Duration::from_millis(50), A_MINUTE))
    }
}

/// The thread, started once the notes are open (`file`: the notes file).
pub fn start(app: AppHandle, file: PathBuf) {
    std::thread::spawn(move || {
        let mut keeper = Keeper::new(db::now_ms());
        loop {
            let asked = next(keeper.sleep());
            if let Some(said) = keeper.look(&app.state::<AppState>().db, &file, asked, db::now_ms()) {
                Keeper::search(&said.pages);
                let _ = app.emit_to("main", "vault-changed", said);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};

    /// What the board is told: what a tick changed; everything at once after a start, a language,
    /// or a change too big to wait for; what the day changed when it turns; else nothing.
    #[test]
    fn the_board_is_told_what_changed_and_nothing_else() {
        use crate::calc::studio::*;
        let Studio { c, atelier, website, note, .. } = studio();
        calc(&c, "Client.Open", "sum(Projects.open tasks)");
        calc(&c, "Project.Left", "Deadline − today");
        calc(&c, "Project.Says", "words(1.5, \" h\")");
        let notes = Mutex::new(c);
        let file = Path::new(":memory:");
        let mut k = Keeper::new(noon());
        let (commit, all, none) = (Asked { commit: true, all: false }, Asked { commit: false, all: true }, Asked::default());
        let told = |s: Option<Said>| s.map(|s| (s.all, s.results.into_iter().map(|r| (r.address, r.cell)).collect::<Vec<_>>()));
        assert_eq!(k.look(&notes, file, commit, noon()), None);
        assert_eq!(k.look(&notes, file, all, noon()), None, "nothing differs");
        task(&notes.lock().unwrap(), note, "One more", None, false);
        assert_eq!(told(k.look(&notes, file, commit, noon())), Some((false, vec![(atelier, Some(crate::kinds::Cell::Num(3.0)))])));
        assert_eq!(k.look(&notes, file, commit, noon()), None);
        let tomorrow = noon() + crate::things::DAY;
        let (said, results) = told(k.look(&notes, file, none, tomorrow)).unwrap();
        assert_eq!((said, results.len()), (false, 2), "the day turned");
        assert_eq!(k.look(&notes, file, none, tomorrow), None);
        // French: numbers among words are written its way.
        crate::i18n::set("fr");
        assert_eq!(told(k.look(&notes, file, none, tomorrow)), Some((true, vec![])));
        assert_eq!(get(&notes.lock().unwrap(), &website, "Project.Says"), words("1,5 h"));
        crate::i18n::set("en");
        assert_eq!(told(k.look(&notes, file, none, tomorrow)), Some((true, vec![])));
        // A failure is tried again, a little later, and nothing is told wrong meanwhile.
        {
            let c = notes.lock().unwrap();
            task(&c, note, "And one", None, false);
            c.execute_batch("CREATE TEMP TRIGGER broken BEFORE INSERT ON main.results BEGIN SELECT RAISE(ABORT, 'broken'); END").unwrap();
        }
        assert_eq!(k.look(&notes, file, commit, tomorrow), None);
        assert!(k.sleep() <= AGAIN);
        notes.lock().unwrap().execute_batch("DROP TRIGGER temp.broken").unwrap();
        assert_eq!(told(k.look(&notes, file, commit, tomorrow)).map(|t| t.1.len()), Some(1));
        k.owed = Some(Instant::now());
        assert_eq!(k.look(&notes, file, none, tomorrow), None, "all is right by now");
        assert_eq!(k.sleep(), A_MINUTE);
    }

    /// A thing renamed: the board is told which pages say it otherwise, once, and of nothing else.
    #[test]
    fn a_rename_tells_the_pages_that_say_it() {
        let c = db::open(Path::new(":memory:")).unwrap();
        said::watch(&c).unwrap();
        let [reading, other, dune] = ["Reading", "Other", "Dune"].map(|t| db::create_note(&c, t, "work", "soft", "Butter").unwrap());
        let crate::vault::Answer::Yes { it, .. } = crate::vault::address_for(&c, &crate::vault::Ref::Note(dune.id)).unwrap() else { panic!() };
        let doc = |to: &str| serde_json::json!({ "format": 1, "type": "doc", "content": [{ "type": "paragraph", "attrs": { "id": "a" }, "content": [{ "type": "text", "text": "Like " }, { "type": "thing", "attrs": { "to": to, "name": "Dune" } }] }] }).to_string();
        for (n, d) in [(&reading, doc(&it.thing.address)), (&other, doc("nobody"))] {
            crate::pages::save(&c, n.id, 0, &d, 5).unwrap();
        }
        let notes = Mutex::new(c);
        let mut k = Keeper::new(1_800_000_000_000);
        let look = |k: &mut Keeper| k.look(&notes, Path::new(":memory:"), Asked { commit: true, all: false }, 1_800_000_000_000);
        assert_eq!(look(&mut k), None);
        db::update_note(&notes.lock().unwrap(), &db::Note { title: "Sand".into(), ..dune }).unwrap();
        let told = look(&mut k).unwrap();
        assert_eq!((told.results.len(), told.all), (0, false));
        assert_eq!(told.pages.iter().map(|p| (p.rev, p.summary.as_str(), p.holds)).collect::<Vec<_>>(), [(1, "Like Sand", 2)]);
        assert_eq!(look(&mut k), None, "once");
    }

    /// Any commit wakes it, whatever writes and however (a lone statement, a transaction, a
    /// savepoint), once each; reading, or a change taken back, doesn't.
    #[test]
    fn each_commit_asks_for_a_look_once() {
        let mut c = db::open(std::path::Path::new(":memory:")).unwrap();
        let seen = Arc::new(AtomicUsize::new(0));
        let n = || seen.load(Ordering::SeqCst);
        let counts = seen.clone();
        on_commit(&mut c, move || {
            counts.fetch_add(1, Ordering::SeqCst);
        })
        .unwrap();
        let note = |t: &str| db::create_note(&c, t, "work", "soft", "Butter").unwrap();
        note("A");
        assert_eq!(n(), 1);
        let tx = c.unchecked_transaction().unwrap();
        note("B");
        note("C");
        tx.commit().unwrap();
        assert_eq!(n(), 2, "one for a transaction");
        crate::vault::all_or_nothing(&c, || Ok(note("D"))).unwrap();
        assert_eq!(n(), 3, "a savepoint on its own commits too");
        db::load_all(&c).unwrap();
        let tx = c.unchecked_transaction().unwrap();
        note("E");
        tx.rollback().unwrap();
        assert_eq!(n(), 3);
    }

    /// Audit 1, N13: results written by a run that then gives up are told to the board all the same.
    #[test]
    fn what_was_written_before_a_failure_is_told() {
        use crate::calc::studio::*;
        let Studio { c, atelier, .. } = studio();
        calc(&c, "Client.Billed", "sum(Projects.Price)");
        let dir = std::env::temp_dir().join(format!("dobo-keeper-{}", db::test_tag()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("t.sqlite");
        // (More results than are written at a time, and the disk failing at the last ones.)
        for i in 0..500 {
            thing(&c, "Client", &format!("C{i}"));
        }
        c.execute("VACUUM INTO ?1", [file.to_str().unwrap()]).unwrap();
        let c = db::open(&file).unwrap();
        c.execute("DELETE FROM results", []).unwrap();
        calc::watch(&c).unwrap();
        c.execute_batch(
            "CREATE TEMP TABLE left_to_write (n INTEGER); INSERT INTO left_to_write VALUES (450);
             CREATE TEMP TRIGGER fails BEFORE INSERT ON main.results WHEN (SELECT n FROM left_to_write) <= 0 BEGIN SELECT RAISE(ABORT, 'full'); END;
             CREATE TEMP TRIGGER counts AFTER INSERT ON main.results BEGIN UPDATE left_to_write SET n = n - 1; END;",
        )
        .unwrap();
        let notes = Mutex::new(c);
        let mut k = Keeper::new(noon());
        let all = Asked { commit: false, all: true };
        let said = Some(Said { all: true, ..Said::default() });
        assert_eq!(k.look(&notes, &file, all, noon()), said, "some were written");
        notes.lock().unwrap().execute_batch("DROP TRIGGER temp.fails; UPDATE left_to_write SET n = 1000").unwrap();
        assert_eq!(k.look(&notes, &file, all, noon()), said);
        assert_eq!(k.look(&notes, &file, all, noon()), None);
        assert_eq!(num(&notes.lock().unwrap(), &atelier, "Client.Billed"), 2910.0);
        drop(notes);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
