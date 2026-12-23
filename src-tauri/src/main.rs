//! Synapz Music: the desktop shell.
//!
//! 1. Runs a small web server on localhost that hands out the built page and the
//!    /api and /yt routes, so everything is same-origin (server.rs).
//! 2. Opens the app window on it: the Vite server in dev, our own otherwise.
//! 3. Gives the page `window.synapz` (bridge.js): Discord (discord.rs), tray and
//!    hotkeys (tray.rs), the taskbar player (taskbar.rs), the mini player
//!    (mini.rs), local music (local.rs) and updates (updates.rs).

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod discord;
mod links;
mod local;
mod mini;
mod moved;
mod server;
mod spotify;
#[cfg(windows)]
mod taskbar;
mod tray;
mod updates;
mod ytdlp;

use std::sync::atomic::{AtomicU16, Ordering};

use rfd::{AsyncMessageDialog, MessageButtons, MessageDialogResult, MessageLevel};
use serde::{Deserialize, Serialize};
use tauri::webview::{Color, NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_opener::OpenerExt;

type Error = Box<dyn std::error::Error + Send + Sync>;

/// The page's origin includes the port, and saved data belongs to the origin, so
/// this must never change.
const PORT: u16 = 8787;
/// Used when that port is taken. Always the same one, so data saved there is found
/// again the next time.
const SPARE_PORT: u16 = PORT + 1;

/// Windows that share saved data must be opened with the same arguments. The first
/// is what Tauri passes by default. The page streams audio, so it may start without
/// a click. And our server listens on 127.0.0.1 only, while the browser tries ::1
/// first for "localhost", where a different program could be answering.
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
     --autoplay-policy=no-user-gesture-required \
     --host-resolver-rules=\"MAP localhost 127.0.0.1\"";

/// The port the server got. 0 until it is up, and then a window has something to load.
static SERVING: AtomicU16 = AtomicU16::new(0);

/// The page's current song, as the tray, the taskbar and the mini player show it.
#[derive(Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NowPlaying {
    has_track: bool,
    is_playing: bool,
    title: String,
    artist: String,
    artwork: String,
}

/// Call the page's listeners for `channel` (see bridge.js).
fn send(app: &AppHandle, window: &str, channel: &str, payload: impl Serialize) {
    let Some(window) = app.get_webview_window(window) else { return };
    let Ok(payload) = serde_json::to_string(&payload) else { return };
    let _ = window.eval(format!("window.__synapz?.('{channel}', {payload})"));
}

/// A button was pressed outside the page: prev, playpause, next, volup or voldown.
fn control(app: &AppHandle, action: &str) {
    send(app, "main", "control", action);
}

/// Bring the window back from wherever it is: minimized, or hidden in the tray.
fn show_window(app: &AppHandle) {
    match app.get_webview_window("main") {
        Some(window) => {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
        // macOS keeps the app alive with no window; the tray's "Show" lands here.
        // Before startup is done this does nothing: the window is on its way.
        None if SERVING.load(Ordering::Relaxed) != 0 => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move { open_window(&app) });
        }
        None => {}
    }
}

/// Must not run on the main thread: building a window there waits for itself.
fn open_window(app: &AppHandle) {
    let port = SERVING.load(Ordering::Relaxed);
    let url = if tauri::is_dev() {
        "http://localhost:5173".to_string()
    } else {
        format!("http://localhost:{port}")
    };
    let opener = app.clone();
    let mut window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url.parse().unwrap()))
        .title("Synapz Music")
        .inner_size(1280.0, 820.0)
        .min_inner_size(940.0, 600.0)
        .center()
        .background_color(Color(10, 10, 12, 255))
        .additional_browser_args(BROWSER_ARGS)
        // It would take the drops the queue is reordered with.
        .disable_drag_drop_handler()
        .zoom_hotkeys_enabled(true)
        .general_autofill_enabled(false)
        .initialization_script(include_str!("bridge.js"))
        // Hidden until the taskbar player is hooked up.
        .visible(false)
        // Real external links (Spotify, GitHub, ...) belong in the system browser.
        .on_new_window(move |url, _| {
            open_in_browser(&opener, url.as_str());
            NewWindowResponse::Deny
        })
        .on_page_load(|window, page| {
            // A reload drops the old page's listeners without telling us.
            if matches!(page.event(), PageLoadEvent::Started) {
                links::page_left(window.app_handle());
            }
        });
    if port == PORT && let Some(script) = moved::script(app) {
        window = window.initialization_script(script);
    }
    match window.build() {
        Ok(window) => {
            #[cfg(windows)]
            taskbar::attach(&window);
            let _ = window.show();
            let _ = window.set_focus();
        }
        Err(err) => eprintln!("[synapz] the window did not open: {err}"),
    }
}

fn open_in_browser(app: &AppHandle, url: &str) {
    if url.starts_with("https://") || url.starts_with("http://") {
        let _ = app.opener().open_url(url, None::<&str>);
    }
}

