// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! One folder chosen for the pictures and files, several data folders that name it (audits before
//! 1.7.0, D1, E1 to E3, E8): copied whole, renamed, moved, put back, on another computer. Nothing
//! anyone's notes hold ever goes from there. And a folder that doesn't answer (D4), a file that
//! lands as a move carries it (D5, E9).

use super::tests::ONE;
use super::*;
use std::time::{Duration, SystemTime};

const PAGES: &str = crate::pages::PICTURES;

fn temp(tag: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("dobo-shared-{tag}-{}", db::test_tag()));
    std::fs::create_dir_all(&d).unwrap();
    d
}

/// One Dobo: its data folder, its notes, a note.
struct Dobo {
    data: PathBuf,
    notes: Mutex<Connection>,
    note: i64,
}

impl Dobo {
    fn new(data: &Path) -> Dobo {
        std::fs::create_dir_all(data).unwrap();
        let conn = db::open(&data.join(crate::paths::DB_FILE)).unwrap();
        let note = db::create_note(&conn, "N", "work", "soft", "Butter").unwrap().id;
        Dobo { data: data.to_path_buf(), notes: Mutex::new(conn), note }
    }
    /// Its data folder copied whole, as Explorer does, to `to`: another Dobo.
    fn copied(&self, to: &Path) -> Dobo {
        fn all(from: &Path, to: &Path) {
            std::fs::create_dir_all(to).unwrap();
            for e in std::fs::read_dir(from).unwrap() {
                let p = e.unwrap().path();
                let dest = to.join(p.file_name().unwrap());
                if p.is_dir() {
                    all(&p, &dest);
                } else if !p.to_string_lossy().contains(".sqlite") {
                    // (An antivirus may be reading it.)
                    let copied = (0..100).any(|_| {
                        let done = std::fs::copy(&p, &dest).is_ok();
                        if !done {
                            std::thread::sleep(Duration::from_millis(20));
                        }
                        done
                    });
                    assert!(copied, "{}", p.display());
                }
            }
        }
        all(&self.data, to);
        self.notes.lock().unwrap().execute("VACUUM INTO ?1", [to.join(crate::paths::DB_FILE).to_string_lossy().to_string()]).unwrap();
        Dobo { data: to.to_path_buf(), notes: Mutex::new(db::open(&to.join(crate::paths::DB_FILE)).unwrap()), note: self.note }
    }
    /// It starts (another one was closed): the look, the pictures found again, the clean-up.
    fn start(&self) -> FilesPlace {
        forget();
        let conn = self.notes.lock().unwrap();
        init(&self.data, &conn);
        crate::find_files_again(&conn, &self.data, &files_root(&self.data));
        crate::purge_at_start(&self.data, &conn, false).unwrap();
        view()
    }
    fn run(&self) -> Result<()> {
        run(&self.data, &self.notes, &AtomicBool::new(false), &mut |_: &Moving| {})
    }
    fn move_to(&self, to: Option<&Path>) {
        plan(&self.data, to, |_| None).unwrap();
        self.run().unwrap();
    }
    /// A picture on its note, and one in its page (named by `letter`), kept as Dobo keeps them,
    /// three days ago. Their files.
    fn keeps(&self, picture: &str, letter: char) -> [PathBuf; 2] {
        let page = format!("{}.png", letter.to_string().repeat(64));
        let mut out = vec![];
        for (folder, name) in [("pictures", picture), (PAGES, page.as_str())] {
            let p = files_root(&self.data).join(folder).join(name);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(&p, format!("{name} of {}", self.data.display())).unwrap();
            let p = landed(p, true);
            aged(&p);
            out.push(p);
        }
        let conn = self.notes.lock().unwrap();
        db::add_picture(&conn, self.note, None, &out[0].to_string_lossy()).unwrap();
        self.page(&conn, &[&page]);
        out.try_into().unwrap()
    }
    /// Its page holds these pictures too.
    fn page(&self, conn: &Connection, more: &[&str]) {
        let read = crate::pages::read(conn, self.note).unwrap();
        let mut names: Vec<String> = crate::pages::file_names(conn).unwrap().into_iter().collect();
        names.extend(more.iter().map(|m| m.to_string()));
        self.page_of(conn, read.map_or(0, |r| r.rev), &names);
    }
    fn page_of(&self, conn: &Connection, rev: i64, names: &[String]) {
        let content: Vec<_> = names.iter().enumerate().map(|(i, n)| serde_json::json!({ "type": "picture", "attrs": { "id": format!("p{i}"), "pic": n } })).collect();
        let doc = serde_json::json!({ "format": 1, "type": "doc", "content": content }).to_string();
        assert!(matches!(crate::pages::save(conn, self.note, rev, &doc, 1).unwrap(), crate::pages::SaveAnswer::Saved { .. }));
    }
    /// It lets go of everything it holds.
    fn lets_go(&self) {
        let conn = self.notes.lock().unwrap();
        conn.execute("DELETE FROM pictures", []).unwrap();
        let rev = crate::pages::read(&conn, self.note).unwrap().unwrap().rev;
        self.page_of(&conn, rev, &[]);
        conn.execute("DELETE FROM page_files_let_go", []).unwrap();
    }
    /// Closed, its data folder given another name.
    fn renamed(self, to: &Path) -> Dobo {
        let Dobo { data, notes, note } = self;
        drop(notes);
        let moved = (0..100).any(|_| {
            let done = std::fs::rename(&data, to).is_ok();
            if !done {
                std::thread::sleep(Duration::from_millis(20));
            }
            done
        });
        assert!(moved, "{}", to.display());
        Dobo { notes: Mutex::new(db::open(&to.join(crate::paths::DB_FILE)).unwrap()), data: to.to_path_buf(), note }
    }
    fn picture(&self, name: &str) -> String {
        let conn = self.notes.lock().unwrap();
        db::picture_paths(&conn).unwrap().into_iter().find(|p| p.ends_with(name)).unwrap()
    }
}

