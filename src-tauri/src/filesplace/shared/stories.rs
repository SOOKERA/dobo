// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! Random lives of data folders that name the same chosen folders (audits before 1.7.0, D1, E1): up
//! to five made by copies, three folders; opened in any order, they keep files, drop the same ones,
//! let them go, move, stop half way, cancel, forget; are renamed, deleted, taken to another
//! computer; their marks are damaged. After each step, every file that the notes of any of them hold
//! is somewhere it finds it. (A copy counts once it has looked at its folder: until then nothing
//! can tell the first one that it is there.)

use super::*;

struct Dice(u64);
impl Dice {
    fn roll(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % n as u64) as usize
    }
}

struct One {
    dobo: Dobo,
    /// What its notes hold: the names of files.
    held: Vec<String>,
    /// It has looked at the folder its notes name.
    known: bool,
    /// Its folder given up on ("Forget that folder"): what is there shows as missing.
    forgot: bool,
}

fn folder_of(name: &str) -> &'static str {
    if name.len() < 40 { "pictures" } else { PAGES }
}

/// Of what the one open holds, what it doesn't find.
fn not_found(d: &Dobo, held: &[String]) -> Vec<String> {
    let paths = d.picture_names();
    held.iter()
        .filter(|n| if folder_of(n) == PAGES { find(PAGES, n).is_none() } else { !paths.iter().any(|p| p.ends_with(n.as_str()) && Path::new(p).is_file()) })
        .cloned()
        .collect()
}

/// A picture on its note and one in its page, named by `count`, or the `same` file as others drop.
fn keeps(d: &Dobo, count: u64, same: Option<usize>) -> Vec<String> {
    let mut out = vec![];
    let page = if let Some(k) = same {
        let (path, name, _) = crate::store_from(&files_root(&d.data).join(PAGES), &mut &vec![k as u8 + 1; 300][..], "png").unwrap();
        aged(&path);
        name
    } else {
        let name = format!("{}-0.png", 1_700_000_000_000u64 + count);
        let p = files_root(&d.data).join("pictures").join(&name);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(&p, &name).unwrap();
        let p = landed(p, true);
        aged(&p);
        db::add_picture(&d.notes.lock().unwrap(), d.note, None, &p.to_string_lossy()).unwrap();
        out.push(name);
        let (path, name, _) = crate::store_from(&files_root(&d.data).join(PAGES), &mut count.to_string().as_bytes(), "png").unwrap();
        aged(&path);
        name
    };
    d.page(&d.notes.lock().unwrap(), &[&page]);
    out.push(page);
    out
}

/// Some of what it holds let go: all, or one picture.
fn lets_go(o: &mut One, all: bool) {
    let conn = o.dobo.notes.lock().unwrap();
    if all {
        conn.execute("DELETE FROM pictures", []).unwrap();
        if let Some(p) = crate::pages::read(&conn, o.dobo.note).unwrap() {
            o.dobo.page_of(&conn, p.rev, &[]);
        }
        conn.execute("DELETE FROM page_files_let_go", []).unwrap();
        o.held.clear();
    } else if let Some(i) = o.held.iter().position(|n| folder_of(n) == "pictures") {
        let name = o.held.remove(i);
        conn.execute("DELETE FROM pictures WHERE path LIKE '%' || ?1", [&name]).unwrap();
    }
}

