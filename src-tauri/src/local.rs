//! Local music: the folder scan, and handing the files to the page.
//!
//! The page asks for /api/local/<path>, which is a hole from the web into the disk,
//! so it is kept narrow:
//!   - only files inside folders the user picked in the system dialog (the page can
//!     ask for a scan but can't name a folder);
//!   - only audio files, so even there it can't read a stray document.

use std::collections::BTreeMap;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

use axum::body::Body;
use axum::extract::Request;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use rfd::AsyncFileDialog;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use tower::ServiceExt;
use tower_http::services::ServeFile;

const MAX_FILES: usize = 5000;
const MAX_DEPTH: usize = 8;

fn mime(file: &Path) -> Option<&'static str> {
    Some(match file.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "mp3" => "audio/mpeg",
        "m4a" => "audio/mp4",
        "aac" => "audio/aac",
        "flac" => "audio/flac",
        "wav" => "audio/wav",
        "ogg" | "oga" | "opus" => "audio/ogg",
        "weba" | "webm" => "audio/webm",
        _ => return None,
    })
}

#[derive(Default, Deserialize, Serialize)]
struct Saved {
    roots: Vec<PathBuf>,
}

pub struct Library {
    file: PathBuf,
    roots: Mutex<Vec<PathBuf>>,
    /// One scan at a time, so an older request can't answer after a newer one with a
    /// folder that is gone.
    scanning: tokio::sync::Mutex<()>,
}

#[derive(Debug, PartialEq, Serialize)]
struct File {
    path: PathBuf,
    name: String,
    /// The folder it is in, usually the album.
    dir: String,
    size: u64,
}

#[derive(Serialize)]
pub struct Scan {
    roots: Vec<PathBuf>,
    files: Vec<File>,
    truncated: bool,
}

const LIST: &str = "local-library.json";

impl Library {
    pub fn open(app: &AppHandle) -> Self {
        let file = app.path().app_data_dir().unwrap_or_default().join(LIST);
        let read = |file: &Path| {
            let saved = std::fs::read(file).ok()?;
            Some(serde_json::from_slice::<Saved>(&saved).ok()?.roots)
        };
        let roots = read(&file).or_else(|| read(&crate::moved::old_folder(app)?.join(LIST)));
        Self {
            file,
            roots: Mutex::new(roots.unwrap_or_default()),
            scanning: Default::default(),
        }
    }

    fn change(&self, change: impl FnOnce(&mut Vec<PathBuf>)) {
        let mut roots = self.roots.lock().unwrap();
        change(&mut roots);
        let saved = serde_json::to_vec_pretty(&Saved { roots: roots.clone() }).unwrap_or_default();
        let _ = std::fs::create_dir_all(self.file.parent().unwrap_or(&self.file));
        if let Err(err) = std::fs::write(&self.file, saved) {
            eprintln!("[synapz] could not save the music folders: {err}");
        }
    }

    async fn scan(&self) -> Scan {
        let _one = self.scanning.lock().await;
        let roots = self.roots.lock().unwrap().clone();
        tauri::async_runtime::spawn_blocking(move || {
            let mut found = BTreeMap::new();
            for root in &roots {
                walk(root, 0, &mut found);
            }
            let truncated = found.len() >= MAX_FILES;
            Scan { roots, files: found.into_values().collect(), truncated }
        })
        .await
        .unwrap()
    }
}

/// Every song below `dir`, by path, so a folder inside another adds nothing twice.
fn walk(dir: &Path, depth: usize, found: &mut BTreeMap<PathBuf, File>) {
    // A folder that can't be read (permissions, an unplugged drive) is skipped.
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        if found.len() >= MAX_FILES {
            return;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        // Hidden files start with one dot; "...And Justice for All" is a real name.
        if name.starts_with('.') && !name.starts_with("..") {
            continue;
        }
        let path = entry.path();
        let Ok(kind) = entry.file_type() else { continue };
        if kind.is_dir() && depth < MAX_DEPTH {
            walk(&path, depth + 1, found);
        } else if kind.is_file()
            && mime(&path).is_some()
            && let Ok(data) = entry.metadata()
        {
            let dir = dir.file_name().unwrap_or_default().to_string_lossy().into_owned();
            found.insert(path.clone(), File { path, name, dir, size: data.len() });
        }
    }
}

/// True if `file` is a song inside one of `roots`.
fn allowed(roots: &[PathBuf], file: &Path) -> bool {
    file.is_absolute()
        && mime(file).is_some()
        && !file.components().any(|part| part == Component::ParentDir)
        && roots.iter().any(|root| file.starts_with(root))
}

/// Answers part requests too: moving through a song is one.
pub async fn serve(app: &AppHandle, file: PathBuf, request: Request) -> Response {
    let ok = allowed(&app.state::<Library>().roots.lock().unwrap(), &file);
    let Some(mime) = mime(&file).filter(|_| ok) else {
        return StatusCode::FORBIDDEN.into_response();
    };
    match ServeFile::new_with_mime(file, &mime.parse().unwrap()).oneshot(request).await {
        Ok(response) => response.map(Body::new),
        Err(never) => match never {},
    }
}

#[tauri::command]
pub async fn local_scan(app: AppHandle) -> Scan {
    app.state::<Library>().scan().await
}

/// None if the user cancelled.
#[tauri::command]
pub async fn local_add_folder(app: AppHandle) -> Option<Scan> {
    let mut dialog = AsyncFileDialog::new().set_title("Choose a music folder");
    if let Some(window) = app.get_webview_window("main") {
        dialog = dialog.set_parent(&window);
    }
    let folder = dialog.pick_folder().await?.path().to_path_buf();
    let library = app.state::<Library>();
    library.change(|roots| {
        if !roots.contains(&folder) {
            roots.push(folder);
        }
    });
    Some(library.scan().await)
}

#[tauri::command]
pub async fn local_remove_folder(app: AppHandle, root: PathBuf) -> Scan {
    let library = app.state::<Library>();
    library.change(|roots| roots.retain(|r| *r != root));
    library.scan().await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn songs_are_listed_once_each_and_names_with_leading_dots_are_kept() {
        let root = std::env::temp_dir().join(format!("synapz-scan-{}", std::process::id()));
        let rock = root.join("Rock");
        let justice = rock.join("...And Justice for All");
        let song = justice.join("...One.mp3");
        std::fs::create_dir_all(&justice).unwrap();
        std::fs::create_dir_all(root.join(".hidden")).unwrap();
        for file in [
            &song,
            &rock.join("a.FLAC"),
            &rock.join("cover.jpg"),
            &root.join("._b.mp3"),
            &root.join(".hidden").join("c.mp3"),
        ] {
            std::fs::write(file, "x").unwrap();
        }
        let mut found = BTreeMap::new();
        walk(&root, 0, &mut found);
        walk(&rock, 0, &mut found);
        std::fs::remove_dir_all(&root).unwrap();
        assert_eq!(found.keys().collect::<Vec<_>>(), [&song, &rock.join("a.FLAC")]);
        assert_eq!(found[&song].dir, "...And Justice for All");
    }

    #[test]
    fn only_songs_under_a_chosen_folder_may_be_read() {
        let root = std::env::temp_dir().join("music");
        let ok = |file: PathBuf| allowed(std::slice::from_ref(&root), &file);
        assert!(ok(root.join("...Baby One More Time.mp3")));
        assert!(!ok(root.join("notes.txt")));
        assert!(!ok(root.join("..").join("secret.mp3")));
        assert!(!ok(root.with_file_name("music2").join("secret.mp3")));
        assert!(!ok("secret.mp3".into()));
    }
}