impl Dobo {
    /// The pictures its notes hold, by their names.
    fn picture_names(&self) -> Vec<String> {
        db::picture_paths(&self.notes.lock().unwrap()).unwrap()
    }
}

fn aged(p: &Path) {
    std::fs::File::options().write(true).open(p).unwrap().set_modified(SystemTime::now() - Duration::from_secs(3 * 86_400)).unwrap();
}

fn there_all(files: &[PathBuf]) -> bool {
    files.iter().all(|f| f.is_file())
}

/// A chosen folder, a first Dobo that keeps its files there (two of them kept before the copy),
/// and its data folder copied.
fn two(tag: &str) -> (PathBuf, PathBuf, Dobo, Dobo, Vec<PathBuf>) {
    let dir = temp(tag);
    let chosen = dir.join("files");
    std::fs::create_dir_all(&chosen).unwrap();
    let a = Dobo::new(&dir.join("a"));
    a.start();
    a.move_to(Some(&chosen));
    let both = a.keeps("1700000000000-0.png", 'a').to_vec();
    let b = a.copied(&dir.join("b"));
    (dir, chosen, a, b, both)
}

/// Whether the mark in `chosen` says that it has only ever served one data folder.
fn says_one(chosen: &Path) -> bool {
    mark_of(&root_in(chosen)).unwrap().only.is_some()
}

/// D1: a data folder copied whole, started later: the first one's pictures and files stay, whatever
/// the copy does, and the copy's whatever the first one does. Nobody is asked anything.
#[test]
fn a_copied_data_folder_shares_the_folder_and_nothing_goes_from_there_any_more() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let (dir, chosen, a, b, both) = two("copied");
    let mine = a.keeps("1700000000001-0.png", 'b');
    assert!(a.start().reachable && says_one(&chosen));
    // The copy, days later: it shows what is there, and keeps its new ones there too.
    let v = b.start();
    assert!(v.reachable && !v.lost && !v.default && !v.looking, "{v:?}");
    assert!(!says_one(&chosen));
    assert_eq!(find(PAGES, &format!("{}.png", "a".repeat(64))), Some(both[1].clone()));
    let new = b.keeps("1800000000000-0.png", 'c');
    assert!(new.iter().all(|p| p.starts_with(root_in(&chosen))));
    for d in [&b, &a, &b] {
        d.start();
        if !d.picture_names().is_empty() {
            d.lets_go();
        }
        assert!(d.start().reachable);
        assert!(there_all(&mine) && there_all(&both) && there_all(&new));
    }
    assert!(!a.data.join(whose::LIST).exists() && !b.data.join(whose::LIST).exists(), "no list left of what may go");
    // The mark put back from an old copy of the folder: the list is gone all the same.
    let m = mark_of(&root_in(&chosen)).unwrap();
    mark(&root_in(&chosen), &Mark { only: Some(Home::of(&a.data)), ..m }).unwrap();
    a.start();
    assert!(there_all(&mine) && there_all(&both) && there_all(&new));
    forget();
    let _ = std::fs::remove_dir_all(&dir);
}

/// D1: "Back to the default folder" in the copy copies what its own notes hold, and says so
/// (`MoveSize::copies`): nothing leaves. The first one's move away copies too, from then on.
#[test]
fn back_to_the_default_folder_from_a_shared_one_copies_what_the_notes_hold() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let (dir, chosen, a, b, both) = two("copied-back");
    let mine = a.keeps("1700000000001-0.png", 'b');
    assert!(!move_size(&a.data, None, |_| None).copies, "one alone moves them");
    b.start();
    let new = b.keeps("1800000000000-0.png", 'c');
    let size = |l: &[&[PathBuf]]| l.iter().flat_map(|l| l.iter()).map(|f| std::fs::metadata(f).unwrap().len()).sum::<u64>();
    assert_eq!(move_size(&b.data, None, |_| None), MoveSize { bytes: size(&[&both, &new]), free: None, copies: true }, "only what its notes hold");
    b.move_to(None);
    assert!(view().default);
    let here = |d: &Dobo, f: &[PathBuf]| f.iter().map(|f| d.data.join(f.strip_prefix(root_in(&chosen)).unwrap())).collect::<Vec<_>>();
    assert!(there_all(&here(&b, &both)) && there_all(&here(&b, &new)));
    assert!(!here(&b, &mine).iter().any(|f| f.exists()), "what the first one kept since isn't the copy's");
    assert!(Path::new(&b.picture("1700000000000-0.png")).starts_with(&b.data));
    // The first one: its folder still, and nothing goes from it, moved away or let go.
    assert!(a.start().reachable);
    let other = dir.join("other");
    a.move_to(Some(&other));
    let all = || there_all(&mine) && there_all(&both) && there_all(&new);
    assert!(all() && Path::new(&a.picture("1700000000001-0.png")).starts_with(&other));
    // Its new folder is its alone: there, what it lets go goes; and it can come back to the first.
    let its: Vec<PathBuf> = mine.iter().chain(&both).map(|f| root_in(&other).join(f.strip_prefix(root_in(&chosen)).unwrap())).collect();
    assert!(there_all(&its) && says_one(&other));
    its.iter().for_each(|f| aged(f));
    a.lets_go();
    a.start();
    assert!(!its.iter().any(|f| f.exists()) && all());
    a.move_to(Some(&chosen));
    assert!(a.start().reachable && !says_one(&chosen) && all());
    forget();
    let _ = std::fs::remove_dir_all(&dir);
}

