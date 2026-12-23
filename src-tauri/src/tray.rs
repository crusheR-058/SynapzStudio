//! System tray and global hotkeys.
//!
//! The tray is the app's handle while its window is hidden: a menu with the current
//! song and transport, and a click to bring the window back. Together with the "keep
//! playing in the tray" setting it lets the window be closed without stopping the
//! music.
//!
//! The hotkeys are Ctrl+Alt chords and not the bare media keys, because the browser
//! engine already handles those: claiming them here too would make each press count
//! twice.

use std::sync::atomic::{AtomicBool, Ordering};

use serde::Deserialize;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use crate::{NowPlaying, control};

const HOTKEYS: [(&str, &str); 5] = [
    ("Control+Alt+Space", "playpause"),
    ("Control+Alt+ArrowRight", "next"),
    ("Control+Alt+ArrowLeft", "prev"),
    ("Control+Alt+ArrowUp", "volup"),
    ("Control+Alt+ArrowDown", "voldown"),
];
/// With Shift, because Windows reports AltGr as Ctrl+Alt and AltGr+M types µ on some
/// keyboards.
const MINI_HOTKEY: &str = "Control+Alt+Shift+KeyM";

struct Tray {
    icon: TrayIcon,
    song: MenuItem<Wry>,
    toggle: MenuItem<Wry>,
    next: MenuItem<Wry>,
    prev: MenuItem<Wry>,
}

static CLOSE_TO_TRAY: AtomicBool = AtomicBool::new(false);

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Prefs {
    close_to_tray: bool,
    global_shortcuts: bool,
}

pub fn init(app: &AppHandle) {
    match build(app) {
        Ok(tray) => {
            app.manage(tray);
        }
        // Closing the window must then not hide it, or there would be no way back.
        Err(err) => eprintln!("[synapz] no tray: {err}"),
    }
    set_hotkeys(app, true);
}

fn build(app: &AppHandle) -> tauri::Result<Tray> {
    let item = |id: &str, text: &str, on: bool| MenuItem::with_id(app, id, text, on, None::<&str>);
    let line = || PredefinedMenuItem::separator(app);
    let song = item("song", "Nothing playing", false)?;
    let toggle = item("playpause", "Play", false)?;
    let next = item("next", "Next", false)?;
    let prev = item("prev", "Previous", false)?;
    let menu = Menu::with_items(
        app,
        &[
            &song,
            &line()?,
            &toggle,
            &next,
            &prev,
            &line()?,
            &item("show", "Show Synapz Music", true)?,
            &item("mini", "Mini player", true)?,
            &line()?,
            &item("quit", "Quit", true)?,
        ],
    )?;
    let icon = TrayIconBuilder::new()
        .icon(Image::from_bytes(include_bytes!("../icons/tray.png"))?)
        .tooltip("Synapz Music")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "show" => crate::show_window(app),
            "mini" => crate::mini::toggle(app),
            "quit" => app.exit(0),
            action => control(app, action),
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                crate::show_window(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(Tray { icon, song, toggle, next, prev })
}

/// "Title — Artist", at most `max` characters.
pub fn label(now: &NowPlaying, max: usize) -> String {
    let mut label = now.title.clone();
    if !now.artist.is_empty() {
        label = format!("{label} — {}", now.artist);
    }
    if label.chars().count() > max {
        label = label.chars().take(max - 1).chain(['…']).collect();
    }
    label
}

pub fn update(app: &AppHandle, now: &NowPlaying) {
    let Some(tray) = app.try_state::<Tray>() else { return };
    let (song, tooltip) = if now.has_track {
        // A single & marks a keyboard shortcut in a menu and is not shown.
        (
            label(now, 60).replace('&', "&&"),
            format!("{} — Synapz Music", now.title.chars().take(100).collect::<String>()),
        )
    } else {
        ("Nothing playing".into(), "Synapz Music".into())
    };
    let _ = tray.song.set_text(song);
    let _ = tray.toggle.set_text(if now.is_playing { "Pause" } else { "Play" });
    for item in [&tray.toggle, &tray.next, &tray.prev] {
        let _ = item.set_enabled(now.has_track);
    }
    let _ = tray.icon.set_tooltip(Some(tooltip));
}

/// Should closing the window hide it instead of quitting?
pub fn hides_on_close(app: &AppHandle) -> bool {
    CLOSE_TO_TRAY.load(Ordering::Relaxed) && app.try_state::<Tray>().is_some()
}

#[tauri::command]
pub fn set_desktop_prefs(app: AppHandle, prefs: Prefs) {
    CLOSE_TO_TRAY.store(prefs.close_to_tray, Ordering::Relaxed);
    set_hotkeys(&app, prefs.global_shortcuts);
}

fn set_hotkeys(app: &AppHandle, on: bool) {
    let hotkeys = app.global_shortcut();
    let _ = hotkeys.unregister_all();
    if !on {
        return;
    }
    // One that another program already owns is refused. Not worth a message: the
    // others still work.
    for (keys, action) in HOTKEYS {
        let _ = hotkeys.on_shortcut(keys, move |app, _, event| {
            if event.state == ShortcutState::Pressed {
                control(app, action);
            }
        });
    }
    let _ = hotkeys.on_shortcut(MINI_HOTKEY, |app, _, event| {
        if event.state == ShortcutState::Pressed {
            crate::mini::toggle(app);
        }
    });
}

#[test]
fn a_long_song_name_is_cut_by_letters_not_bytes() {
    let now = |title: &str, artist: &str| NowPlaying {
        title: title.into(),
        artist: artist.into(),
        ..Default::default()
    };
    assert_eq!(label(&now("Halo", "Beyoncé"), 60), "Halo — Beyoncé");
    assert_eq!(label(&now("Halo", ""), 60), "Halo");
    assert_eq!(label(&now("तुमहीहो", ""), 4), "तुम…");
}