/// Start the server, then everything that needs it.
async fn start(app: AppHandle) {
    const SKIP: &str = "Continue without them";
    let listener = loop {
        match server::listen(PORT).await {
            Ok(listener) => break Ok(listener),
            Err(err) => eprintln!("[synapz] port {PORT} is not available: {err}"),
        }
        // Everything the app saves belongs to the port, so on the spare one it opens
        // empty and signed out. Say why, or it looks like the library is gone.
        let answer = warn(
            "Your library can’t be opened right now",
            format!(
                "Another program is using port {PORT}, which Synapz needs to find your saved songs, \
                 settings and sign-in. Nothing is lost. Close that program and try again, or \
                 continue without them for now."
            ),
            MessageButtons::OkCancelCustom("Try again".into(), SKIP.into()),
        )
        .await;
        if answer == MessageDialogResult::Custom(SKIP.into()) {
            break server::listen(SPARE_PORT).await;
        }
    };
    let listener = match listener {
        Ok(listener) => listener,
        Err(err) => {
            let text = format!(
                "Other programs may be using ports {PORT} and {SPARE_PORT}. Close them and open \
                 Synapz again.\n\n{err}"
            );
            warn("Synapz Music can’t start", text, MessageButtons::Ok).await;
            app.exit(1);
            return;
        }
    };
    let port = listener.local_addr().map_or(PORT, |a| a.port());
    server::run(app.clone(), listener, port);
    SERVING.store(port, Ordering::Relaxed);
    open_window(&app);
    updates::start(app);
}

// Not Tauri's own dialog plugin: it puts a different confirm() into the page, one that
// always counts as yes there because it answers later.
async fn warn(title: &str, text: String, buttons: MessageButtons) -> MessageDialogResult {
    AsyncMessageDialog::new()
        .set_level(MessageLevel::Warning)
        .set_title(title)
        .set_description(text)
        .set_buttons(buttons)
        .show()
        .await
}

#[tauri::command]
fn set_now_playing(app: AppHandle, state: NowPlaying) {
    now_playing(&app, state);
}

fn now_playing(app: &AppHandle, state: NowPlaying) {
    #[cfg(windows)]
    taskbar::update(app, &state);
    tray::update(app, &state);
    mini::update(app, state);
}

#[tauri::command]
fn set_player_rect(app: AppHandle, rect: [i32; 4]) {
    #[cfg(windows)]
    taskbar::set_player_rect(&app, rect);
    #[cfg(not(windows))]
    let _ = (app, rect);
}

/// Google refuses to sign anyone in inside an app window, so that page opens in the
/// user's own browser and comes back as a synapz://auth-callback link.
#[tauri::command]
fn open_oauth(app: AppHandle, url: String) {
    open_in_browser(&app, &url);
}

fn main() {
    tauri::Builder::default()
        // First, so that a second copy leaves before it does anything.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show_window(app)))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            discord::clear_presence,
            discord::discord_status,
            discord::set_presence,
            links::link_listening,
            links::take_link,
            local::local_add_folder,
            local::local_remove_folder,
            local::local_scan,
            mini::mini_close,
            mini::mini_control,
            mini::mini_drag,
            mini::mini_expand,
            mini::mini_state,
            mini::toggle_mini,
            open_oauth,
            set_now_playing,
            set_player_rect,
            tray::set_desktop_prefs,
            updates::restart_to_update,
            updates::update_status,
        ])
        .setup(|app| {
            let app = app.handle();
            app.manage(discord::connect());
            app.manage(links::Links::default());
            app.manage(local::Library::open(app));
            app.manage(mini::Mini::default());
            app.manage(updates::Updates::default());
            tray::init(app);
            links::init(app);
            tauri::async_runtime::spawn(start(app.clone()));
            Ok(())
        })
        .on_window_event(|window, event| {
            let app = window.app_handle();
            match event {
                // "Keep playing in the tray": closing hides the window instead of
                // ending the app.
                WindowEvent::CloseRequested { api, .. } if window.label() == "main" => {
                    if tray::hides_on_close(app) {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
                WindowEvent::Destroyed if window.label() == "main" => {
                    links::page_left(app);
                    mini::close(app);
                    // The player went with the window, but on macOS the tray and
                    // Discord stay.
                    now_playing(app, NowPlaying::default());
                    discord::clear(app);
                }
                _ => {}
            }
        })
        .build(tauri::generate_context!())
        .expect("failed to start Synapz Music")
        .run(|app, event| match event {
            // A Mac app stays open without a window. A code means it was told to quit.
            #[cfg(target_os = "macos")]
            RunEvent::ExitRequested { api, code: None, .. } => api.prevent_exit(),
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => show_window(app),
            RunEvent::Exit => {
                moved::done(app);
                updates::install(app);
            }
            _ => {}
        });
}