/// E1: a data folder renamed, or moved on its drive, is the same one: nothing is asked, and it goes
/// on cleaning up after itself. A copy of it started meanwhile, the first one only renamed (kept
/// "just in case"), takes nothing from it; nor from it once it is gone for good: that can't be told.
#[test]
fn a_renamed_data_folder_is_the_same_one_and_a_path_that_is_gone_proves_nothing() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let (dir, chosen, a, b, both) = two("renamed");
    std::fs::create_dir_all(dir.join("deeper")).unwrap();
    let a = a.renamed(&dir.join("deeper").join("a - old"));
    let mine = a.start().reachable.then(|| a.keeps("1700000000001-0.png", 'b')).unwrap();
    assert!(says_one(&chosen), "still the only one");
    a.notes.lock().unwrap().execute("DELETE FROM pictures WHERE path LIKE '%1700000000001-0.png'", []).unwrap();
    a.start();
    assert!(!mine[0].exists() && mine[1].exists() && there_all(&both), "its own, let go");
    // The copy, the first one's place gone.
    assert!(b.start().reachable && !says_one(&chosen));
    b.lets_go();
    b.start();
    assert!(there_all(&both), "the first one's, only renamed");
    assert!(a.start().reachable);
    std::fs::remove_dir_all(dir.join("deeper")).unwrap_or_default();
    drop(a);
    let _ = std::fs::remove_dir_all(dir.join("deeper"));
    b.start();
    assert!(there_all(&both));
    forget();
    let _ = std::fs::remove_dir_all(&dir);
}

/// E1, E2: the same data folder only when nothing about it is unknown nor different. A computer
/// renamed is the same computer; a disk copied whole into another one has the same numbers.
#[test]
fn the_same_data_folder_is_known_by_its_numbers_and_its_computer() {
    let dir = temp("home");
    let me = Home::of(&dir);
    assert!(me.is(&me) && me.volume != 0 && me.folder != 0 && me.drive.len() == 16, "{me:?}");
    assert!(!me.machine.is_empty() && !me.machine.to_lowercase().contains(&std::env::var("COMPUTERNAME").unwrap().to_lowercase()), "{me:?}");
    for (what, o) in [
        ("another computer", Home { machine: "0123456789abcdef".into(), ..me.clone() }),
        ("under another letter", Home { drive: "0123456789abcdef".into(), ..me.clone() }),
        ("a copy beside it", Home { folder: me.folder + 1, ..me.clone() }),
        ("another disk", Home { volume: me.volume + 1, ..me.clone() }),
        ("a drive whose numbers change", Home { volume: 0, folder: 0, ..me.clone() }),
        ("a computer with no number", Home { machine: String::new(), ..me.clone() }),
    ] {
        assert!(!me.is(&o) && !o.is(&me) && (o == me || !o.is(&me)), "{what}");
    }
    assert!(!Home { machine: String::new(), ..me.clone() }.is(&Home { machine: String::new(), ..me.clone() }), "unknown is never the same");
    let again = dir.join("..").join("dobo-shared-home-again").join(db::test_tag());
    std::fs::create_dir_all(again.parent().unwrap()).unwrap();
    std::fs::rename(&dir, &again).unwrap();
    assert!(Home::of(&again).is(&me), "renamed and moved");
    std::fs::create_dir_all(&dir).unwrap();
    assert!(!Home::of(&dir).is(&me), "another one in its place");
    // The mark names no one, no folder and no computer.
    let said = serde_json::to_string(&me).unwrap().to_lowercase();
    assert!(!said.contains("dobo-shared") && !said.contains("users"), "{said}");
    let _ = std::fs::remove_dir_all(&dir);
    let _ = std::fs::remove_dir_all(again.parent().unwrap());
}

