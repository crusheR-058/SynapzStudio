// Writes the files installed apps read to learn about a new version. The release
// workflow runs it on a folder holding everything the build jobs made:
//
//   node scripts/update-feeds.mjs <folder>
//
//   latest.json                 the desktop app (src-tauri/src/updates.rs)
//   latest.yml, latest-mac.yml  version 1.5.0 and older, which were built with Electron.
//                               Windows installs the new app from it; a Mac offers the
//                               download page.

import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const dir = process.argv[2]
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const base = `https://github.com/crusheR-058/SynapzStudio/releases/download/v${version}`
const date = new Date().toISOString()

const files = readdirSync(dir)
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

const signed = (file) => ({ signature: read(`${file}.sig`).toString(), url: `${base}/${file}` })
save(
  'latest.json',
  JSON.stringify(
    {
      version,
      pub_date: date,
      platforms: {
        'windows-x86_64': signed(only('.exe')),
        'darwin-aarch64': signed(only('-arm64.app.tar.gz')),
        'darwin-x86_64': signed(only('-x64.app.tar.gz')),
      },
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
save('latest-mac.yml', yml([only('-arm64.dmg'), only('-x64.dmg')]))
