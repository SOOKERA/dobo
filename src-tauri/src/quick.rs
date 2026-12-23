// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
//! For the tests that say something is quick, or never waits: right on a busy PC too, a release being built
//! beside them, where a test may stand still for seconds. A clock on the wall counts those; these don't.

use std::time::{Duration, Instant};

/// What `job` gives, and the work it took: the processor's time on this thread, not what the PC did meanwhile.
/// (To about 16 ms. What waits isn't counted: `never_waits` for that.)
pub fn work<T>(job: impl FnOnce() -> T) -> (T, Duration) {
    use windows_sys::Win32::Foundation::FILETIME;
    use windows_sys::Win32::System::Threading::{GetCurrentThread, GetThreadTimes};
    let spent = || {
        let mut t = [FILETIME { dwLowDateTime: 0, dwHighDateTime: 0 }; 4];
        let [made, ended, kernel, user] = &mut t;
        // SAFETY: this very thread, and four places to write to.
        assert!(unsafe { GetThreadTimes(GetCurrentThread(), made, ended, kernel, user) } != 0);
        let of = |f: &FILETIME| (u64::from(f.dwHighDateTime) << 32) | u64::from(f.dwLowDateTime);
        Duration::from_nanos((of(kernel) + of(user)) * 100)
    };
    let from = spent();
    let out = job();
    (out, spent() - from)
}

/// `job` waits for nothing: done under `limit` at least once in five goes. (What waits, for a network or a
/// lock, does so every time; a busy PC doesn't.) It is given which go it is, for a name not asked before.
pub fn never_waits(limit: Duration, mut job: impl FnMut(usize)) {
    let mut took = vec![];
    for go in 0..5 {
        let from = Instant::now();
        job(go);
        took.push(from.elapsed());
        if took[go] < limit {
            return;
        }
    }
    panic!("never under {limit:?}: {took:?}");
}

#[test]
fn work_is_counted_and_waiting_isnt() {
    let ((), slept) = work(|| std::thread::sleep(Duration::from_millis(300)));
    assert!(slept < Duration::from_millis(200), "{slept:?}");
    let (_, worked) = work(|| {
        let from = Instant::now();
        // (Till it is counted, however little of the PC this thread gets.)
        while work(|| (0..2_000_000u64).fold(0, |a, b| std::hint::black_box(a ^ b))).1 < Duration::from_millis(10) && from.elapsed() < Duration::from_secs(60) {}
    });
    assert!(worked >= Duration::from_millis(10), "{worked:?}");
    let mut goes = 0;
    never_waits(Duration::from_millis(200), |go| {
        goes += 1;
        if go < 2 {
            std::thread::sleep(Duration::from_millis(250));
        }
    });
    assert!(goes >= 3);
    assert!(std::panic::catch_unwind(|| never_waits(Duration::from_millis(5), |_| std::thread::sleep(Duration::from_millis(10)))).is_err());
}