/// E2: on another computer, or one that can't be told from it: used as before, nothing asked, and
/// nothing removed there any more.
#[test]
fn a_disk_copied_into_another_computer_takes_nothing_from_the_first() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let (dir, chosen, a, _, both) = two("clone");
    let m = mark_of(&root_in(&chosen)).unwrap();
    let elsewhere = Home { machine: "0123456789abcdef".into(), ..m.only.clone().unwrap() };
    mark(&root_in(&chosen), &Mark { only: Some(elsewhere), ..m }).unwrap();
    let v = a.start();
    assert!(v.reachable && !v.lost, "{v:?}");
    a.lets_go();
    a.start();
    assert!(there_all(&both) && !says_one(&chosen));
    forget();
    let _ = std::fs::remove_dir_all(&dir);
}

/// E3: a mark damaged (the PC off as it was written), or gone: written again when what is in the
/// folder is what these notes hold. When it can't be told, Settings can always use it again, also
/// with something else in it. Nothing that was there goes, ever.
#[test]
fn a_damaged_mark_is_written_again_and_the_folder_can_always_be_used_again() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let (dir, chosen, a, _, both) = two("damaged");
    let root = root_in(&chosen);
    let id = mark_of(&root).unwrap().id;
    let bad = [Some(&b""[..]), Some(&[0u8; 200][..]), Some(&b"{\"id\":\"x"[..]), Some(&b"{}"[..]), None];
    let spoil = |bad: Option<&[u8]>| match bad {
        Some(b) => std::fs::write(root.join(MARK), b).unwrap(),
        None => std::fs::remove_file(root.join(MARK)).unwrap(),
    };
    for bad in bad {
        spoil(bad);
        let v = a.start();
        assert!(v.reachable && !v.lost, "{bad:?}: {v:?}");
        let m = mark_of(&root).unwrap();
        assert!(m.id == id && !m.spot.is_empty() && m.only.is_none(), "{bad:?}: {m:?}");
    }
    let new = a.keeps("1700000000005-0.png", 'e');
    // Another folder under the same name, its mark damaged too, with none of these notes' files.
    let aside = dir.join("files-aside");
    std::fs::rename(&chosen, &aside).unwrap();
    std::fs::create_dir_all(root.join("pictures")).unwrap();
    std::fs::write(root.join("pictures").join("1500000000000-0.png"), b"another's").unwrap();
    std::fs::write(root.join(MARK), b"").unwrap();
    assert!(a.start().lost);
    std::fs::remove_dir_all(&chosen).unwrap();
    std::fs::rename(&aside, &chosen).unwrap();
    // Most of its files gone, something of the owner's in it: not written again by itself, but
    // forgotten, then chosen, it is used again.
    for bad in bad {
        a.start();
        assert!(view().reachable);
        both.iter().chain(&new[..1]).for_each(|f| std::fs::rename(f, dir.join(f.file_name().unwrap())).unwrap());
        std::fs::write(root.join("read me.txt"), b"the owner's").unwrap();
        spoil(bad);
        assert!(a.start().lost, "{bad:?}");
        assert!(forget_place(&a.data).unwrap().is_some());
        a.run().unwrap();
        a.move_to(Some(&chosen));
        assert!(a.start().reachable && !says_one(&chosen), "{bad:?}");
        assert_eq!(find(PAGES, new[1].file_name().unwrap().to_str().unwrap()), Some(new[1].clone()));
        both.iter().chain(&new[..1]).for_each(|f| std::fs::rename(dir.join(f.file_name().unwrap()), f).unwrap());
    }
    assert_eq!(a.picture("1700000000005-0.png"), new[0].to_string_lossy());
    a.lets_go();
    a.start();
    assert!(there_all(&both) && there_all(&new) && root.join("read me.txt").is_file());
    forget();
    let _ = std::fs::remove_dir_all(&dir);
}

/// E8: a file that was there already is somebody's, also once the same one was dropped here and let
/// go; nor is it taken along when a move ends as it is dropped.
#[test]
fn a_file_there_before_stays_though_the_same_one_is_dropped_and_let_go() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let dir = temp("same-file");
    let chosen = dir.join("files");
    std::fs::create_dir_all(&chosen).unwrap();
    let a = Dobo::new(&dir.join("a"));
    a.start();
    a.move_to(Some(&chosen));
    let folder = root_in(&chosen).join(PAGES);
    std::fs::create_dir_all(&folder).unwrap();
    let (theirs, mine) = (vec![9u8; 5000], vec![8u8; 5000]);
    let named = |b: &[u8]| {
        use sha2::Digest;
        format!("{}.pdf", sha2::Sha256::digest(b).iter().map(|b| format!("{b:02x}")).collect::<String>())
    };
    let there = folder.join(named(&theirs));
    // (Whole, then cut short: made whole by the one dropped, and still somebody's.)
    for was in [&theirs[..], &theirs[..100]] {
        std::fs::write(&there, was).unwrap();
        let mut kept = vec![];
        for bytes in [&theirs, &mine, &mine] {
            let (path, name, _) = crate::store_from(&folder, &mut &bytes[..], "pdf").unwrap();
            aged(&path);
            kept.push(name);
        }
        a.page(&a.notes.lock().unwrap(), &[&kept[0], &kept[1]]);
        a.start();
        assert!(there.is_file() && folder.join(&kept[1]).is_file());
        a.lets_go();
        a.start();
        assert!(!folder.join(&kept[1]).exists(), "its own, let go");
        assert_eq!(std::fs::read(&there).unwrap(), theirs, "somebody's");
    }
    // Dropped again as a move away ends.
    let mut from = Meanwhile(theirs.clone(), 0, || a.move_to(None));
    crate::store_from(&folder, &mut from, "pdf").unwrap();
    assert!(there.is_file() && a.data.join(PAGES).join(named(&theirs)).is_file());
    forget();
    let _ = std::fs::remove_dir_all(&dir);
}

