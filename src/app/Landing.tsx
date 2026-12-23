import { useEffect, useMemo, useState } from 'react'
import { Download, Play } from 'lucide-react'
import { Threads } from './Threads'
import { fmtTime } from './App'
import { cropFor, setHues } from '../lib/look'
import { device, downloadUrl } from '../lib/invite'

// The page that greets people who have never opened the player here (lib/entry.ts).
// It is lit by a song the way the player is: pick another and everything changes.
// Every way into the player is an ordinary link, so Back returns here.

/** Hues and black bars as core/look.ts reads them from each picture; zoom crops logos and edges. */
const SONGS = [
  { id: 'VAdGW7QDJiU', frame: 3, title: 'Chaleya', by: 'Jawan', duration: 188, room: 30, light: 65, bar: 0.122, zoom: { '--zx': 1.16, '--fy': 0.37 } },
  { id: '7wtfhZwyrcc', frame: 3, title: 'Believer', by: 'Imagine Dragons', duration: 217, room: 318, light: 14, bar: 0.1 },
  { id: '5tBNuf_TEfc', frame: 1, title: 'Apna Bana Le', by: 'Bhediya', duration: 204, room: 261, light: 251, bar: 0.078 },
  { id: 'G-YRF-AE6p0', frame: 3, title: 'Malhari', by: 'Bajirao Mastani', duration: 217, room: 138, light: 86, bar: 0 },
  { id: 'MJyKN-8UncM', frame: 1, title: 'Shayad', by: 'Love Aaj Kal', duration: 190, room: 151, light: 151, bar: 0.122, zoom: { '--zx': 1.1 } },
].map((s) => ({
  ...s,
  crop: { ...cropFor([{ x: 0, y: s.bar }]), ...s.zoom } as Record<string, number>,
  still: (size: 'maxres' | 'mq') => `https://i.ytimg.com/vi/${s.id}/${size}${s.frame}.jpg`,
  link: `/play/youtube/${s.id}?${new URLSearchParams({ t: s.title, a: s.by, d: String(s.duration) })}`,
}))

const NEXT_AFTER = 7000

const MORE = [
  ['Spotify playlists', 'Paste a public playlist, album or song link. Synapz finds the songs and keeps their order.'],
  ['Daily mixes', 'Built from what you play, and reshuffled every day.'],
  ['Your Recap', 'Your top songs, top artists and listening hours, for this month or this year.'],
  ['Live radio and podcasts', 'Stations that never stop, and Indian podcasts by the episode.'],
  ['Friends', 'Sign in to see what your friends are playing, and play it too.'],
  ['Discord status', 'The desktop app shows your song on your Discord profile.'],
]

/** The pictures of all the songs on top of each other, so that they can fade. */
function Film({ at, className = '' }: { at: number; className?: string }) {
  return (
    <div className={`lp-film ${className}`} data-film>
      <div className="still">
        {SONGS.map((s, i) => (
          <img
            key={s.id}
            src={s.still('maxres')}
            alt=""
            className={i === at ? '' : 'is-coming'}
            style={s.crop}
            fetchPriority={i ? 'low' : 'high'}
          />
        ))}
      </div>
    </div>
  )
}

function OpenPlayer({ children = 'Open web player' }: { children?: string }) {
  return (
    <a className="btn-solid lp-btn" href="/app">
      {children}
    </a>
  )
}

