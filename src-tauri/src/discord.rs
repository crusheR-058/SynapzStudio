//! Discord Rich Presence: "Listening to Synapz Music" on the user's profile.
//!
//! Talks to the Discord app over its local pipe, from a thread of its own.
//! Everything here is best effort: if Discord isn't running it keeps trying, and
//! nothing that goes wrong may affect playback.

use std::io::{self, Read, Write};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Deserialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager};

/// The app named "Synapz Music" at https://discord.com/developers/applications. This
/// id is a public identifier, safe to commit.
const CLIENT_ID: &str = "1523020362802270290";

/// Discord allows about 5 updates in 20 seconds, so a burst of skips and seeks is
/// sent as one, once it has been quiet for this long.
const QUIET: Duration = Duration::from_millis(700);
/// How often to look for Discord, or to check that it is still there.
const RETRY: Duration = Duration::from_secs(10);

const HANDSHAKE: u32 = 0;
const FRAME: u32 = 1;
const CLOSE: u32 = 2;
const PING: u32 = 3;

pub struct Discord {
    /// The activity to show; null for none.
    jobs: Mutex<Sender<Value>>,
    connected: Arc<AtomicBool>,
}

/// What the page sends (see src/lib/discord.ts).
#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Presence {
    title: String,
    artist: String,
    artwork: String,
    duration_sec: f64,
    position_sec: f64,
    is_playing: bool,
    play_url: Option<String>,
    listen_url: Option<String>,
}

pub fn connect() -> Discord {
    let (jobs, work) = channel();
    let connected = Arc::new(AtomicBool::new(false));
    let flag = connected.clone();
    std::thread::spawn(move || run(&work, &flag));
    Discord { jobs: Mutex::new(jobs), connected }
}