/// E9: a file that lands while a move carries it (the watcher's, or the one that just ended): the
/// move never stops for it, and it is found.
#[test]
fn a_file_that_lands_as_the_move_carries_it_never_stops_it() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let dir = temp("lands");
    let chosen = dir.join("files");
    std::fs::create_dir_all(&chosen).unwrap();
    let a = Dobo::new(&dir.join("a"));
    a.start();
    a.move_to(Some(&chosen));
    for n in 0..40u64 {
        let name = format!("{n:064x}.mp4");
        let p = a.data.join(PAGES).join(&name);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(&p, vec![n as u8; 3_000_000]).unwrap();
        // (Taken away between the move's list and its copy.)
        let to = if n % 4 == 0 {
            plan_waiting(&a.data).unwrap();
            let mut to = None;
            run(&a.data, &a.notes, &AtomicBool::new(false), &mut |_: &Moving| _ = to.get_or_insert_with(|| landed(p.clone(), true))).unwrap();
            to.unwrap()
        } else {
            let q = p.clone();
            let lands = std::thread::spawn(move || landed(q, true));
            std::thread::sleep(Duration::from_millis(n % 7));
            if plan_waiting(&a.data).is_some() {
                a.run().unwrap_or_else(|e| panic!("{n}: {e}"));
            }
            lands.join().unwrap()
        };
        assert!(find(PAGES, &name).is_some(), "{n}");
        assert!(to.is_file() || !p.exists(), "{n}: {}", to.display());
        if plan_waiting(&a.data).is_some() || journal(&a.data).is_some() {
            a.run().unwrap();
        }
        assert_eq!(find(PAGES, &name), Some(root_in(&chosen).join(PAGES).join(&name)));
    }
    let parts = std::fs::read_dir(root_in(&chosen).join(PAGES)).unwrap().flatten().filter(|e| e.file_name().to_string_lossy().ends_with(".part")).count();
    assert_eq!(parts, 0);
    forget();
    let _ = std::fs::remove_dir_all(&dir);
}

/// E10: a copy's backups hold the pictures it shows.
#[test]
fn a_backup_of_a_copy_holds_the_pictures_it_shows() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let (dir, _, _, b, _) = two("copy-backup");
    b.start();
    let made = crate::backup::make_for_tests(&dir.join("backups"), "dobo-2027-01-14_120000-daily", &b.data, &dir.join("tmp"), &b.notes);
    assert!(made.join("pictures").join("1700000000000-0.png").is_file());
    assert!(!made.join(".files-away").exists());
    forget();
    let _ = std::fs::remove_dir_all(&dir);
}

/// D1: a data folder copied in the middle of a move takes its journal along: the first one's files
/// are never moved by it.
#[test]
fn a_move_cut_short_and_copied_never_moves_the_first_ones_files() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let dir = temp("copied-journal");
    let a = Dobo::new(&dir.join("a"));
    a.start();
    let files = a.keeps("1700000000000-0.png", 'a');
    plan(&a.data, Some(&dir.join("files")), |_| None).unwrap();
    let b = a.copied(&dir.join("b"));
    b.start();
    assert_eq!(journal(&b.data).unwrap().from, b.data, "its own files, not the first one's");
    // The first one's move given up on once the copy ended its own there: the copy's files stay.
    b.run().unwrap();
    assert!(there_all(&files), "its own files moved, not the first one's");
    assert!(Path::new(&b.picture("1700000000000-0.png")).starts_with(dir.join("files")));
    let there: Vec<PathBuf> = files.iter().map(|f| root_in(&dir.join("files")).join(f.strip_prefix(&a.data).unwrap())).collect();
    a.start();
    cancel(&a.data).unwrap();
    assert!(there_all(&files) && there_all(&there));
    // And the other way round: the copy's cancelled, the first one's done.
    a.move_to(Some(&dir.join("files")));
    assert!(a.start().reachable && there_all(&there));
    forget();
    let _ = std::fs::remove_dir_all(&dir);
}

