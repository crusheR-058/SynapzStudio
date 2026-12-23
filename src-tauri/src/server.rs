//! The app's own web server: the built page, and the routes it calls.
//!
//! A web page elsewhere can't read our answers, but its requests would still start
//! work here, and a domain name pointed at 127.0.0.1 would even count as same-origin.
//! So the Host must be ours, and only our own pages may call the API.

use std::path::PathBuf;
use std::time::Duration;

use axum::extract::{Path, Query, Request, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::middleware::{Next, from_fn};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::get;
use axum::{Json, Router};
use reqwest::Client;
use serde::Deserialize;
use serde_json::{Value, json};
use tauri::path::BaseDirectory;
use tauri::{AppHandle, Manager};
use tokio::net::TcpListener;

use crate::{Error, local, spotify, ytdlp};

#[derive(Clone)]
struct Shared {
    app: AppHandle,
    client: Client,
    ytdlp: PathBuf,
}

/// Loopback only: nothing else on the network may reach this server.
pub async fn listen(port: u16) -> std::io::Result<TcpListener> {
    TcpListener::bind(("127.0.0.1", port)).await
}

pub fn run(app: AppHandle, listener: TcpListener, port: u16) {
    let program = if cfg!(windows) { "bin/yt-dlp.exe" } else { "bin/yt-dlp" };
    let shared = Shared {
        ytdlp: app.path().resolve(program, BaseDirectory::Resource).unwrap_or_default(),
        client: Client::builder().connect_timeout(Duration::from_secs(10)).build().unwrap_or_default(),
        app,
    };
    let routes = Router::new()
        .route("/api/health", get(async || Json(json!({ "ok": true, "runtime": "local" }))))
        .route("/api/spotify/playlist", get(playlist))
        .route("/api/local/{path}", get(local_file))
        .route("/yt/search", get(search))
        .route("/yt/mix", get(mix))
        .route("/mini", get(async || Html(include_str!("mini.html"))))
        .fallback(get(page))
        .layer(from_fn(move |request: Request, next: Next| async move {
            if allowed(request.uri().path(), request.headers(), port) {
                next.run(request).await
            } else {
                StatusCode::FORBIDDEN.into_response()
            }
        }))
        .with_state(shared);
    tauri::async_runtime::spawn(async move {
        if let Err(err) = axum::serve(listener, routes).await {
            eprintln!("[synapz] the server stopped: {err}");
        }
    });
}

fn allowed(path: &str, headers: &HeaderMap, port: u16) -> bool {
    let get = |name: &str| headers.get(name).map(|v| v.to_str().unwrap_or("?"));
    let Some(host) = get("host") else { return false };
    if host != format!("localhost:{port}") && host != format!("127.0.0.1:{port}") {
        return false;
    }
    let api = path.starts_with("/api/") || path.starts_with("/yt/");
    !api || matches!(get("sec-fetch-site"), None | Some("same-origin" | "none"))
        && get("origin").is_none_or(|origin| origin == format!("http://{host}"))
}

/// The built page, and index.html for any address the page handles itself.
async fn page(State(shared): State<Shared>, request: Request) -> Response {
    let path = request.uri().path();
    if path.starts_with("/api/") || path.starts_with("/yt/") {
        return StatusCode::NOT_FOUND.into_response();
    }
    match shared.app.asset_resolver().get(path.into()) {
        Some(asset) => {
            let head = [(header::CONTENT_TYPE, asset.mime_type), (header::CACHE_CONTROL, "no-cache".into())];
            (head, asset.bytes).into_response()
        }
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

#[derive(Deserialize)]
struct SpotifyLink {
    #[serde(default)]
    url: String,
}

async fn playlist(State(shared): State<Shared>, Query(link): Query<SpotifyLink>) -> Response {
    spotify::answer(&shared.client, &link.url).await
}

#[derive(Deserialize)]
struct Search {
    #[serde(default)]
    q: String,
    #[serde(default)]
    n: String,
}

async fn search(State(shared): State<Shared>, Query(asked): Query<Search>) -> Response {
    let words = asked.q.trim();
    if words.is_empty() {
        return Json(json!([])).into_response();
    }
    let count = asked.n.parse().unwrap_or(20).clamp(1, 50);
    found(ytdlp::search(shared.ytdlp, words, count).await)
}

#[derive(Deserialize)]
struct Song {
    #[serde(default)]
    id: String,
}

async fn mix(State(shared): State<Shared>, Query(song): Query<Song>) -> Response {
    found(ytdlp::mix(shared.ytdlp, &song.id).await)
}

fn found(songs: Result<Value, Error>) -> Response {
    match songs {
        Ok(songs) => Json(songs).into_response(),
        Err(err) => {
            let body = Json(json!({ "error": err.to_string() }));
            (StatusCode::INTERNAL_SERVER_ERROR, body).into_response()
        }
    }
}

async fn local_file(
    State(shared): State<Shared>,
    Path(path): Path<PathBuf>,
    request: Request,
) -> Response {
    local::serve(&shared.app, path, request).await
}

#[test]
fn only_our_own_pages_get_an_answer() {
    let ok = |path: &str, headers: &[(&'static str, &'static str)]| {
        let headers = headers.iter().map(|(k, v)| (k.parse().unwrap(), v.parse().unwrap())).collect();
        allowed(path, &headers, 8787)
    };
    let us = ("host", "localhost:8787");
    assert!(ok("/", &[us]));
    assert!(ok("/yt/search", &[us, ("sec-fetch-site", "same-origin"), ("origin", "http://localhost:8787")]));
    assert!(ok("/yt/search", &[("host", "127.0.0.1:8787")]));
    assert!(ok("/", &[us, ("sec-fetch-site", "cross-site")]));
    assert!(!ok("/yt/search", &[us, ("sec-fetch-site", "cross-site")]));
    assert!(!ok("/api/health", &[us, ("origin", "https://example.com")]));
    assert!(!ok("/", &[("host", "example.com:8787")]));
    assert!(!ok("/", &[("host", "localhost:8788")]));
    assert!(!ok("/", &[]));
}
