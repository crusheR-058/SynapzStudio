// What to call a song on screen.
//
// Most of the catalogue is YouTube uploads, whose titles are written for search:
// "Dekha Ek Khwab | Full Song | Silsila | Amitabh Bachchan | Rekha". Set large,
// the song's name has to stand alone, with the film and the singer under it.

import { sameArtist, withoutNoise } from './songmatch'
import type { Track } from './types'

export interface SongName {
  title: string
  /** The film (or whatever the upload names next) and the singer. */
  by: string
}

/** Search bait rather than a name: "New Hindi Song 2026", "90s Love Songs", "Love Hits". */
const TAG =
  /^(?=.*\b(?:new|latest|old|best|top|super|hits?|hindi|bollywood|punjabi|tamil|telugu|bengali|marathi|malayalam|kannada|bhojpuri|urdu|romantic|sad|love|party|dance|wedding|devotional|evergreen|classic|emotional|popular|lyrics|lo-?fi|\d{2,4}'?s?)\b).*\b(?:songs?|hits?|jukebox|mashup|bhajans?|ghazals?|gaane|status|collection|movie)(?:\s+(?:hd|4k|\d{4}))?$|^(?:latest|new|exclusive|punjabi|hindi|songs?|\d{4})$|^[@#"“]/i

/** A record label or channel, which is not who sings. */
const LABEL =
  /vevo$|^(?:(?:sony|universal|warner|zee) ?music|t-?series|saregama|yrf|tips|venus|shemaroo|speed records|geet mp3|desi)\b|\b(?:music|records|studios?|films|entertainments?|cassettes|official|channel|tv|series|classics|company|co\.?|lyrics|creations?|bollywood|productions?|media|digital|audio|vevo|songs|gaane|bhakti|regional|telugu|tamil|hindi|punjabi|south|topic)$/i

/** "LYRICAL:", "Full Video:" and the like in front of the name. */
const LEAD = /^(?:exclusive|lyrical|lyrics?|official|full|video|audio|song|hd|4k|\s)+\s*[:\-–—]\s*/i

const tidy = (s: string) =>
  s
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f\u2060]/gu, ' ')
    .replace(/\s#\p{L}\S*/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,:;.~–—-]+|[\s,:;~–—-]+$/g, '')

/** Is this piece of a title the credit? "Song ft. Artist" is not, though it names them. */
const isCredit = (piece: string, artist: string) =>
  sameArtist(piece.replace(/\s\(?(?:feat|ft)\b.*$/i, ''), artist)

export function songName(track: Pick<Track, 'source' | 'title' | 'artist'>): SongName {
  const { title: raw, artist } = track
  if (track.source !== 'youtube') return { title: raw, by: artist }

  let film = ''
  const pieces = raw
    // Brackets hold the film, a version worth keeping, or noise ("Official Video").
    // After noise something new starts: "Party All Night (Full Video) Boss".
    .replace(/\s*[([{]([^)\]}]*)[)\]}](?=(.{0,6}))/g, (_, inside: string, next: string) => {
      const from = inside.match(/^\s*from\s+["“'‘]?(.+?)["”'’]?\s*$/i)
      if (from) film = from[1]
      const kept = from ? '' : tidy(withoutNoise(inside))
      if (kept && !TAG.test(kept) && !/^(?:official|full|lyric|hd|4k|song$)/i.test(kept)) return ` (${kept}) `
      return /^\s*(?:ft|feat)\b/i.test(next) ? ' ' : ' | '
    })
    .split(/[|•｜]+/)
    .map((p) => tidy(withoutNoise(tidy(p).replace(LEAD, ''))).replace(/\s+(?:movie|film)$/i, ''))
    .filter(Boolean)

  const named = pieces.filter((p) => !TAG.test(p))
  // Some uploads open with the singer: "Karan Aujla | Chithiyaan".
  if (named.length > 1 && isCredit(named[0], artist)) named.shift()
  const main = named[0] ?? (pieces[0] || raw)

  // "JAWAN: Chaleya"
  const [, caps = '', rest = ''] = main.match(/^((?:[A-Z\d]+\s?){1,3}):\s(.+)$/) ?? []
  if (/[A-Z]{3}/.test(caps)) film ||= caps[0] + caps.slice(1).toLowerCase()

  // "Artist - Song" or "Song - Film". Only the artist and noise go.
  const parts = (film && rest ? rest : main).split(/(\s[-–—]+\s|[–—]\s|\s?:\s)/)
  let title = ''
  for (let i = 0; i < parts.length; i += 2) {
    const part = tidy(withoutNoise(parts[i]))
    if (!part || TAG.test(part) || (parts.length > 1 && isCredit(part, artist))) continue
    title += title ? parts[i - 1] + part : part
  }
  title ||= main
  // "Aahista Aahista Song | Bachna Ae Haseeno"
  if (pieces.length > 1 && !TAG.test(title)) title = title.replace(/(.\s\S.*)\s+song$/i, '$1')

  const singer = LABEL.test(artist.trim()) ? '' : artist
  const others = named.slice(1).filter((p) => !LABEL.test(p) && !isCredit(p, artist))
  // A list of names is the cast, which only helps when nobody else is named.
  film ||= others.find((p) => !p.includes(',')) ?? (singer ? '' : (others[0] ?? ''))
  return {
    title: title.replace(/^["“'‘](.+)["”'’]$/, '$1'),
    by: [film, singer].filter(Boolean).join(' · ') || artist,
  }
}