/// D1: a file in Dobo's folder there that Dobo never put there stays, though named as its own and
/// named by nothing: through a clean-up, a move away and an uninstall.
#[test]
fn a_file_dobo_doesnt_know_stays_for_ever() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let dir = temp("unknown");
    let chosen = dir.join("files");
    std::fs::create_dir_all(&chosen).unwrap();
    let a = Dobo::new(&dir.join("a"));
    a.start();
    let mine = a.keeps("1700000000000-0.png", 'a');
    a.move_to(Some(&chosen));
    let theirs: Vec<PathBuf> = [("pictures", "1600000000000-5.png".to_string()), (PAGES, format!("{}.pdf", "f".repeat(64))), ("previews", "preview-0123456789abcdef.png".into()), ("pictures/thumbs", "1600000000000-5.png.9x9.webp".into())]
        .into_iter()
        .map(|(f, n)| {
            let p = root_in(&chosen).join(f).join(n);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(&p, b"somebody's").unwrap();
            aged(&p);
            p
        })
        .collect();
    a.start();
    assert!(there_all(&theirs), "a clean-up");
    let there: Vec<PathBuf> = mine.iter().map(|f| root_in(&chosen).join(f.strip_prefix(&a.data).unwrap())).collect();
    assert!(there_all(&there));
    // One its page comes to hold too (the same file dropped): copied when it goes, and left.
    a.page(&a.notes.lock().unwrap(), &[&format!("{}.pdf", "f".repeat(64))]);
    a.move_to(None);
    assert!(there_all(&theirs), "a move away");
    assert!(!there.iter().any(|f| f.exists()) && a.data.join(PAGES).join(format!("{}.pdf", "f".repeat(64))).is_file());
    assert!(!a.data.join("pictures").join("1600000000000-5.png").exists(), "nor taken along");
    // There again (Dobo's kind of files only: taken), then uninstalled: whose they are can't be told
    // any more, so all of it stays, and the uninstaller says so.
    a.move_to(Some(&chosen));
    let found = chosen_roots(&a.data);
    assert!(found.stays && found.roots.is_empty() && found.remove(), "something is left there");
    assert!(there_all(&theirs) && there_all(&there), "an uninstall");
    forget();
    let _ = std::fs::remove_dir_all(&dir);
}

/// D4: a share that is off never holds the start, nor what asks where the files are meanwhile; no
/// picture is asked of it until it answers.
#[test]
fn a_share_that_is_off_never_holds_the_start() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let dir = temp("share");
    let a = Dobo::new(&dir.join("a"));
    // (An address kept for documentation: no computer has it.)
    crate::quick::never_waits(Duration::from_secs(1), |go| {
        db::set_setting(&a.notes.lock().unwrap(), SETTING, &serde_json::json!(format!(r"\\192.0.2.{}\files", go + 1))).unwrap();
        forget();
        assert_eq!(files_root_of(&a.data, &a.notes.lock().unwrap()), None, "the backup before an update leaves them for later");
        let v = a.start();
        assert!(v.looking && !v.reachable && !v.lost);
        assert_eq!(files_root(&a.data), a.data.join(WAITING));
        assert!(!own_roots().iter().any(|r| r.starts_with(r"\\192.0.2.")));
    });
    // The look itself, while the window asks.
    std::thread::spawn(recheck);
    std::thread::sleep(Duration::from_millis(200));
    crate::quick::never_waits(Duration::from_millis(500), |_| {
        files_root(&a.data);
        view();
        find(PAGES, "x");
    });
    forget();
    let _ = std::fs::remove_dir_all(&dir);
}

/// D4: the board started without the folder; once it answers, its files are there, and those
/// nothing named, at the start nor now, go.
#[test]
fn a_folder_that_answers_after_the_start_is_there_then() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let dir = temp("late-answer");
    let chosen = dir.join("files");
    std::fs::create_dir_all(&chosen).unwrap();
    let a = Dobo::new(&dir.join("a"));
    a.start();
    a.move_to(Some(&chosen));
    let held = a.keeps("1700000000000-0.png", 'a');
    let gone = root_in(&chosen).join("pictures").join("1500000000000-0.png");
    std::fs::write(&gone, b"let go").unwrap();
    landed(gone.clone(), true);
    aged(&gone);
    PLACE.write().unwrap().as_mut().unwrap().seen = Seen::Looking;
    let mut kept = crate::KeptFiles::of(&a.data, &a.notes.lock().unwrap()).unwrap();
    assert!(view().looking);
    crate::purge_at_start(&a.data, &a.notes.lock().unwrap(), false).unwrap();
    assert!(gone.is_file(), "nothing cleaned while it isn't known");
    // (Let go since the start: its Undo is still there.)
    a.lets_go();
    assert!(recheck() && reachable_for(&a.data));
    kept.and(crate::KeptFiles::of(&a.data, &a.notes.lock().unwrap()).unwrap());
    crate::clean_files(&a.data, &kept);
    assert!(there_all(&held) && !gone.exists());
    forget();
    let _ = std::fs::remove_dir_all(&dir);
}

/// A move switched whose journal couldn't say so (a backup tool holding it): never cancelled, its
/// copies are what the notes point at; it is finished.
#[test]
fn a_move_switched_is_never_cancelled_whatever_its_journal_says() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let dir = temp("journal-behind");
    let chosen = dir.join("files");
    std::fs::create_dir_all(&chosen).unwrap();
    let a = Dobo::new(&dir.join("a"));
    a.start();
    let files = a.keeps("1700000000000-0.png", 'a');
    let j = plan(&a.data, Some(&chosen), |_| None).unwrap();
    a.run().unwrap();
    let there: Vec<PathBuf> = files.iter().map(|f| j.to.join(f.strip_prefix(&a.data).unwrap())).collect();
    for (f, t) in files.iter().zip(&there) {
        std::fs::create_dir_all(f.parent().unwrap()).unwrap();
        std::fs::copy(t, f).unwrap();
    }
    keep_journal(&a.data, &Journal { error: Some("Access is denied.".into()), ..j }).unwrap();
    assert!(view().stuck.unwrap().switched, "Settings offers Try again alone");
    assert_eq!(cancel(&a.data).unwrap_err(), "switched");
    assert!(there_all(&there));
    a.run().unwrap();
    assert!(there_all(&there) && !files.iter().any(|f| f.exists()) && journal(&a.data).is_none());
    forget();
    let _ = std::fs::remove_dir_all(&dir);
}

