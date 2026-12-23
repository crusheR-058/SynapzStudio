//! Reads the song list of a public Spotify playlist, album or track, so the page can
//! find the same songs in our own sources. The hosted site does the same thing in
//! lib/spotify.mjs.
//!
//! It comes from the page Spotify offers for embedding, which needs no account. That
//! page lists at most 100 songs, so a longer playlist comes back `truncated`.

use std::sync::LazyLock;

use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use regex::Regex;
use reqwest::Client;
use serde_json::{Value, json};

const EMBED_MAX: usize = 100;

enum Failure {
    BadUrl,
    NotFound,
    Other,
}

impl From<reqwest::Error> for Failure {
    fn from(err: reqwest::Error) -> Self {
        if err.status() == Some(reqwest::StatusCode::NOT_FOUND) { Self::NotFound } else { Self::Other }
    }
}

pub async fn answer(client: &Client, url: &str) -> Response {
    let (status, error) = match import(client, url).await {
        Ok(list) => return Json(list).into_response(),
        Err(Failure::BadUrl) => (StatusCode::BAD_REQUEST, "That isn’t a Spotify link."),
        Err(Failure::NotFound) => (StatusCode::NOT_FOUND, "Playlist not found — is it public?"),
        Err(Failure::Other) => {
            (StatusCode::BAD_GATEWAY, "Couldn’t read that playlist (make sure it’s public).")
        }
    };
    (status, Json(json!({ "error": error }))).into_response()
}

async fn import(client: &Client, url: &str) -> Result<Value, Failure> {
    let (kind, id) = parse(url).ok_or(Failure::BadUrl)?;
    let page = read(client, &format!("https://open.spotify.com/embed/{kind}/{id}")).await?;
    let mut list = songs(&page, &kind).ok_or(Failure::NotFound)?;
    let listed = list["tracks"].as_array().map_or(0, Vec::len);
    if listed >= EMBED_MAX {
        // Its own page says how long the playlist really is; an album's doesn't. Not
        // knowing, at the limit, almost always means there is more.
        let page = read(client, &format!("https://open.spotify.com/{kind}/{id}")).await;
        let full = page.ok().and_then(|p| song_count(&p)).unwrap_or(0);
        list["total"] = full.max(listed).into();
        list["truncated"] = (full == 0 || full > listed).into();
    }
    Ok(list)
}

async fn read(client: &Client, url: &str) -> Result<String, reqwest::Error> {
    client
        .get(url)
        .header("user-agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)")
        .header("accept-language", "en")
        .send()
        .await?
        .error_for_status()?
        .text()
        .await
}

fn parse(url: &str) -> Option<(String, String)> {
    static LINK: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r"(?i-u)(?:open\.spotify\.com/(?:intl-[a-z]+/)?|spotify:)(playlist|album|track)[/:]([a-z0-9]+)",
        )
        .unwrap()
    });
    let found = LINK.captures(url)?;
    Some((found[1].to_ascii_lowercase(), found[2].to_string()))
}

fn song_count(page: &str) -> Option<usize> {
    let (_, rest) = page.split_once(r#"name="music:song_count" content=""#)?;
    rest.split_once('"')?.0.parse().ok()
}

/// The page carries its data as JSON in a script element.
fn songs(page: &str, kind: &str) -> Option<Value> {
    let (_, rest) = page.split_once(r#"<script id="__NEXT_DATA__" type="application/json">"#)?;
    let data: Value = serde_json::from_str(rest.split_once("</script>")?.0).ok()?;
    let entity = &data["props"]["pageProps"]["state"]["data"]["entity"];
    let text = |v: &Value| v.as_str().unwrap_or_default().to_string();
    let song = |v: &Value, artist: String| {
        let title = text(&v["title"]);
        (!title.is_empty()).then(|| {
            json!({ "title": title, "artist": artist, "durationMs": v["duration"].as_u64().unwrap_or(0) })
        })
    };

    let mut tracks: Vec<Value> = entity["trackList"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|t| song(t, text(&t["subtitle"])))
        .collect();
    // A single song has no list, and names its artists in one instead of a subtitle.
    if tracks.is_empty() && kind == "track" {
        let artists = entity["artists"].as_array().into_iter().flatten();
        let artists: Vec<String> = artists.map(|a| text(&a["name"])).filter(|a| !a.is_empty()).collect();
        let subtitle = text(&entity["subtitle"]);
        let artist = if subtitle.is_empty() { artists.join(", ") } else { subtitle };
        tracks.extend(song(entity, artist));
    }
    if tracks.is_empty() {
        return None;
    }

    let name = [&entity["title"], &entity["name"]].into_iter().map(text).find(|n| !n.is_empty());
    let covers = [&entity["coverArt"]["sources"], &entity["visualIdentity"]["image"]];
    let cover = covers.into_iter().filter_map(Value::as_array).find_map(|c| c.last());
    Some(json!({
        "kind": kind,
        "name": name.unwrap_or_else(|| "Spotify".into()),
        "image": cover.map(|c| text(&c["url"])).unwrap_or_default(),
        "total": tracks.len(),
        "truncated": false,
        "tracks": tracks,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn links_of_every_shape_are_read() {
        let is = |url: &str, kind: &str, id: &str| {
            assert_eq!(parse(url), Some((kind.into(), id.into())), "{url}");
        };
        is("https://open.spotify.com/playlist/37i9dQ?si=x", "playlist", "37i9dQ");
        is("https://open.spotify.com/intl-de/Album/4aB", "album", "4aB");
        is(" spotify:track:7xY ", "track", "7xY");
        assert_eq!(parse("https://example.com/playlist/1"), None);
        assert_eq!(parse("https://open.spotify.com/artist/1"), None);
    }

    #[test]
    fn a_page_becomes_a_song_list() {
        let page = |entity: Value| {
            let data = json!({ "props": { "pageProps": { "state": { "data": { "entity": entity } } } } });
            format!(r#"<p><script id="__NEXT_DATA__" type="application/json">{data}</script>"#)
        };
        let list = page(json!({
            "title": "Mix",
            "coverArt": { "sources": [{ "url": "small" }, { "url": "big" }] },
            "trackList": [{ "title": "A", "subtitle": "B, C", "duration": 1000 }, { "title": "" }],
        }));
        let list = songs(&list, "playlist").unwrap();
        assert_eq!(list["image"], "big");
        assert_eq!(list["tracks"], json!([{ "title": "A", "artist": "B, C", "durationMs": 1000 }]));

        let one = page(json!({ "title": "A", "artists": [{ "name": "B" }, { "name": "C" }] }));
        assert_eq!(songs(&one, "track").unwrap()["tracks"][0]["artist"], "B, C");
        assert!(songs(&page(json!({ "title": "Empty" })), "playlist").is_none());
        assert_eq!(song_count(r#"<meta name="music:song_count" content="213">"#), Some(213));
    }
}
