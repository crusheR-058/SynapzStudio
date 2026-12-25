// Tries a new Windows installer the way a listener would: installs the app, starts it and
// waits for its first screen. New versions go out without anyone looking at them, and an
// app that doesn't start can't fetch the version that repairs it either.
//
//   node scripts/try-installer.mjs <setup.exe> <version>

import { execFileSync, spawn } from 'node:child_process'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

// It would replace the app of whoever runs this.
if (!process.env.CI) throw new Error('this installs the app for real, so it only runs on GitHub')

const [setup, version] = process.argv.slice(2)
execFileSync(path.resolve(setup), ['/S'])
const exe = path.join(process.env.LOCALAPPDATA, 'Synapz Music', 'Synapz Music.exe')

// With a wrong number inside, the app would find a newer version again after every update.
const command = `(Get-Item '${exe}').VersionInfo.ProductVersion`
const found = execFileSync('powershell', ['-NoProfile', '-Command', command]).toString().trim()
if (found !== version) throw new Error(`the installed app is version ${found}, not ${version}`)

// Has the browser inside the app tell what its window shows. GitHub's account is an
// administrator, and for one of those this only counts as a setting of the whole computer.
const key = 'HKLM\\Software\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments'
execFileSync('reg', ['add', key, '/v', 'Synapz Music.exe', '/d', '--remote-debugging-port=9333', '/f'])

const app = spawn(exe, { stdio: 'ignore' })

/** What is in the app's window. */
async function look() {
  const tabs = await (await fetch('http://127.0.0.1:9333/json/list')).json()
  const page = tabs.find((tab) => tab.url.startsWith('http://localhost:'))
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  const expression = `({
    buttons: document.querySelectorAll('#root button').length,
    failed: !!document.querySelector('.state--error'),
    text: document.body.innerText.replace(/\\s+/g, ' ').slice(0, 300),
  })`
  try {
    return await new Promise((resolve, reject) => {
      socket.onerror = () => reject(new Error('the debugging port hung up'))
      socket.onmessage = (event) => resolve(JSON.parse(event.data).result.result.value)
      socket.onopen = () =>
        socket.send(
          JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }),
        )
    })
  } finally {
    socket.close()
  }
}

let seen
let started = false
for (let second = 1; second <= 120 && !started && app.exitCode === null; second++) {
  await sleep(1000)
  seen = await look().catch((err) => ({ problem: err.message }))
  // Not before the 15th second, so that one that falls over right away is caught too.
  started = second >= 15 && seen.buttons >= 10 && !seen.failed
}
console.log(started ? '✓ the app started' : '✗ the app did not start', seen, { exitCode: app.exitCode })
app.kill()
process.exit(started ? 0 : 1)