/// A reader that does something else once it is half read: a big file still being copied.
struct Meanwhile<F: FnMut()>(Vec<u8>, usize, F);
impl<F: FnMut()> std::io::Read for Meanwhile<F> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        if self.1 == 0 {
            (self.2)();
        }
        let n = buf.len().min(self.0.len() - self.1);
        buf[..n].copy_from_slice(&self.0[self.1..self.1 + n]);
        self.1 += n;
        Ok(n)
    }
}

/// D5: a file dropped on a page while a move ends is where the page looks for it, both ways; one
/// left in the data folder all the same (Dobo closed just then) is found, and moves over.
#[test]
fn a_file_dropped_as_a_move_ends_is_found() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let dir = temp("dropped");
    let chosen = dir.join("files");
    std::fs::create_dir_all(&chosen).unwrap();
    let a = Dobo::new(&dir.join("a"));
    a.start();
    for to in [Some(chosen.as_path()), None] {
        let folder = files_root(&a.data).join(PAGES);
        let bytes = vec![if to.is_some() { 7 } else { 8 }; 300_000];
        let mut from = Meanwhile(bytes, 0, || a.move_to(to));
        let (path, name, _) = crate::store_from(&folder, &mut from, "pdf").unwrap();
        assert_eq!(path, files_root(&a.data).join(PAGES).join(&name));
        // (What was written in the folder chosen before stays there: whose it is can't be told
        // any more once it is left.)
        assert!(path.is_file() && folder.join(&name).exists() == to.is_none());
        assert_eq!(find(PAGES, &name), Some(path));
    }
    // A picture for a note, written while the folder changed.
    let written = a.data.join("pictures").join("1700000000009-0.png");
    std::fs::create_dir_all(written.parent().unwrap()).unwrap();
    std::fs::write(&written, b"new").unwrap();
    a.move_to(Some(&chosen));
    std::fs::create_dir_all(written.parent().unwrap()).unwrap();
    std::fs::write(&written, b"new").unwrap();
    let now = landed(written.clone(), true);
    assert!(now.starts_with(&chosen) && now.is_file() && !written.exists());
    // Left in the data folder.
    let name = format!("{}.pdf", "e".repeat(64));
    std::fs::create_dir_all(a.data.join(PAGES)).unwrap();
    std::fs::write(a.data.join(PAGES).join(&name), b"left").unwrap();
    a.start();
    assert_eq!(find(PAGES, &name), Some(a.data.join(PAGES).join(&name)));
    assert!(plan_waiting(&a.data).is_some());
    a.run().unwrap();
    assert_eq!(find(PAGES, &name), Some(root_in(&chosen).join(PAGES).join(&name)));
    assert!(!a.data.join(PAGES).exists() && plan_waiting(&a.data).is_none());
    forget();
    let _ = std::fs::remove_dir_all(&dir);
}

/// G1: the PC goes off just as a move ends: only its journal is left. The next start ends it.
#[test]
fn a_move_stopped_at_its_very_last_step_is_over_at_the_next_start() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let dir = temp("last-step");
    let (x, y) = (dir.join("x"), dir.join("y"));
    for p in [&x, &y] {
        std::fs::create_dir_all(p).unwrap();
    }
    let a = Dobo::new(&dir.join("a"));
    a.start();
    a.move_to(Some(&x));
    a.keeps("1700000000000-0.png", 'a');
    let j = plan(&a.data, Some(&y), |_| None).unwrap();
    a.run().unwrap();
    keep_journal(&a.data, &Journal { switched: true, ..j }).unwrap();
    a.start();
    let ended = a.run();
    let (stuck, elsewhere) = (view().stuck, plan(&a.data, Some(&x), |_| None).map(|_| ()));
    forget();
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!((ended, stuck, elsewhere), (Ok(()), None, Ok(())));
}

/// G2: a move that stopped: what waits on this PC is in the backups all the same.
#[test]
fn a_backup_holds_what_still_waits_for_a_move_that_stopped() {
    use std::os::windows::fs::OpenOptionsExt;
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let dir = temp("waits-backup");
    let y = dir.join("y");
    std::fs::create_dir_all(&y).unwrap();
    let a = Dobo::new(&dir.join("a"));
    a.start();
    a.move_to(Some(&y));
    std::fs::rename(&y, dir.join("out")).unwrap();
    a.start();
    let kept = a.keeps("1800000000000-0.png", 'b');
    std::fs::rename(dir.join("out"), &y).unwrap();
    a.start();
    assert!(plan_waiting(&a.data).is_some());
    let held = std::fs::OpenOptions::new().read(true).share_mode(0).open(&kept[0]).unwrap();
    assert!(a.run().is_err());
    drop(held);
    let b = crate::backup::make_for_tests(&dir.join("backups"), "b", &a.data, &dir.join("tmp"), &a.notes);
    let whole = kept.iter().all(|k| b.join(k.strip_prefix(a.data.join(WAITING)).unwrap()).is_file()) || b.join(".files-away").exists();
    forget();
    let _ = std::fs::remove_dir_all(&dir);
    assert!(whole, "a picture its notes hold isn't in the backup, which doesn't say so");
}

