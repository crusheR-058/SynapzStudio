// Reading pictures on the phone. React Native has no canvas to draw them on, so the
// JPEG is unpacked here. What the readings mean is in core/, shared with the web app.

import { useEffect, useState } from 'react'
import { fetch } from 'expo/fetch'
import { decode } from 'jpeg-js'
import { H, W, lookOf, readPixels, type Look, type Reading } from '@core/look'

async function load(url: string): Promise<Reading | null> {
  try {
    // An Audius cover also comes small, which is all this needs.
    const res = await fetch(url.replace('480x480', '150x150'))
    if (!res.ok) return null
    const jpeg = decode(new Uint8Array(await res.arrayBuffer()), { useTArray: true })
    const from = new Uint32Array(jpeg.data.buffer)
    const to = new Uint32Array(W * H)
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        to[y * W + x] =
          from[((y * jpeg.height / H) | 0) * jpeg.width + ((x * jpeg.width / W) | 0)]
    return readPixels(new Uint8ClampedArray(to.buffer))
  } catch {
    return null // offline, or not a JPEG
  }
}

/** The look of the song with this cover: undefined until it is known, null if it can't be read. */
export function useLook(artwork: string): Look | null | undefined {
  const [found, setFound] = useState<{ artwork: string; look: Look | null }>()
  useEffect(() => {
    let live = true
    void lookOf(artwork, load).then((look) => live && setFound({ artwork, look }))
    return () => {
      live = false
    }
  }, [artwork])
  return found?.artwork === artwork ? found.look : undefined
}
