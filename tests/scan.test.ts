import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'

// Loaded at run time: the bundler can't put a CommonJS file into an ES module.
const { inside, scanFolders } = createRequire(path.resolve('package.json'))('./electron/scan.cjs')

test('songs are listed once each, and names with leading dots are kept', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'synapz-scan-'))
  const rock = path.join(root, 'Rock')
  const justice = path.join(rock, '...And Justice for All')
  const song = path.join(justice, '...One.mp3')
  try {
    mkdirSync(justice, { recursive: true })
    mkdirSync(path.join(root, '.hidden'))
    for (const f of [song, path.join(rock, 'a.flac'), path.join(rock, 'cover.jpg'),
      path.join(root, '._b.mp3'), path.join(root, '.hidden', 'c.mp3')]) writeFileSync(f, 'x')

    const { files, truncated } = await scanFolders([root, rock])
    assert.deepEqual(files.map((f: { path: string }) => f.path).sort(), [song, path.join(rock, 'a.flac')])
    assert.equal(truncated, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('only files under a chosen folder may be read', () => {
  const root = path.resolve('music')
  assert.equal(inside(root, path.join(root, '...Baby One More Time.mp3')), true)
  assert.equal(inside(root, path.join(root, '..', 'secret.mp3')), false)
  assert.equal(inside(root, path.join(root, '..', '..', 'secret.mp3')), false)
  assert.equal(inside(root, path.dirname(root)), false)
  assert.equal(inside(root, root), false)
})
