// Which files in the user's music folders count as local music. Kept apart from
// local-files.cjs because this half needs no Electron.

const fs = require('node:fs')
const path = require('node:path')

const MIME = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.weba': 'audio/webm',
  '.webm': 'audio/webm',
}

const MAX_FILES = 5000
const MAX_DEPTH = 8

const isAudio = (file) => Object.hasOwn(MIME, path.extname(file).toLowerCase())

/** True if `file` is somewhere inside the folder `root`. */
function inside(root, file) {
  const rel = path.relative(root, file)
  return !!rel && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel)
}

async function walk(dir, depth, out) {
  if (out.size >= MAX_FILES || depth > MAX_DEPTH) return
  let entries
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true })
  } catch {
    return // unreadable folder (permissions, unplugged drive) — skip it
  }
  for (const e of entries) {
    if (out.size >= MAX_FILES) return
    // Hidden files start with one dot; "...And Justice for All" is a real name.
    if (/^\.[^.]/.test(e.name)) continue
    const full = path.join(dir, e.name)
    if (e.isDirectory()) {
      await walk(full, depth + 1, out)
    } else if (e.isFile() && isAudio(e.name) && !out.has(full)) {
      let size = 0
      try {
        size = (await fs.promises.stat(full)).size
      } catch {
        continue
      }
      out.set(full, { path: full, name: e.name, dir: path.basename(dir), size })
    }
  }
}

/** Every audio file in `roots`, once each even when one folder is inside another. */
async function scanFolders(roots) {
  const out = new Map() // path -> file
  for (const root of roots) await walk(root, 0, out)
  return { files: [...out.values()], truncated: out.size >= MAX_FILES }
}

module.exports = { MIME, isAudio, inside, scanFolders }
