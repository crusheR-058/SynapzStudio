import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { version } from '../package.json'

const run = (script: string, ...args: string[]) =>
  execFileSync(process.execPath, [`scripts/${script}`, ...args], { encoding: 'utf8', stdio: 'pipe' })

test('a release gets the next number, or the one package.json asks for', () => {
  const next = (last: string, wanted: string) => run('next-version.mjs', last, wanted).trim()
  assert.equal(next('v1.6.0', '1.7.0'), '1.7.0')
  assert.equal(next('v1.7.0', '1.7.0'), '1.7.1')
  assert.equal(next('v1.7.9', '1.7.0'), '1.7.10')
  assert.equal(next('v1.7.99', '1.7.0'), '1.8.0')
  assert.equal(next('v1.99.99', '1.7.0'), '2.0.0')
  assert.equal(next('v1.7.4', '2.0.0'), '2.0.0')
  assert.throws(() => next('', '1.7.0'))
})

test('installed apps are told about the new version, and only about what is in it', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'synapz-'))
  const release = (files: Record<string, string>) => {
    rmSync(dir, { recursive: true, force: true })
    for (const [file, text] of Object.entries({
      'last/latest.json': '{"version":"0.0.2","android":"0.0.1"}',
      'last/latest-mac.yml': 'old Macs',
      'last/Synapz-Music.apk': 'old phone app',
      'new/Setup.exe': 'exe',
      'new/Setup.exe.sig': 'exe signature',
      ...files,
    })) {
      mkdirSync(path.join(dir, path.dirname(file)), { recursive: true })
      writeFileSync(path.join(dir, file), text)
    }
    run('update-feeds.mjs', path.join(dir, 'new'), path.join(dir, 'last'))
    const read = (file: string) => readFileSync(path.join(dir, 'new', file), 'utf8')
    return { read, latest: JSON.parse(read('latest.json')) }
  }

  const small = release({})
  assert.equal(small.latest.version, version)
  assert.deepEqual(Object.keys(small.latest.platforms), ['windows-x86_64'])
  assert.equal(small.latest.platforms['windows-x86_64'].signature, 'exe signature')
  assert.match(small.latest.platforms['windows-x86_64'].url, new RegExp(`/v${version}/Setup.exe$`))
  assert.match(small.read('latest.yml'), new RegExp(`^version: ${version}\n`))
  assert.equal(small.latest.android, '0.0.1')
  assert.equal(small.read('Synapz-Music.apk'), 'old phone app')
  assert.equal(small.read('latest-mac.yml'), 'old Macs')

  const mac = ['x64', 'arm64'].flatMap((arch) =>
    ['dmg', 'app.tar.gz', 'app.tar.gz.sig'].map((end) => [`new/App-${arch}.${end}`, arch]),
  )
  const full = release({ 'new/Synapz-Music.apk': 'new phone app', ...Object.fromEntries(mac) })
  assert.equal(full.latest.android, version)
  assert.equal(full.read('Synapz-Music.apk'), 'new phone app')
  assert.equal(full.latest.platforms['darwin-aarch64'].signature, 'arm64')
  assert.match(full.read('latest-mac.yml'), new RegExp(`^version: ${version}\n`))
  rmSync(dir, { recursive: true })
})
