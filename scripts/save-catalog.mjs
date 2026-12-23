import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

/**
 * Write a harvested catalogue, for the harvest-*.mjs scripts. Only a complete
 * run replaces the committed file: a smoke test, failed searches or a big drop
 * in songs puts the result in the temp folder instead, to look at or copy over
 * by hand. Returns the path written.
 */
export function saveCatalog(out, source, { songs, failed, smokeTest }) {
  const before = existsSync(out)
    ? Number(readFileSync(out, 'utf8').match(/catalog \((\d+) songs/)?.[1]) || 0
    : 0
  let why = ''
  if (smokeTest) why = 'this was a smoke test'
  else if (failed) why = `${failed} of its searches failed`
  else if (songs < before * 0.9) why = `it has ${songs} songs, down from ${before}`

  const file = why ? path.join(tmpdir(), path.basename(out)) : out
  writeFileSync(file, source, 'utf8')
  if (why) console.warn(`\nKept ${out} as it was: ${why}.`)
  if (why && !smokeTest) process.exitCode = 1
  return file
}
