//! YouTube searches and song mixes through the bundled yt-dlp, which needs no key.

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;

use serde_json::{Value, json};
use tokio::process::Command;
use tokio::sync::Semaphore;

use crate::Error;

const TIMEOUT: Duration = Duration::from_secs(25);

// Every lookup is a whole process, so only a few run at once and the line behind them
// is limited too.
const MAX_RUNNING: usize = 4;
const MAX_WAITING: usize = 40;
static RUNNING: Semaphore = Semaphore::const_new(MAX_RUNNING);
static ASKED: AtomicUsize = AtomicUsize::new(0);

pub async fn search(program: PathBuf, words: &str, count: usize) -> Result<Value, Error> {
    let found = run(program, vec![format!("ytsearch{count}:{words}")]).await?;
    Ok(songs(&found))
}

/// YouTube's endless list of songs related to a video. The id goes into an address
/// given to yt-dlp, so only a real one is accepted.
pub async fn mix(program: PathBuf, id: &str) -> Result<Value, Error> {
    let ok = |c: char| c.is_ascii_alphanumeric() || c == '_' || c == '-';
    if !(6..=20).contains(&id.len()) || !id.chars().all(ok) {
        return Ok(json!([]));
    }
    let url = format!("https://www.youtube.com/watch?v={id}&list=RD{id}");
    let found = run(program, vec!["--playlist-end".into(), "40".into(), url]).await?;
    Ok(songs(&found))
}

fn songs(found: &Value) -> Value {
    let entries = found["entries"].as_array().map_or(&[][..], Vec::as_slice);
    let songs = entries.iter().filter_map(|e| {
        let id = e["id"].as_str()?;
        let text = |key: &str| e[key].as_str().filter(|t| !t.is_empty());
        let uploader = text("uploader").or(text("channel")).unwrap_or("YouTube");
        Some(json!({
            "id": id,
            "title": text("title").unwrap_or("Untitled"),
            "uploader": uploader.strip_suffix("Topic").map_or(uploader, |name| {
                name.trim_end().strip_suffix('-').map_or(uploader, str::trim_end)
            }),
            "duration": e["duration"].as_f64().unwrap_or(0.0),
            "views": e["view_count"].as_u64().unwrap_or(0),
            "thumb": format!("https://i.ytimg.com/vi/{id}/hqdefault.jpg"),
        }))
    });
    songs.collect()
}

async fn run(program: PathBuf, args: Vec<String>) -> Result<Value, Error> {
    // On a task of its own: a page that stops waiting must not stop the cleaning up.
    tokio::spawn(async move {
        let _place = Place::take()?;
        let _slot = RUNNING.acquire().await?;
        // It unpacks into the temp folder and can't tidy up after being killed, so each
        // run gets a folder of its own that is always removed.
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let n = NEXT.fetch_add(1, Ordering::Relaxed);
        let temp = std::env::temp_dir().join(format!("synapz-yt-{}-{n}", std::process::id()));
        std::fs::create_dir_all(&temp)?;
        let result = run_in(&temp, &program, &args).await;
        tokio::spawn(async move {
            // Windows holds on to a program's files for a moment after it ends.
            for _ in 0..5 {
                if std::fs::remove_dir_all(&temp).is_ok() {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(500)).await;
            }
        });
        result
    })
    .await?
}

/// One place among those running and waiting.
struct Place;
impl Place {
    fn take() -> Result<Self, Error> {
        if ASKED.fetch_add(1, Ordering::Relaxed) >= MAX_RUNNING + MAX_WAITING {
            ASKED.fetch_sub(1, Ordering::Relaxed);
            return Err("Too many searches at once".into());
        }
        Ok(Self)
    }
}
impl Drop for Place {
    fn drop(&mut self) {
        ASKED.fetch_sub(1, Ordering::Relaxed);
    }
}

async fn run_in(temp: &Path, program: &Path, args: &[String]) -> Result<Value, Error> {
    let mut command = Command::new(program);
    command
        // Short network limits, so it mostly gives up by itself before the timeout.
        .args(["--socket-timeout", "10", "--extractor-retries", "1"])
        .args(["--flat-playlist", "-J", "--no-warnings", "--ignore-config"])
        .args(args)
        .envs([("TMP", temp), ("TEMP", temp), ("TMPDIR", temp)])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    command.creation_flags(NO_WINDOW);
    let child = command.spawn()?;
    let id = child.id();
    let Ok(output) = tokio::time::timeout(TIMEOUT, child.wait_with_output()).await else {
        if let Some(id) = id {
            kill(id).await;
        }
        return Err("yt-dlp timed out".into());
    };
    let output = output?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().into());
    }
    Ok(serde_json::from_slice(&output.stdout)?)
}

#[cfg(windows)]
const NO_WINDOW: u32 = 0x0800_0000;

/// yt-dlp unpacks itself and starts a second process that does the work. Ending only
/// the first leaves that one running.
#[cfg(windows)]
async fn kill(id: u32) {
    let _ = Command::new("taskkill")
        .args(["/pid", &id.to_string(), "/T", "/F"])
        .creation_flags(NO_WINDOW)
        .output()
        .await;
}

/// The first process passes this signal on to the second.
#[cfg(unix)]
async fn kill(id: u32) {
    let _ = Command::new("kill").arg(id.to_string()).output().await;
}

#[test]
fn entries_become_songs() {
    let found = json!({ "entries": [
        null,
        { "id": "a1", "title": "Tum Hi Ho", "uploader": "Arijit Singh - Topic", "duration": 262.0, "view_count": 5 },
        { "id": "b2", "title": null, "uploader": null, "channel": "Hot Topic", "duration": null },
    ]});
    let songs = songs(&found);
    assert_eq!(songs.as_array().unwrap().len(), 2);
    assert_eq!(songs[0]["uploader"], "Arijit Singh");
    assert_eq!(songs[1]["uploader"], "Hot Topic");
    assert_eq!(songs[1]["title"], "Untitled");
    assert_eq!(songs[1]["thumb"], "https://i.ytimg.com/vi/b2/hqdefault.jpg");
}
