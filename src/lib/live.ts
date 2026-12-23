// Live radio, fed to the audio element by hand.
//
// Two things keep an <audio> element from opening a station by itself in the desktop
// app. SomaFM refuses requests that name a localhost page as their referrer, and an
// element can't leave that out. And Edge, whose engine the app runs on, reads about a
// megabyte of a live MP3 before it starts it, which is most of a minute.

/** An address that plays `url` as it comes in. Loading another one ends it. */
export function liveUrl(url: string): string {
  const source = new MediaSource()
  const address = URL.createObjectURL(source)
  source.addEventListener(
    'sourceopen',
    () => {
      URL.revokeObjectURL(address)
      feed(source, url).catch(() => {
        // The element then reports it as any other song that failed to load.
        if (source.readyState === 'open') source.endOfStream('network')
      })
    },
    { once: true },
  )
  return address
}

async function feed(source: MediaSource, url: string): Promise<void> {
  const closed = new AbortController()
  source.addEventListener('sourceclose', () => closed.abort(), { once: true })
  const buffer = source.addSourceBuffer('audio/mpeg')
  const res = await fetch(url, { referrerPolicy: 'no-referrer', signal: closed.signal })
  if (!res.ok || !res.body) throw new Error(`station answered ${res.status}`)
  const stream = res.body.getReader()
  for (;;) {
    const { done, value } = await stream.read()
    if (done) throw new Error('the station stopped')
    // shortcut: the browser drops what was played, but a station left paused fills the
    // buffer after about 12 minutes and then has to be started again. Stop reading
    // while paused if that bothers anyone.
    buffer.appendBuffer(value)
    await new Promise((done) => buffer.addEventListener('updateend', done, { once: true }))
  }
}
