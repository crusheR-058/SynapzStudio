//! Automatic updates from the GitHub releases.
//!
//! On launch, and every 6 hours for computers that never close the app, it asks
//! whether a newer version exists. One that does downloads in the background and
//! installs when the app closes, so an update never interrupts a song. The page is
//! told, so it can offer "Restart now" to anyone who doesn't want to wait.
//!
//! What it reads is latest.json, which the release workflow makes. Every installer is
//! signed with our own key, and one with a wrong signature is refused.

use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

const EVERY: Duration = Duration::from_secs(6 * 60 * 60);

/// What the page shows (see src/lib/updater.ts).
#[derive(Clone, Serialize)]
pub struct Status {
    state: &'static str,
    version: Option<String>,
    percent: Option<u64>,
}

const IDLE: Status = Status { state: "idle", version: None, percent: None };

pub struct Updates {
    status: Mutex<Status>,
    ready: Mutex<Option<(Update, Vec<u8>)>>,
    restart: AtomicBool,
}

impl Default for Updates {
    fn default() -> Self {
        Self { status: Mutex::new(IDLE), ready: Mutex::default(), restart: AtomicBool::new(false) }
    }
}

pub fn start(app: AppHandle) {
    if tauri::is_dev() {
        return;
    }
    tauri::async_runtime::spawn(async move {
        loop {
            // No network, or a release without its latest.json: neither is a reason to
            // bother someone who just wants to play music.
            if let Err(err) = check(&app).await {
                eprintln!("[synapz] update check failed: {err}");
                post(&app, IDLE);
            }
            tokio::time::sleep(EVERY).await;
        }
    });
}

async fn check(app: &AppHandle) -> tauri_plugin_updater::Result<()> {
    let Some(update) = app.updater()?.check().await? else {
        post(app, IDLE);
        return Ok(());
    };
    let updates = app.state::<Updates>();
    let version = Some(update.version.clone());
    if updates.ready.lock().unwrap().as_ref().is_some_and(|(have, _)| have.version == update.version) {
        return Ok(());
    }
    post(app, Status { state: "downloading", version: version.clone(), percent: None });
    let (mut got, mut shown) = (0, 0);
    let installer = update
        .download(
            |size, total| {
                got += size as u64;
                let percent = total.map_or(0, |total| got * 100 / total.max(1));
                if percent != shown {
                    shown = percent;
                    let version = version.clone();
                    post(app, Status { state: "downloading", version, percent: Some(percent) });
                }
            },
            || {},
        )
        .await?;
    *updates.ready.lock().unwrap() = Some((update, installer));
    post(app, Status { state: "ready", version, percent: None });
    Ok(())
}

fn post(app: &AppHandle, status: Status) {
    let updates = app.state::<Updates>();
    // One that is ready will install whatever a later check says, so the offer to
    // restart stays.
    if status.state != "ready" && updates.ready.lock().unwrap().is_some() {
        return;
    }
    *updates.status.lock().unwrap() = status.clone();
    crate::send(app, "main", "update", status);
}

/// Call as the app closes. On Windows a started installer ends the app right here.
pub fn install(app: &AppHandle) {
    let updates = app.state::<Updates>();
    let Some((update, installer)) = updates.ready.lock().unwrap().take() else { return };
    let restart = updates.restart.load(Ordering::Relaxed);
    app.cleanup_before_exit(); // or the tray icon stays behind
    if let Err(err) = update.restart_after_install(restart).install(installer) {
        eprintln!("[synapz] the update did not install: {err}");
    }
    if restart {
        tauri::process::restart(&app.env());
    }
}

#[tauri::command]
pub fn update_status(app: AppHandle) -> Status {
    app.state::<Updates>().status.lock().unwrap().clone()
}

#[tauri::command]
pub fn restart_to_update(app: AppHandle) {
    let updates = app.state::<Updates>();
    if updates.ready.lock().unwrap().is_some() {
        updates.restart.store(true, Ordering::Relaxed);
        app.exit(0);
    }
}