fn story(seed: u64) -> Option<String> {
    let r = &mut Dice(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
    let dir = temp(&format!("story{seed}"));
    let places: Vec<PathBuf> = ["X", "Y", "Z"].iter().map(|n| dir.join(n)).collect();
    places.iter().for_each(|p| std::fs::create_dir_all(p).unwrap());
    let mut said: Vec<String> = vec![];
    let mut all = vec![One { dobo: Dobo::new(&dir.join("d0")), held: vec![], known: true, forgot: false }];
    let mut count = 0u64;
    let mut out = None;
    'story: for _ in 0..30 {
        let i = r.roll(all.len());
        // Between two starts: a mark damaged, or written on another computer.
        let mark_at = root_in(&places[r.roll(places.len())]);
        match r.roll(12) {
            0 if mark_of(&mark_at).is_some() => {
                match r.roll(3) {
                    0 => std::fs::remove_file(mark_at.join(MARK)).unwrap(),
                    1 => std::fs::write(mark_at.join(MARK), b"").unwrap(),
                    _ => std::fs::write(mark_at.join(MARK), [0u8; 90]).unwrap(),
                }
                said.push(format!("the mark of {} damaged", mark_at.display()));
            }
            1 => {
                if let Some(m) = mark_of(&mark_at).filter(|m| m.only.is_some()) {
                    let only = m.only.clone().map(|h| Home { machine: "elsewhere".into(), ..h });
                    mark(&mark_at, &Mark { only, ..m }).unwrap();
                    said.push(format!("{} from another computer", mark_at.display()));
                }
            }
            _ => {}
        }
        // It opens.
        let v = all[i].dobo.start();
        said.push(format!("{i} opens: default {} there {} lost {}", v.default, v.reachable, v.lost));
        if (journal(&all[i].dobo.data).is_some() || plan_waiting(&all[i].dobo.data).is_some()) && r.roll(4) > 0 {
            said.push(format!("  carries on: {:?}", all[i].dobo.run()));
            recheck();
        }
        if !all[i].known {
            let gone = not_found(&all[i].dobo, &all[i].held);
            all[i].held.retain(|h| !gone.contains(h));
            all[i].known = view().reachable;
        }
        for _ in 0..1 + r.roll(5) {
            let data = all[i].dobo.data.clone();
            match r.roll(16) {
                0..=2 => {
                    count += 1;
                    let kept = keeps(&all[i].dobo, count, None);
                    said.push(format!("  {i} keeps {kept:?} in {}", files_root(&data).display()));
                    all[i].held.extend(kept);
                }
                3 => {
                    let kept = keeps(&all[i].dobo, 0, Some(r.roll(3)));
                    said.push(format!("  {i} keeps the same {kept:?}"));
                    all[i].held.retain(|h| !kept.contains(h));
                    all[i].held.extend(kept);
                }
                4 | 5 => {
                    let whole = r.roll(2) == 0;
                    lets_go(&mut all[i], whole);
                    said.push(format!("  {i} lets {} go", if whole { "all" } else { "one" }));
                }
                6 | 7 => {
                    let to = [None, Some(&places[0]), Some(&places[1]), Some(&places[2])][r.roll(4)];
                    let p = plan(&data, to.map(PathBuf::as_path), |_| None);
                    said.push(format!("  {i} moves to {to:?}: {:?}", p.as_ref().map(|_| ())));
                    if p.is_ok() {
                        let k = r.roll(9);
                        let stop = AtomicBool::new(false);
                        let mut n = 0;
                        let e = run(&data, &all[i].dobo.notes, &stop, &mut |_: &Moving| {
                            n += 1;
                            stop.store(k < 4 && n > k, Ordering::SeqCst);
                        });
                        said.push(format!("  stopped at {k}: {e:?}"));
                    }
                }
                8 => said.push(format!("  {i} cancels: {:?}", cancel(&data))),
                9 if view().lost => {
                    if let Ok(Some(_)) = forget_place(&data) {
                        said.push(format!("  {i} forgets the folder: {:?}", all[i].dobo.run()));
                        all[i].forgot = true;
                    }
                }
                10 | 11 if all.len() < 5 => {
                    count += 1;
                    let dobo = all[i].dobo.copied(&dir.join(format!("d{count}")));
                    said.push(format!("  {i} copied to {}", all.len()));
                    let (held, forgot) = (all[i].held.clone(), all[i].forgot);
                    all.push(One { dobo, held, known: false, forgot });
                }
                12 | 13 => {
                    count += 1;
                    let to = dir.join(format!("moved{count}"));
                    let o = all.remove(i);
                    all.insert(i, One { dobo: o.dobo.renamed(&to), ..o });
                    said.push(format!("  {i} renamed, closed"));
                    break;
                }
                14 if all.len() > 1 && r.roll(3) == 0 => {
                    drop(all.remove(i));
                    std::fs::remove_dir_all(&data).unwrap();
                    said.push(format!("  {i} deleted for good (those after it are one less)"));
                    continue 'story;
                }
                _ => {}
            }
            // The one open finds all that it holds.
            if all[i].known && !all[i].forgot && view().reachable && journal(&data).is_none() {
                let gone = not_found(&all[i].dobo, &all[i].held);
                if !gone.is_empty() {
                    out = Some(format!("{i} doesn't find {gone:?}"));
                }
            }
            // And what any of them holds is there.
            for (k, o) in all.iter().enumerate().filter(|(_, o)| o.known) {
                let roots: Vec<PathBuf> = [o.dobo.data.clone(), o.dobo.data.join(WAITING)].into_iter().chain(places.iter().map(|p| root_in(p))).collect();
                let gone: Vec<_> = o.held.iter().filter(|n| !roots.iter().any(|r| r.join(folder_of(n)).join(n).is_file())).collect();
                if !gone.is_empty() {
                    out = Some(format!("{k} lost {gone:?}"));
                }
            }
            if let Some(what) = &out {
                out = Some(format!("seed {seed}: {what}\n{}", said.join("\n")));
                break 'story;
            }
        }
    }
    forget();
    drop(all);
    let _ = std::fs::remove_dir_all(&dir);
    out
}

/// (More of them: DOBO_SEEDS, how many, from DOBO_SEED on.)
#[test]
fn whatever_happens_no_file_that_some_notes_hold_goes() {
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let said = |k: &str, or: u64| std::env::var(k).ok().and_then(|s| s.parse().ok()).unwrap_or(or);
    let (from, n) = (said("DOBO_SEED", 1), said("DOBO_SEEDS", 6));
    let mut bad: Vec<String> = (from..from + n).filter_map(story).collect();
    bad.sort_by_key(String::len);
    assert!(bad.is_empty(), "{} of {n} lost something; the shortest:\n{}", bad.len(), bad[0]);
}
