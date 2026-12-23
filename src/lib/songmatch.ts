// Is this upload that song?
//
// Spotify imports and lyrics start from a clean credit ("Tum Hi Ho" by "Arijit
// Singh") and get back uploads named by whoever posted them ("Tum Hi Ho Full
// Video Song | Aashiqui 2 | Arijit Singh" on the channel "T-Series"). A search
// always returns something, so a result counts only when it names both the song
// and one of its artists.

export interface Credit {
  title: string
  artist: string
}

/** Lower-case words of any script: punctuation and Latin accents don't count. */
export function plain(s: string): string {
  return (
    s
      // Joiners (U+200B to U+200D) sit inside Indic words, apostrophes inside English ones.
      .replace(/['’‘`\u200b-\u200d]/g, '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim()
  )
}

const squash = (s: string) => plain(s).replace(/ /g, '')

/** What separates the pieces of an upload's title: "Artist - Song (feat. X) | Film". */
const SEPARATOR = /[|•·:()[\]{}–—"“”「」『』【】]|\s-+|-+\s|\s(?:feat|ft|featuring)\b\.?/i

const NOISE =
  /(?:^|\s)(?:(?:official|full(?=\s)|with(?=\s+lyric)|music(?=\s+(?:video|audio))|(?:official|full|lyrical|video|audio|hd|4k)\s+song|lyrical|lyrics?|video|audio|hd|4k|m\/?v|visuali[sz]er|remaster(?:ed)?(?:\s+\d{4})?|\d{4}\s+remaster)(?:\s+|$))+$/i

/** Drop a closing "Full Video Song", "Official Audio", "Lyrics"… Empty when that is all there is. */
export const withoutNoise = (s: string) => s.trim().replace(NOISE, '').trim()

/** The separate names in an artist credit, ready to compare, plus the credit as a whole. */
export function artistNames(credit: string): string[] {
  return [credit, ...credit.split(/[,;|/•·&+()]|\s(?:x|and|with|vs\.?|feat\.?|ft\.?|featuring)\s/i)]
    .map((n) => plain(n).replace(/(?:\s(?:official|topic|channel)|\s?vevo)+$/, '').replace(/ /g, ''))
    .filter(Boolean)
}

export function sameArtist(a: string, b: string): boolean {
  const names = artistNames(b)
  return artistNames(a).some((n) => names.includes(n))
}

/** Is `name` (words run together) spelled out by whole words somewhere in `text`? */
function mentions(text: string, name: string): boolean {
  const words = plain(text).split(' ')
  return words.some((_, i) => {
    let run = ''
    for (let j = i; j < words.length && run.length < name.length; j++) run += words[j]
    return run === name
  })
}

/** A song title without its version notes: "Tum Hi Ho (From "Aashiqui 2")", "Hey Jude - Remastered". */
export function songTitle(title: string): string {
  return (
    plain(
      title
        .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
        .replace(/\s[-–—]\s.*$/, '')
        .replace(/\s(?:feat|ft)\.?\s.*$/i, ''),
    ) || plain(title)
  )
}

export function isSameSong(song: Credit, upload: Credit): boolean {
  const title = songTitle(song.title)
  const artists = artistNames(song.artist)
  const channel = artistNames(upload.artist)
  if (!title || !artists.some((a) => channel.includes(a) || mentions(upload.title, a))) return false

  // A film named in quotes is not the title: 'Bekhayali (From "Kabir Singh")'.
  const parts = upload.title
    .replace(/\bfrom\s*["“]/gi, 'from ')
    .split(SEPARATOR)
    .filter((p) => plain(p))
  // The artist's name in front is not the title, unless nothing else is
  // ("Iron Maiden - Iron Maiden").
  const credit = parts.findIndex((p) => artists.includes(squash(p)))
  if (credit >= 0 && parts.length > 1) parts.splice(credit, 1)
  // The title ends at the first "Full Song" or "(Official Video)". The film and
  // the cast come after it, and a film often shares its name with another song.
  const end = parts.findIndex(
    (p, i) => withoutNoise(p) !== p.trim() && parts.slice(0, i + 1).some(withoutNoise),
  )
  if (end >= 0) parts.length = end + 1

  return [upload.title, ...parts].some((part) => {
    const whole = plain(part)
    const bare = plain(withoutNoise(part))
    if (whole === title || bare === title) return true
    // "Tum Hi Ho Aashiqui 2 Full Video Song": the film often follows the title
    // with nothing in between. One word is too little to go on.
    return bare !== whole && title.includes(' ') && bare.startsWith(`${title} `)
  })
}