/// G4: Cancel takes back the copies of what its notes let go of meanwhile too.
#[test]
fn a_cancel_leaves_no_copy_of_what_was_cleaned_up_meanwhile() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let dir = temp("cancel-left");
    let y = dir.join("y");
    std::fs::create_dir_all(&y).unwrap();
    let a = Dobo::new(&dir.join("a"));
    a.start();
    a.keeps("1700000000000-0.png", 'a');
    plan(&a.data, Some(&y), |_| None).unwrap();
    let (stop, mut n) = (AtomicBool::new(false), 0);
    let cut = run(&a.data, &a.notes, &stop, &mut |_: &Moving| {
        n += 1;
        stop.store(n > 1, Ordering::SeqCst);
    });
    assert_eq!(cut, Err("stopped".into()));
    let copied = list(&root_in(&y)).unwrap();
    a.lets_go();
    a.start();
    cancel(&a.data).unwrap();
    let left = list(&root_in(&y)).unwrap_or_default();
    forget();
    let _ = std::fs::remove_dir_all(&dir);
    assert!(!copied.is_empty() && left.is_empty(), "{left:?}");
}

/// G1: past its switch, either drive never comes back: the move can be given up, and the folder
/// changed; nothing is removed, and what the new folder had is found when it is there. While both
/// are there, it can only be finished.
#[test]
fn a_move_whose_drive_never_comes_back_can_be_given_up() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    for lost in ["x", "y"] {
        let dir = temp("gone-drive");
        let (x, y) = (dir.join("x"), dir.join("y"));
        std::fs::create_dir_all(&x).unwrap();
        std::fs::create_dir_all(&y).unwrap();
        let a = Dobo::new(&dir.join("a"));
        a.start();
        a.move_to(Some(&x));
        let kept = a.keeps("1700000000000-0.png", 'a');
        let j = plan(&a.data, Some(&y), |_| None).unwrap();
        a.run().unwrap();
        // (As it is left just after the switch: the old files, their mark, the journal.)
        for f in &kept {
            std::fs::create_dir_all(f.parent().unwrap()).unwrap();
            std::fs::copy(root_in(&y).join(f.strip_prefix(root_in(&x)).unwrap()), f).unwrap();
        }
        mark(&root_in(&x), &Mark { id: j.id.clone(), spot: "x".into(), only: Some(Home::of(&a.data)) }).unwrap();
        keep_journal(&a.data, &Journal { switched: true, ..j }).unwrap();
        assert_eq!(cancel(&a.data).unwrap_err(), "switched", "both there");
        std::fs::rename(dir.join(lost), dir.join("out")).unwrap();
        a.start();
        assert_eq!(a.run().unwrap_err(), "away");
        assert!(view().stuck.is_some_and(|s| s.why == "away" && s.switched));
        cancel(&a.data).unwrap();
        assert!(journal(&a.data).is_none() && view().stuck.is_none());
        if lost == "y" {
            assert!(forget_place(&a.data).unwrap().is_some());
            a.run().unwrap();
            assert!(there_all(&kept), "nothing removed");
        }
        a.move_to(Some(&dir.join("z")));
        a.start();
        assert_eq!(files_root(&a.data), root_in(&dir.join("z")));
        assert!(lost == "y" || Path::new(&a.picture("1700000000000-0.png")).is_file());
        forget();
        let _ = std::fs::remove_dir_all(&dir);
    }
}

/// G2: the backup made before an update holds what still waits too, once finished.
#[test]
fn the_backup_before_an_update_holds_what_still_waits() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let dir = temp("waits-update");
    let y = dir.join("y");
    std::fs::create_dir_all(&y).unwrap();
    let a = Dobo::new(&dir.join("a"));
    a.start();
    a.move_to(Some(&y));
    let there = a.keeps("1700000000000-0.png", 'a');
    std::fs::rename(&y, dir.join("out")).unwrap();
    a.start();
    let kept = a.keeps("1800000000000-0.png", 'b');
    std::fs::rename(dir.join("out"), &y).unwrap();
    a.start();
    let b = crate::backup::finished_for_tests(&a.data.join("backups"), &a.data);
    assert!(kept.iter().all(|k| b.join(k.strip_prefix(a.data.join(WAITING)).unwrap()).is_file()));
    assert!(there.iter().all(|k| b.join(k.strip_prefix(root_in(&y)).unwrap()).is_file()) && !b.join(".files-away").exists());
    forget();
    let _ = std::fs::remove_dir_all(&dir);
}

mod stories;
