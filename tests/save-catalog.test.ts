import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { saveCatalog } from '../scripts/save-catalog.mjs'

test('only a complete harvest replaces the committed catalogue', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'synapz-'))
  const out = path.join(dir, `${path.basename(dir)}.ts`)
  const committed = ' * Baked catalog (100 songs, 5 artists),'
  writeFileSync(out, committed)
  const save = (run: object) => saveCatalog(out, 'new', { songs: 100, failed: 0, ...run })

  for (const run of [{ songs: 3, smokeTest: true }, { failed: 1 }, { songs: 89 }]) {
    const file = save(run)
    assert.notEqual(file, out)
    assert.equal(readFileSync(out, 'utf8'), committed)
    rmSync(file)
  }
  process.exitCode = 0 // a refused run marks the process as failed

  assert.equal(save({ songs: 95 }), out)
  assert.equal(readFileSync(out, 'utf8'), 'new')
  rmSync(dir, { recursive: true })
})
