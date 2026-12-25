// Is there a newer version of this app? The desktop app updates itself
// (src-tauri/src/updates.rs), but on a phone people install a new version themselves.
//
// The release says which version its phone app is. That can be an older one than the
// release: the phone app is only built again when it changed.

const LATEST = 'https://github.com/crusheR-058/SynapzStudio/releases/latest/download'
export const APK = `${LATEST}/Synapz-Music.apk`

/** One number, the way Android counts versions (app.config.js). */
const code = (version = '') => version.split('.').reduce((n, part) => n * 100 + Number(part), 0)

/** The version people can download, if it is newer than `mine`. */
export async function newerThan(mine?: string): Promise<string | null> {
  const res = await fetch(`${LATEST}/latest.json`)
  const { android } = (await res.json()) as { android?: string }
  return android && code(android) > code(mine) ? android : null
}