export default function Landing() {
  const [at, setAt] = useState(0)
  const [auto, setAuto] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const song = SONGS[at]
  const film = useMemo(() => ({ url: song.still('mq'), crop: song.crop }), [song])
  const [app] = useState(device)

  useEffect(() => setHues(song.room, song.light), [song])
  useEffect(() => {
    if (!auto) return
    const t = setTimeout(() => setAt((at + 1) % SONGS.length), NEXT_AFTER)
    return () => clearTimeout(t)
  }, [auto, at])

  // One clock for both listeners: that is the point of Listen Along.
  const [second, setSecond] = useState(99)
  useEffect(() => {
    const t = setInterval(() => setSecond((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [])
  const now = second % song.duration

  return (
    <div className="lp">
      <header className="lp-top">
        <a className="lp-brand" href="/welcome">
          <img src="/icon.svg" alt="" width={30} height={30} />
          Synapz
        </a>
        <nav>
          <a href="#together">Listen Along</a>
          <a href="#get">Get the app</a>
        </nav>
        <OpenPlayer />
      </header>

      <main>
        <section className="lp-hero">
          <Threads film={film} />
          <Film at={at} />
          <h1>
            <span>Every song</span> <span>brings its</span> <span>own light.</span>
          </h1>
          <div className="lp-hero__start">
            <p>
              Synapz plays full songs, from Bollywood to Hollywood, and takes its colours from the
              one you’re hearing. It’s free, and you don’t need an account.
            </p>
            <div className="lp-actions">
              <OpenPlayer />
              {app && (
                <a className="btn-ghost lp-btn" href={downloadUrl()}>
                  <Download size={17} /> Get it for {app}
                </a>
              )}
            </div>
          </div>
          <div className="lp-pick">
            <a className="lp-pick__play" href={song.link}>
              <span>
                <Play size={17} fill="currentColor" />
              </span>
              <b>Play {song.title}</b>{' '}
              <i>{song.by}</i>
            </a>
            <div className="lp-pick__row" role="group" aria-label="Light the page with">
              {SONGS.map((s, i) => (
                <button
                  key={s.id}
                  aria-label={s.title}
                  aria-pressed={i === at}
                  onClick={() => {
                    setAt(i)
                    setAuto(false)
                  }}
                >
                  <img src={s.still('mq')} alt="" crossOrigin="anonymous" style={s.crop} />
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-pair" id="together">
          <Threads film={film} />
          <div className="lp-pair__text">
            <h2>Far apart, on the same second.</h2>
            <p>
              Start a Listen Along and send the link. Everyone hears the same moment of the same
              song, and can chat, react and vote for what plays next.
            </p>
          </div>
          {['You, in Pune', 'Your sister, in Toronto'].map((who, i) => (
            <figure key={who} className={`lp-ear lp-ear--${i + 1}`}>
              <Film at={at} />
              <figcaption>
                <b>{who}</b>
                <span>{fmtTime(now)}</span>
                <i style={{ transform: `scaleX(${now / song.duration})` }} />
              </figcaption>
            </figure>
          ))}
          <p className="lp-pair__note">
            Friends join in the Windows or Android app, signed in with Google.
          </p>
        </section>

        <section className="lp-words">
          <h2>Every line lights up as it’s sung.</h2>
          <p lang="hi">
            गाना जहाँ, रोशनी वहाँ
            <small lang="hi-Latn">gaana jahaan, roshni vahaan</small>
          </p>
          <p>Hindi words come in English letters too.</p>
          <p>Or put them over the picture, full screen.</p>
        </section>

        <section className="lp-more">
          <h2>There’s more in it.</h2>
          <dl>
            {MORE.map(([name, text]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="lp-last" id="get">
          <Threads film={film} />
          <Film at={at} />
          <h2>What will you play first?</h2>
          <OpenPlayer />
          <ul>
            <li>
              <b>Web</b>
              <span>Opens in your browser, on any phone or computer.</span>
              <a href="/app">Open web player</a>
            </li>
            <li>
              <b>Windows and Mac</b>
              <span>
                Adds Discord status and the songs on your computer. The Mac app is an older version
                for now.
              </span>
              <a href={downloadUrl('Windows')}>Download for Windows</a>
              <a href={downloadUrl('Mac')}>Download for Mac</a>
            </li>
            <li>
              <b>Android</b>
              <span>Your phone will ask you to allow an app from outside the Play Store.</span>
              <a href={downloadUrl('Android')}>Download the APK</a>
            </li>
          </ul>
        </section>
      </main>

      <footer className="lp-foot">
        <span>Songs play from YouTube and Audius.</span>
        <a href="/privacy">Privacy</a>
        <a href="https://github.com/crusheR-058/SynapzStudio">Source code</a>
      </footer>
    </div>
  )
}