fn run(work: &Receiver<Value>, connected: &AtomicBool) {
    // Kept after it is sent, so a restarted Discord can be told again.
    let mut latest: Option<Value> = None;
    let mut pipe: Option<Box<dyn Pipe>> = None;
    let mut sent = false; // this Discord already has `latest`
    loop {
        if pipe.is_none() {
            pipe = open().ok();
            sent = false;
            connected.store(pipe.is_some(), Ordering::Relaxed);
        }
        if let Some(p) = &mut pipe {
            let done = match &latest {
                Some(activity) if !sent => show(p, activity),
                _ => ask(p, PING, &json!({})).map(drop),
            };
            match done {
                Ok(()) => sent = true,
                Err(_) => {
                    pipe = None;
                    connected.store(false, Ordering::Relaxed);
                }
            }
        }
        match work.recv_timeout(RETRY) {
            Ok(job) => {
                latest = Some(job);
                while let Ok(newer) = work.recv_timeout(QUIET) {
                    latest = Some(newer);
                }
                sent = false;
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
    }
}

trait Pipe: Read + Write + Send {}
impl<T: Read + Write + Send> Pipe for T {}

fn open() -> io::Result<Box<dyn Pipe>> {
    let mut pipe = (0..10)
        .find_map(|n| open_pipe(n).ok())
        .ok_or(io::ErrorKind::NotFound)?;
    ask(&mut pipe, HANDSHAKE, &json!({ "v": 1, "client_id": CLIENT_ID }))?;
    Ok(pipe)
}

#[cfg(windows)]
fn open_pipe(n: u8) -> io::Result<Box<dyn Pipe>> {
    let path = format!(r"\\.\pipe\discord-ipc-{n}");
    let pipe = std::fs::OpenOptions::new().read(true).write(true).open(path)?;
    Ok(Box::new(pipe))
}

#[cfg(unix)]
fn open_pipe(n: u8) -> io::Result<Box<dyn Pipe>> {
    let dir = ["XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"]
        .iter()
        .find_map(std::env::var_os)
        .unwrap_or_else(|| "/tmp".into());
    let path = std::path::Path::new(&dir).join(format!("discord-ipc-{n}"));
    Ok(Box::new(std::os::unix::net::UnixStream::connect(path)?))
}

fn show(pipe: &mut Box<dyn Pipe>, activity: &Value) -> io::Result<()> {
    let request = json!({
        "cmd": "SET_ACTIVITY",
        "args": { "pid": std::process::id(), "activity": activity },
        "nonce": now_ms().to_string(),
    });
    let answer = ask(pipe, FRAME, &request)?;
    if answer["evt"] == "ERROR" {
        eprintln!("[discord] refused: {}", answer["data"]["message"]);
    }
    Ok(())
}

/// Send one message and read the answer: a kind and a length, then JSON.
fn ask(pipe: &mut Box<dyn Pipe>, kind: u32, body: &Value) -> io::Result<Value> {
    let body = body.to_string();
    let mut message = Vec::with_capacity(8 + body.len());
    message.extend(kind.to_le_bytes());
    message.extend((body.len() as u32).to_le_bytes());
    message.extend(body.as_bytes());
    pipe.write_all(&message)?;

    let mut head = [0; 8];
    pipe.read_exact(&mut head)?;
    let kind = u32::from_le_bytes([head[0], head[1], head[2], head[3]]);
    let length = u32::from_le_bytes([head[4], head[5], head[6], head[7]]);
    if kind == CLOSE || length > 1 << 20 {
        return Err(io::ErrorKind::ConnectionAborted.into());
    }
    let mut answer = vec![0; length as usize];
    pipe.read_exact(&mut answer)?;
    Ok(serde_json::from_slice(&answer)?)
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64
}

fn clip(text: &str, max: usize, empty: &str) -> String {
    let text = text.trim();
    if text.is_empty() { empty.into() } else { text.chars().take(max).collect() }
}

fn activity(song: &Presence, now: u64) -> Value {
    // Discord refuses a title shorter than two characters. Padded with a letter that
    // has no visible shape, as a space could be trimmed off again.
    let mut title = clip(&song.title, 128, "Unknown track");
    if title.chars().count() < 2 {
        title.push('\u{3164}');
    }
    let is_web = |url: &str| url.starts_with("https://") || url.starts_with("http://");
    let mut activity = json!({
        "type": 2, // Listening
        "name": "Synapz Music",
        "details": title,
        "state": format!("by {}", clip(&song.artist, 120, "Unknown artist")),
        "assets": {
            // Either a web address or the name of an image uploaded in Discord's
            // developer portal; one that isn't there just doesn't show.
            "large_image": if is_web(&song.artwork) { &song.artwork } else { "synapz_logo" },
            "large_text": title,
            "small_image": if song.is_playing { "playing" } else { "paused" },
            "small_text": if song.is_playing { "Playing" } else { "Paused" },
        },
    });

    // At most two, and only web addresses. Discord shows them to people VIEWING the
    // profile and never to its owner, so testing them takes a second account. They
    // point at the website and not at synapz:// because a viewer may not have the
    // app; the page plays there or hands over to it.
    let links = [("▶ Play on Synapz", &song.play_url), ("🎧 Listen Along", &song.listen_url)];
    let buttons: Vec<Value> = links
        .into_iter()
        .filter_map(|(label, url)| Some((label, url.as_deref()?)))
        // Too long is dropped, not cut: half an address is a broken link.
        .filter(|(_, url)| url.starts_with("https://") && url.len() <= 512)
        .map(|(label, url)| json!({ "label": label, "url": url }))
        .collect();
    if !buttons.is_empty() {
        activity["buttons"] = buttons.into();
    }

    // Discord moves the bar by itself between these. Left out while paused, or it
    // would keep moving.
    if song.is_playing && song.duration_sec > 0.0 {
        let start = now - (song.position_sec.max(0.0) as u64 * 1000).min(now);
        activity["timestamps"] =
            json!({ "start": start, "end": start + song.duration_sec as u64 * 1000 });
    }
    activity
}

fn put(app: &AppHandle, activity: Value) {
    let _ = app.state::<Discord>().jobs.lock().unwrap().send(activity);
}

pub fn clear(app: &AppHandle) {
    put(app, Value::Null);
}

#[tauri::command]
pub fn set_presence(app: AppHandle, data: Presence) {
    put(&app, activity(&data, now_ms()));
}

#[tauri::command]
pub fn clear_presence(app: AppHandle) {
    clear(&app);
}

#[tauri::command]
pub fn discord_status(app: AppHandle) -> Value {
    let connected = app.state::<Discord>().connected.load(Ordering::Relaxed);
    json!({ "configured": true, "connected": connected })
}

#[test]
fn an_activity_is_one_discord_accepts() {
    let song = Presence {
        title: "X".into(),
        artwork: "https://i.ytimg.com/vi/a/hqdefault.jpg".into(),
        duration_sec: 200.0,
        position_sec: 30.0,
        is_playing: true,
        play_url: Some("https://example.com/play".into()),
        listen_url: Some("synapz://listen/abc".into()),
        ..Default::default()
    };
    let shown = activity(&song, 1_000_000);
    assert_eq!(shown["details"].as_str().unwrap().chars().count(), 2);
    assert_eq!(shown["state"], "by Unknown artist");
    assert_eq!(shown["assets"]["large_image"], song.artwork);
    assert_eq!(shown["timestamps"], json!({ "start": 970_000, "end": 1_170_000 }));
    assert_eq!(shown["buttons"].as_array().unwrap().len(), 1);

    let paused = activity(&Presence { artwork: "blob:x".into(), ..Default::default() }, 0);
    assert_eq!(paused["assets"]["large_image"], "synapz_logo");
    assert!(paused.get("timestamps").is_none() && paused.get("buttons").is_none());
}
