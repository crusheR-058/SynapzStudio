// The songs in Home's pictures. Home has one layout, which never changes; the songs
// in it do, once a day, and never to the one that was played last.

import { dayNum } from './recap'
import type { Track } from './types'

export interface SongFrame {
  track: Track
  /** Which frame of its video to show, 1 to 3. */
  scene: number
}

// Picked by eye: songs with a frame that still looks good at the size of a tile.
// An odd number in each, or the pick of the day would only get to every other one.
const BOLLYWOOD: [id: string, scene: number][] = [
  ['VAdGW7QDJiU', 3], // Chaleya
  ['FttSajhS3dU', 1], // Chikiri Chikiri
  ['3qpxJEp4Ec4', 2], // Kudmayi
  ['e_vl5aFXB4Q', 3], // Akh Lad Jaave
  ['11OWuPcElJw', 3], // Zihaal e Miskin
  ['GX9x62kFsVU', 1], // Gehra Hua
  ['_KhQT-LGb-4', 1], // Aankh Marey
  ['nDjloeIB3Pc', 1], // Sitaare
  ['caoGNx1LF2Q', 1], // Ghagra
  ['BzcKINXf-rs', 3], // Chogada
  ['D1F-6BbhYAo', 2], // Jag Se Laaj
  ['MJyKN-8UncM', 2], // Shayad
  ['4dsFQFCvVGU', 1], // Kajra Re
  ['hejXc_FSYb8', 3], // Tere Bin
  ['vJQMhj6WYZA', 2], // Barbaadiyan
  ['zo3ZWhZ4g2o', 1], // Hellallallo
  ['HoCwa6gnmM0', 2], // Nashe Si Chadh Gayi
  ['VOLKJJvfAbg', 3], // Bekhayali
  ['1ZL5TreJAHk', 2], // Ya Baba
  ['d0x2UbhbdmY', 1], // Hasi
  ['jCEdTq3j-0U', 2], // Gallan Goodiyaan
  ['RemShT6JAHw', 3], // Tum Hi Aana
  ['joD56Ln8e64', 3], // Hasee Toh Phasee
]
const HOLLYWOOD: [id: string, scene: number][] = [
  ['7wtfhZwyrcc', 3], // Believer
  ['YykjpeuMNEk', 3], // Hymn For The Weekend
  ['DkeiKbqa02g', 2], // One Kiss
  ['BPNTC7uZYrI', 2], // Up&Up
  ['adLGHcj_fmA', 1], // Leave the Door Open
  ['961v0E3b01g', 3], // Miracle
  ['1G4isv_Fylg', 3], // Paradise
  ['ZmDBbnmKpqQ', 1], // drivers license
  ['m7Bc3pLyij0', 1], // Happier
  ['gOsM-DYAEhY', 2], // Whatever It Takes
  ['P3cffdsEXXw', 3], // Golden
  ['kOkQ4T5WO9E', 3], // This Is What You Came For
  ['kPa7bsKwL-c', 1], // Die With A Smile
  ['av5JD1dfj_c', 2], // Dancing With A Stranger
  ['VPRjCeoBqrI', 3], // A Sky Full Of Stars
  ['m4_9TFeMfJE', 1], // Paint The Town Red
  ['qN4ooNx77u0', 3], // Sign of the Times
  ['90RLzVUuXe4', 3], // I'm Good (Blue)
  ['IcrbM1l_BoI', 2], // Wake Me Up
  ['vBynw9Isr28', 3], // Abracadabra
  ['JgDNFQ2RaLQ', 1], // Sapphire
  ['TO-_3tck2tg', 3], // Bones
  ['8j9zMok6two', 2], // Malibu
  ['UqyT8IEBkvY', 3], // 24K Magic
  ['Io0fBr1XBUA', 2], // Don't Let Me Down
  ['aS1no1myeTM', 3], // Midnight Sky
  ['G7KNmW9a75Y', 1], // Flowers
  ['09R8_2nJtjg', 3], // Sugar
  ['dT2owtxkU8k', 3], // There's Nothing Holdin' Me Back
]

// A song that a new harvest of the catalogue has dropped is left out.
const find = (list: [string, number][], catalogue: Track[]): SongFrame[] =>
  list.flatMap(([id, scene]) => {
    const track = catalogue.find((t) => t.id === id)
    return track ? [{ track, scene }] : []
  })

export type Picks = Record<'pick' | 'bollywood' | 'hollywood', SongFrame>

/** Finds the songs of the lists above in the two catalogues. */
export function makePicks(catalogue: Record<'bollywood' | 'hollywood', Track[]>) {
  const bollywood = find(BOLLYWOOD, catalogue.bollywood)
  const hollywood = find(HOLLYWOOD, catalogue.hollywood)
  const on = (list: SongFrame[], n: number) => list[n % list.length]
  return {
    /** Today's songs: the pick of the day, and one for the tile of each catalogue. */
    picksFor(now = Date.now()): Picks {
      const day = dayNum(now)
      return {
        // The two take turns. Some days ahead of the tiles, so it is never one of theirs.
        pick: on(day % 2 ? hollywood : bollywood, day + 9),
        bollywood: on(bollywood, day),
        hollywood: on(hollywood, day),
      }
    },
    /** One of the songs, and after it all the others in its language. */
    playFrom(song: SongFrame): Track[] {
      const list = bollywood.includes(song) ? bollywood : hollywood
      const at = list.indexOf(song)
      return [...list.slice(at), ...list.slice(0, at)].map((s) => s.track)
    },
  }
}
