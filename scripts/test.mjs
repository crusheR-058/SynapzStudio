// Runs tests/*.test.ts with Node's own test runner. They are bundled first
// because the app's imports leave out file extensions, which Node won't resolve.
//
//   npm test
import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = fileURLToPath(new URL('../tests/', import.meta.url))
const out = mkdtempSync(path.join(tmpdir(), 'synapz-test-'))
try {
  const names = readdirSync(dir).filter((f) => f.endsWith('.test.ts'))
  await build({
    entryPoints: names.map((f) => path.join(dir, f)),
    outdir: out,
    outExtension: { '.js': '.mjs' },
    bundle: true,
    platform: 'node',
    format: 'esm',
    logLevel: 'error',
    define: { 'import.meta.env': '{}' },
  })
  const files = names.map((f) => path.join(out, f.replace(/\.ts$/, '.mjs')))
  process.exitCode = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' }).status ?? 1
} finally {
  rmSync(out, { recursive: true, force: true })
}
