// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Dobo 1.5.3 to 1.6.1's own look.rs, what a start does: taken from git by take.mjs, never edited by hand.

use super::db;
use rusqlite::Connection;

pub const LOOK_VERSION: i64 = 1;

pub fn hex_to_rgb(hex: &str) -> Option<String> {
    let h = hex.strip_prefix('#')?;
    if h.len() != 6 || !h.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    let n = u32::from_str_radix(h, 16).ok()?;
    Some(format!("{},{},{}", (n >> 16) & 255, (n >> 8) & 255, n & 255))
}

pub const SOFT_DOTS: [&str; 10] = ["#B5B0A5", "#D9A928", "#E08A55", "#C9727A", "#8D7BCB", "#5D8BC2", "#4F98A6", "#6F9C67", "#B48A57", "#7E9596"];

pub fn migrate(conn: &Connection) -> Result<(), String> {
    let version = db::get_setting(conn, "look_version").and_then(|v| v.as_i64()).unwrap_or(0);
    for (key, want_array) in [("look_styles", true), ("look_themes", true), ("look_mixes", true), ("your_colours", true), ("look_board", false), ("look_boards", false), ("dark_mode", false), ("look_last_picture", false), ("look_kept_pictures", true)] {
        if let Some(v) = db::get_setting(conn, key) {
            let ok = if want_array { v.is_array() } else { v.is_object() };
            if !ok {
                conn.execute("DELETE FROM settings WHERE key = ?1", [key]).map_err(|e| e.to_string())?;
            }
        }
    }
    if version >= LOOK_VERSION {
        return Ok(());
    }
    if db::get_setting(conn, "dark_mode").is_none() {
        db::set_setting(conn, "dark_mode", &serde_json::json!({ "mode": "windows", "from": "19:00", "until": "07:00" }))?;
    }
    if db::get_setting(conn, "your_colours").is_none() {
        let mut colours: Vec<serde_json::Value> = Vec::new();
        if let Some(serde_json::Value::Array(list)) = db::get_setting(conn, "custom_palette") {
            let now = db::now_ms();
            for (i, c) in list.iter().enumerate() {
                let Some(dot) = c.get("dot").and_then(|d| d.as_str()) else { continue };
                if SOFT_DOTS.iter().any(|s| s.eq_ignore_ascii_case(dot)) {
                    continue;
                }
                if let Some(rgb) = hex_to_rgb(dot)
                    && !colours.iter().any(|x| x["rgb"] == rgb)
                {
                    colours.push(serde_json::json!({ "rgb": rgb, "at": now - i as i64 }));
                }
            }
        }
        db::set_setting(conn, "your_colours", &serde_json::Value::Array(colours))?;
    }
    db::set_setting(conn, "look_version", &serde_json::json!(LOOK_VERSION))
}

pub const PICTURE_KEYS: [&str; 6] = ["look_board", "look_boards", "look_styles", "look_themes", "look_last_picture", "look_kept_pictures"];

pub fn prune_board_looks(conn: &Connection) -> Result<(), String> {
    let Some(serde_json::Value::Object(mut looks)) = db::get_setting(conn, "look_boards") else { return Ok(()) };
    let ids: std::collections::HashSet<i64> = conn
        .prepare("SELECT id FROM places")
        .and_then(|mut st| st.query_map([], |r| r.get(0))?.collect())
        .map_err(|e| e.to_string())?;
    let before = looks.len();
    looks.retain(|k, _| !(!k.is_empty() && k.bytes().all(|b| b.is_ascii_digit()) && k.parse::<i64>().is_ok_and(|id| !ids.contains(&id))));
    if looks.len() == before {
        return Ok(());
    }
    db::set_setting(conn, "look_boards", &serde_json::Value::Object(looks))
}

pub fn prune_board_steps(conn: &Connection) -> Result<(), String> {
    let Some(serde_json::Value::Object(mut steps)) = db::get_setting(conn, "board_steps") else { return Ok(()) };
    let ids: std::collections::HashSet<i64> = conn
        .prepare("SELECT id FROM places")
        .and_then(|mut st| st.query_map([], |r| r.get(0))?.collect())
        .map_err(|e| e.to_string())?;
    let place_of = |k: &str| -> Option<i64> {
        let (view, rest) = k.split_once('@')?;
        let (id, cols) = rest.split_once(':')?;
        let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
        (["all", "work", "personal"].contains(&view) && digits(id) && digits(cols)).then(|| id.parse().ok()).flatten()
    };
    let before = steps.len();
    steps.retain(|k, _| place_of(k).is_none_or(|id| ids.contains(&id)));
    if steps.len() == before {
        return Ok(());
    }
    db::set_setting(conn, "board_steps", &serde_json::Value::Object(steps))
}

pub const PICTURE_PATH_MAX: usize = 1000;

pub fn in_backgrounds(path: &str, backgrounds: &std::path::Path) -> bool {
    crate::thumbs::directly_in(path, backgrounds)
}

pub fn picture_name(path: &str) -> Option<&str> {
    crate::thumbs::own_name(path).filter(|_| path.encode_utf16().count() < PICTURE_PATH_MAX)
}

pub fn raw_setting(conn: &Connection, key: &str) -> Result<Option<String>, String> {
    db::get_setting_text(conn, key).map_err(|e| e.to_string())
}

pub fn background_pictures(conn: &Connection) -> Result<Option<Vec<String>>, String> {
    fn walk(v: &serde_json::Value, out: &mut Vec<String>) {
        match v {
            serde_json::Value::Object(m) => {
                for (k, x) in m {
                    match x.as_str() {
                        Some(s) if k == "picture" && !s.is_empty() => out.push(s.to_string()),
                        _ => walk(x, out),
                    }
                }
            }
            serde_json::Value::Array(a) => a.iter().for_each(|x| walk(x, out)),
            _ => {}
        }
    }
    let mut out = vec![];
    let mut known = true;
    for key in PICTURE_KEYS {
        let Some(raw) = raw_setting(conn, key)? else { continue };
        match serde_json::from_str::<serde_json::Value>(&raw) {
            Ok(v) => walk(&v, &mut out),
            Err(e) => {
                eprintln!("The setting {key} can’t be read ({e}): the board’s background pictures aren’t cleaned up.");
                known = false;
            }
        }
    }
    Ok(known.then_some(out))
}
