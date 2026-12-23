//! Brings the listener's data over from the older Electron version of this app: the
//! library, settings and sign-in, which that version kept in its browser's storage.
//! Only reads there, so the old app keeps working.
//!
//! shortcut: remove this file once nobody updates from 1.5.0 or older.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use rusty_leveldb::{DB, LdbIterator, Options};
use tauri::{AppHandle, Manager};

use crate::Error;

static MOVING: AtomicBool = AtomicBool::new(false);

/// Where the Electron version kept its files, if it was ever used here.
pub fn old_folder(app: &AppHandle) -> Option<PathBuf> {
    #[cfg(windows)]
    let config = std::env::var_os("APPDATA").map(PathBuf::from);
    #[cfg(not(windows))]
    let config: Option<PathBuf> = None;
    let folder = config.or_else(|| app.path().config_dir().ok())?.join("synapz-music");
    folder.is_dir().then_some(folder)
}

fn marker(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_data_dir().ok()?.join("moved-from-electron"))
}

/// A script that puts the old data into the new page before the page starts. None if
/// there is nothing to move, or that was done before.
pub fn script(app: &AppHandle) -> Option<String> {
    if marker(app)?.exists() {
        return None;
    }
    let old = old_folder(app)?.join("Local Storage").join("leveldb");
    let copy = std::env::temp_dir().join(format!("synapz-move-{}", std::process::id()));
    let items = copy_folder(&old, &copy).map_err(Error::from).and_then(|()| read(&copy));
    let _ = std::fs::remove_dir_all(&copy); // it holds the sign-in
    let items = items.inspect_err(|err| eprintln!("[synapz] old data not read: {err}")).ok()?;
    MOVING.store(true, Ordering::Relaxed);
    // Once: a reload runs this again, and must not bring back what was deleted since.
    Some(format!(
        "if (window.top === window && !sessionStorage.getItem('synapz:moved')) {{
            sessionStorage.setItem('synapz:moved', '1')
            for (const [key, value] of {})
                if (localStorage.getItem(key) === null) localStorage.setItem(key, value)
        }}",
        serde_json::to_string(&items).ok()?
    ))
}

/// Call as the app closes, when what the page was given is safely stored.
pub fn done(app: &AppHandle) {
    if MOVING.load(Ordering::Relaxed)
        && let Some(marker) = marker(app)
    {
        let _ = std::fs::create_dir_all(marker.parent().unwrap_or(&marker));
        let _ = std::fs::write(marker, "");
    }
}

/// The database can only be opened by writing to it, and the old app may be running.
fn copy_folder(from: &Path, to: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        if entry.file_name() != "LOCK" {
            std::fs::copy(entry.path(), to.join(entry.file_name()))?;
        }
    }
    Ok(())
}

/// Every item the page had saved. A key is the page's origin, a zero, and the name.
fn read(database: &Path) -> Result<Vec<(String, String)>, Error> {
    const ORIGIN: &[u8] = b"_http://localhost:8787\0";
    let mut database = DB::open(database, Options { create_if_missing: false, ..Default::default() })?;
    let mut iter = database.new_iter()?;
    let mut items = Vec::new();
    iter.seek(ORIGIN);
    while let Some((key, value)) = iter.current() {
        let Some(name) = key.strip_prefix(ORIGIN) else { break };
        if let (Some(name), Some(value)) = (text(name), text(&value)) {
            items.push((name, value));
        }
        iter.advance();
    }
    Ok(items)
}

/// Chromium stores a text as one byte for its form, then UTF-16 (0) or Latin-1 (1).
fn text(stored: &[u8]) -> Option<String> {
    match stored.split_first()? {
        (0, wide) => {
            let units: Vec<u16> =
                wide.chunks_exact(2).map(|b| u16::from_le_bytes([b[0], b[1]])).collect();
            String::from_utf16(&units).ok()
        }
        (1, narrow) => Some(narrow.iter().map(|b| char::from(*b)).collect()),
        _ => None,
    }
}

#[test]
fn only_our_own_items_are_read() {
    let folder = std::env::temp_dir().join(format!("synapz-moved-test-{}", std::process::id()));
    let mut old = DB::open(&folder, Options::default()).unwrap();
    let wide: Vec<u8> = [0].into_iter().chain("तुम".encode_utf16().flat_map(u16::to_le_bytes)).collect();
    for (key, value) in [
        (&b"META:http://localhost:8787"[..], &b"x"[..]),
        (b"_http://localhost:5173\0\x01synapz:likes", b"\x01no"),
        (b"_http://localhost:8787\0\x01synapz:likes", &wide),
        (b"_http://localhost:8787\0\x01synapz:vibe", b"\x01caf\xe9"),
        (b"_https://www.youtube.com\0\x01yt", b"\x01no"),
    ] {
        old.put(key, value).unwrap();
    }
    old.close().unwrap();
    drop(old);
    let items = read(&folder).unwrap();
    std::fs::remove_dir_all(&folder).unwrap();
    assert_eq!(
        items,
        [("synapz:likes".into(), "तुम".into()), ("synapz:vibe".into(), "café".into())]
    );
}
