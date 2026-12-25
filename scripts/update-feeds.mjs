// Writes the files installed apps read to learn about a new version. The release
// workflow runs it on a folder with everything it made, and one with the last release's
// Synapz-Music.apk and latest* files:
//
//   node scripts/update-feeds.mjs <new> <last>
//
//   latest.json                 the desktop app (src-tauri/src/updates.rs), and the phone
//                               app, which has a version of its own in there
//                               (mobile/src/lib/update.ts)
//   latest.yml, latest-mac.yml  version 1.5.0 and older, which were built with Electron.
//                               Windows installs the new app from it; a Mac offers the
//                               download page.
//
// Not every release has new phone and Mac apps. Without them, the phone app is the last
// release's, and old Macs are told what they were told before.

import { createHash } from 'node:crypto'
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const [dir, last] = process.argv.slice(2)
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const base = `https://github.com/crusheR-058/SynapzStudio/releases/download/v${version}`
const date = new Date().toISOString()

const files = readdirSync(dir)
const has = (end) => files.some((f) => f.endsWith(end))
const only = (end) => {
  const found = files.filter((f) => f.endsWith(end))
  if (found.length !== 1) throw new Error(`expected one ${end} file, found ${found.length}`)
  return found[0]
}
const read = (file) => readFileSync(path.join(dir, file))
const save = (file, text) => {
  writeFileSync(path.join(dir, file), text)
  console.log(`✓ wrote ${file}`)
}
const keep = (file) => {
  copyFileSync(path.join(last, file), path.join(dir, file))
  console.log(`✓ kept ${file}`)
}

const apk = 'Synapz-Music.apk'
const newPhoneApp = has(apk)
if (!newPhoneApp) keep(apk)

const signed = (file) => ({ signature: read(`${file}.sig`).toString(), url: `${base}/${file}` })
save(
  'latest.json',
  JSON.stringify(
    {
      version,
      pub_date: date,
      platforms: {
        'windows-x86_64': signed(only('.exe')),
        // Never the last release's: an app that installs that keeps seeing a newer version.
        ...(has('.dmg') && {
          'darwin-aarch64': signed(only('-arm64.app.tar.gz')),
          'darwin-x86_64': signed(only('-x64.app.tar.gz')),
        }),
      },
      android: newPhoneApp
        ? version
        : JSON.parse(readFileSync(path.join(last, 'latest.json'), 'utf8')).android,
    },
    null,
    2,
  ),
)

const yml = (list) => {
  const each = list.map((url) => {
    const data = read(url)
    return { url, sha512: createHash('sha512').update(data).digest('base64'), size: data.length }
  })
  return [
    `version: ${version}`,
    'files:',
    ...each.map((f) => `  - url: ${f.url}\n    sha512: ${f.sha512}\n    size: ${f.size}`),
    `path: ${each[0].url}`,
    `sha512: ${each[0].sha512}`,
    `releaseDate: '${date}'`,
    '',
  ].join('\n')
}
save('latest.yml', yml([only('.exe')]))
if (has('.dmg')) save('latest-mac.yml', yml([only('-arm64.dmg'), only('-x64.dmg')]))
else keep('latest-mac.yml')
