import { test } from 'node:test'
import assert from 'node:assert/strict'
import { songName } from '../src/lib/songname'

const name = (title: string, artist: string) => {
  const { title: t, by } = songName({ source: 'youtube', title, artist })
  return [t, by]
}

test('finds the song and the film in an upload title', () => {
  assert.deepEqual(
    name('Dekha Ek Khwab | Full Song | Silsila | Amitabh Bachchan | Rekha', 'Lata Mangeshkar'),
    ['Dekha Ek Khwab', 'Silsila · Lata Mangeshkar'],
  )
  assert.deepEqual(
    name('Lyrical : Senorita | Zindagi Na Milegi Dobara | Farhan Akhtar, Hrithik Roshan', 'T-Series'),
    ['Senorita', 'Zindagi Na Milegi Dobara'],
  )
  assert.deepEqual(name('Tum Hi Ho (From "Aashiqui 2")', 'Arijit Singh'), [
    'Tum Hi Ho',
    'Aashiqui 2 · Arijit Singh',
  ])
  assert.deepEqual(
    name('Aahista Aahista Song | Bachna Ae Haseeno | Ranbir Kapoor, Minissha Lamba', 'Lucky Ali'),
    ['Aahista Aahista', 'Bachna Ae Haseeno · Lucky Ali'],
  )
})

test('drops the singer from the name, and search bait', () => {
  assert.deepEqual(name('Taylor Swift - London Boy (Official Audio)', 'Taylor Swift'), [
    'London Boy',
    'Taylor Swift',
  ])
  assert.deepEqual(name('KARAN AUJLA | Chithiyaan (Official Video) | Desi Crew', 'Karan Aujla'), [
    'Chithiyaan',
    'Karan Aujla',
  ])
  assert.equal(
    name('New Song 2026 | Main Tera Raha - Official Music Video | New Hindi Song', 'DesiTune')[0],
    'Main Tera Raha',
  )
})

test('drops how sharp the picture is, but not a name like it', () => {
  assert.deepEqual(name('Main Sharabi (8K/4K Video) Cocktail | Saif', 'Yo Yo Honey Singh'), [
    'Main Sharabi',
    'Cocktail · Yo Yo Honey Singh',
  ])
  assert.equal(name('Blue Eyes 8K Full Video Song | Yo Yo Honey Singh', 'T-Series')[0], 'Blue Eyes')
  assert.equal(name('Bruno Mars - 24K Magic (Official Music Video)', 'Bruno Mars')[0], '24K Magic')
})

test('drops "full song" from the middle of a title, with the film after it', () => {
  assert.deepEqual(name('Badtameez Dil Full Song HD Yeh Jawaani Hai Deewani | PRITAM | Ranbir Kapoor', 'T-Series'), [
    'Badtameez Dil',
    'Yeh Jawaani Hai Deewani',
  ])
  assert.deepEqual(name('Chalte Chalte - Full Song | Mohabbatein | Uday Chopra', 'YRF'), ['Chalte Chalte', 'Mohabbatein'])
  assert.deepEqual(name('Jimikki Ponnu Full Video Song (Tamil) | Varisu', 'Jonita Gandhi'), [
    'Jimikki Ponnu (Tamil)',
    'Varisu · Jonita Gandhi',
  ])
})

test('drops "full video song" in Hindi, as YouTube translates it', () => {
  assert.deepEqual(name('बलम पिचकारी पूरा गाना वीडियो ये जवानी है दीवानी | रणबीर कपूर, दीपिका पादुकोण', 'T-Series'), [
    'बलम पिचकारी',
    'ये जवानी है दीवानी',
  ])
  assert.deepEqual(name("आधिकारिक: 'मनवा लागे' पूरा वीडियो गाना | हैप्पी न्यू ईयर", 'T-Series'), [
    'मनवा लागे',
    'हैप्पी न्यू ईयर',
  ])
  assert.deepEqual(name('मसकली [पूरा गाना] - दिल्ली 6', 'T-Series'), ['मसकली', 'दिल्ली 6'])
  assert.equal(name('गाना गाओ | फिल्म', 'T-Series')[0], 'गाना गाओ')
})

test('keeps what tells two versions, or two people, apart', () => {
  assert.equal(name('Darkhaast [Slowed+Reverb] | Arijit Singh', 'DH')[0], 'Darkhaast (Slowed+Reverb)')
  assert.equal(name('Drake - Fair Trade (Audio) ft. Travis Scott', 'Drake')[0], 'Fair Trade ft. Travis Scott')
  assert.equal(
    name("Shakira - Can't Remember To Forget You (Official Audio) ft. Rihanna", 'Rihanna')[0],
    "Shakira - Can't Remember To Forget You ft. Rihanna",
  )
})

test('always has a name, and leaves other sources alone', () => {
  assert.deepEqual(name('90s old hindi song || 90s hindi songs', 'Meet Beat'), ['90s old hindi song', 'Meet Beat'])
  assert.deepEqual(name('Official Video', 'Somebody'), ['Official Video', 'Somebody'])
  assert.deepEqual(songName({ source: 'audius', title: 'A | B (Official)', artist: 'C' }), {
    title: 'A | B (Official)',
    by: 'C',
  })
})

test('reads a film named in front', () => {
  assert.deepEqual(name('JAWAN: Chaleya (Hindi) | Shah Rukh Khan | Atlee | Anirudh', 'T-Series'), ['Chaleya', 'Jawan'])
  assert.equal(name('Judge : Mankirt Aulakh (Official Video)', 'Mankirt Aulakh')[0], 'Judge')
})
