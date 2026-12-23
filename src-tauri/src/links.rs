//! synapz:// links.
//!
//!   synapz://auth-callback?...   finish a Google sign-in
//!   synapz://listen/<code>       join a Listen Along session
//!   synapz://play/<source>/<id>  play one track
//!
//! A link can arrive before the page can take it: a cold start opened BY the link, a
//! window still loading, or no window at all. So every link parks here, by kind, and
//! leaves only once the page has said it is listening (see bridge.js) or asks for it.

use std::collections::{HashMap, HashSet};
use std::sync::Mutex;

use tauri::{AppHandle, Manager, Url};
use tauri_plugin_deep_link::DeepLinkExt;

#[derive(Default)]
pub struct Links {
    /// The newest link of each kind.
    parked: Mutex<HashMap<String, String>>,
    /// Kinds the current page has a listener for.
    listening: Mutex<HashSet<String>>,
}

pub fn init(app: &AppHandle) {
    // An installed app is registered by its installer.
    #[cfg(all(dev, any(windows, target_os = "linux")))]
    let _ = app.deep_link().register_all();

    let handle = app.clone();
    app.deep_link().on_open_url(move |event| {
        for url in event.urls() {
            arrived(&handle, &url);
        }
    });
    // Cold start: the link that opened the app came before anyone could listen.
    for url in app.deep_link().get_current().ok().flatten().unwrap_or_default() {
        arrived(app, &url);
    }
}

fn arrived(app: &AppHandle, url: &Url) {
    let Some((kind, payload)) = sort(url) else { return };
    app.state::<Links>().parked.lock().unwrap().insert(kind.into(), payload);
    deliver(app, kind);
    crate::show_window(app);
}

/// Which kind of link it is, and what the page needs from it.
fn sort(url: &Url) -> Option<(&'static str, String)> {
    let path = url.path().trim_matches('/');
    match url.host_str() {
        Some("listen") => (!path.is_empty()).then(|| ("listen", path.to_string())),
        // Path and query, so the page reads it with the same code as a web address.
        Some("play") => (!path.is_empty()).then(|| {
            let query = url.query().map(|q| format!("?{q}")).unwrap_or_default();
            ("play", format!("/play/{path}{query}"))
        }),
        // Anything else is taken as the return from signing in.
        _ => Some(("oauth", url.to_string())),
    }
}

fn deliver(app: &AppHandle, kind: &str) {
    let links = app.state::<Links>();
    if links.listening.lock().unwrap().contains(kind)
        && let Some(payload) = links.parked.lock().unwrap().remove(kind)
    {
        crate::send(app, "main", kind, payload);
    }
}

pub fn page_left(app: &AppHandle) {
    app.state::<Links>().listening.lock().unwrap().clear();
}

#[tauri::command]
pub fn link_listening(app: AppHandle, kind: String, on: bool) {
    let links = app.state::<Links>();
    if on {
        links.listening.lock().unwrap().insert(kind.clone());
        deliver(&app, &kind);
    } else {
        links.listening.lock().unwrap().remove(&kind);
    }
}

#[tauri::command]
pub fn take_link(app: AppHandle, kind: String) -> Option<String> {
    app.state::<Links>().parked.lock().unwrap().remove(&kind)
}

#[test]
fn links_are_sorted_by_what_they_open() {
    let of = |s: &str| sort(&Url::parse(s).unwrap());
    assert_eq!(of("synapz://listen/ab12cd/"), Some(("listen", "ab12cd".into())));
    assert_eq!(
        of("synapz://play/youtube/abc?t=A%20B&a=C"),
        Some(("play", "/play/youtube/abc?t=A%20B&a=C".into()))
    );
    assert_eq!(of("synapz://listen/"), None);
    let back = "synapz://auth-callback?code=1#x";
    assert_eq!(of(back), Some(("oauth", back.into())));
}
