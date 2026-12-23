//! Mini player: a small always-on-top window with the artwork and transport.
//!
//! It is a remote control, not a second player. Audio keeps coming from the main
//! window; this one shows the state the page already reports and sends button presses
//! back. Loading the full app here would start a second player fighting the first.

use std::sync::Mutex;
use std::sync::atomic::Ordering;

use tauri::webview::Color;
use tauri::{AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::{BROWSER_ARGS, NowPlaying, SERVING, control, send, show_window};

const WIDTH: f64 = 360.0;
const HEIGHT: f64 = 112.0;
const MARGIN: f64 = 20.0;

/// The last state the page reported.
#[derive(Default)]
pub struct Mini(Mutex<NowPlaying>);

pub fn toggle(app: &AppHandle) {
    if app.get_webview_window("mini").is_some() {
        close(app);
        return;
    }
    let app = app.clone();
    // Building a window on the main thread waits for itself.
    tauri::async_runtime::spawn(async move {
        if let Err(err) = open(&app) {
            eprintln!("[synapz] the mini player did not open: {err}");
        }
    });
}

fn open(app: &AppHandle) -> tauri::Result<()> {
    let url = format!("http://localhost:{}/mini", SERVING.load(Ordering::Relaxed));
    let window = WebviewWindowBuilder::new(app, "mini", WebviewUrl::External(url.parse().unwrap()))
        .title("Synapz Mini Player")
        .inner_size(WIDTH, HEIGHT)
        .decorations(false)
        .resizable(false)
        .maximizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .background_color(Color(18, 18, 20, 255))
        .additional_browser_args(BROWSER_ARGS)
        .initialization_script(include_str!("mini.js"))
        .visible(false)
        .build()?;
    // Bottom right, clear of the taskbar.
    if let Some(screen) = window.primary_monitor()? {
        let area = screen.work_area();
        let size = window.outer_size()?;
        let margin = (MARGIN * screen.scale_factor()) as i32;
        window.set_position(PhysicalPosition::new(
            area.position.x + area.size.width as i32 - size.width as i32 - margin,
            area.position.y + area.size.height as i32 - size.height as i32 - margin,
        ))?;
    }
    window.show()?;
    // The point of the mini player is to get the big window out of the way.
    if let Some(main) = app.get_webview_window("main")
        && main.is_visible()?
    {
        main.minimize()?;
    }
    Ok(())
}

pub fn close(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("mini") {
        let _ = window.close();
    }
}

pub fn update(app: &AppHandle, now: NowPlaying) {
    send(app, "mini", "state", &now);
    *app.state::<Mini>().0.lock().unwrap() = now;
}

#[tauri::command]
pub fn toggle_mini(app: AppHandle) {
    toggle(&app);
}

#[tauri::command]
pub fn mini_state(app: AppHandle) -> NowPlaying {
    app.state::<Mini>().0.lock().unwrap().clone()
}

#[tauri::command]
pub fn mini_control(app: AppHandle, action: String) {
    if let Some(action) = ["prev", "playpause", "next"].into_iter().find(|a| *a == action) {
        control(&app, action);
    }
}

#[tauri::command]
pub fn mini_close(app: AppHandle) {
    close(&app);
}

#[tauri::command]
pub fn mini_expand(app: AppHandle) {
    close(&app);
    show_window(&app);
}

#[tauri::command]
pub fn mini_drag(window: WebviewWindow) {
    let _ = window.start_dragging();
}
