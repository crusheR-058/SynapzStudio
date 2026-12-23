// Synapz Music — Electron main process.
//
// Responsibilities:
//   1. In a packaged build, boot the bundled Express backend (server/index.mjs)
//      which serves BOTH the built UI and the /api + /yt routes on localhost, so
//      everything is same-origin and yt-dlp works natively.
//   2. Open the app window (Vite dev server in dev, the local backend in prod).
//   3. Own the Discord Rich Presence connection and relay renderer IPC to it.
//   4. Drive the Windows taskbar mini-player (see thumbar.cjs).
//   5. Keep the app up to date off GitHub Releases (see updater.cjs).
//   6. Tray icon + global hotkeys (tray.cjs), the mini player window (mini.cjs)
//      and the local music folder scan (local-files.cjs).

const { app, BrowserWindow, dialog, ipcMain, session, shell } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const discord = require('./discord-presence.cjs')
const thumbar = require('./thumbar.cjs')
const updater = require('./updater.cjs')
const tray = require('./tray.cjs')
const mini = require('./mini.cjs')
// Registers the synapz-file:// scheme as a side effect, which Electron only
// allows before the app is ready — so this require has to stay up here.
const localFiles = require('./local-files.cjs')

// Load the repo's .env in dev so DISCORD_CLIENT_ID is picked up (the backend
// runs in a separate process, so its env doesn't reach us). No-op if absent.
try {
  process.loadEnvFile(path.join(__dirname, '..', '.env'))
} catch {
  /* no .env — fine */
}

// Discord Application (Client) ID — from https://discord.com/developers/applications
// (the app should be named "Synapz Music", which is what shows after "Listening
// to"). Baked in so it ships inside packaged builds; DISCORD_CLIENT_ID in the
// environment overrides it. This id is a public identifier, safe to commit.
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || '1523020362802270290'

// Dev loads the Vite server (hot reload); prod loads the bundled UI off the
// backend. SYNAPZ_PROD=1 forces the prod path in an unpackaged run — handy for
// testing the real flow without building an installer.
const isDev = !app.isPackaged && process.env.SYNAPZ_PROD !== '1'
const DEV_URL = 'http://localhost:5173' // Vite dev server (proxies /api + /yt)
// The page's origin includes the port, and saved data belongs to the origin, so an
// installed app must not follow a PORT variable meant for some other program.
const BACKEND_PORT = (!app.isPackaged && Number(process.env.PORT)) || 8787
// Used when that port is taken. Always the same one, so data saved there is found
// again the next time.
const SPARE_PORT = BACKEND_PORT + 1

// The backend listens on 127.0.0.1 only, while Chromium tries ::1 first for
// "localhost", where a different program could be answering.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP localhost 127.0.0.1')

let win = null
let backend = null // http.Server
let started = false // the backend is up, so a window has something to load

// Bring the window back from wherever it is: minimized, or hidden in the tray.
function showWindow() {
  if (!win) {
    // macOS keeps the app alive with no window; the tray's "Show" lands here.
    // Before startup is done this does nothing: the window is on its way.
    if (started) createWindow()
    return
  }
  if (!win.isVisible()) win.show()
  if (win.isMinimized()) win.restore()
  win.focus()
}

// --- OAuth deep link (synapz://) ----------------------------------------
// Google sign-in must happen in the user's real default browser (Google blocks
// embedded webviews). Supabase redirects back to `synapz://auth-callback`, which
// the OS routes to this app; we forward it to the renderer to finish the session.
const OAUTH_PROTOCOL = 'synapz'
if (process.defaultApp) {
  // Dev (`electron .`): register the scheme against the electron binary + script.
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(OAUTH_PROTOCOL, process.execPath, [path.resolve(process.argv[1])])
  }
} else {
  app.setAsDefaultProtocolClient(OAUTH_PROTOCOL)
}

// A link can arrive before the page can take it: a cold start opened BY the link,
// a window still loading, or no window at all. So every link parks here, by kind,
// and leaves only once the page has said it is listening (see preload.cjs) or
// asks for it.
const LINK_CHANNELS = { oauth: 'oauth-callback', listen: 'listen-invite', play: 'play-track' }
const pendingLinks = new Map() // kind -> payload, the newest of each kind
const listening = new Set() // kinds the current page has a listener for

function takeLink(kind) {
  const payload = pendingLinks.get(kind) ?? null
  pendingLinks.delete(kind)
  return payload
}

function flushLink(kind) {
  if (win && listening.has(kind) && pendingLinks.has(kind)) {
    win.webContents.send(LINK_CHANNELS[kind], takeLink(kind))
  }
}

function queueLink(kind, payload) {
  pendingLinks.set(kind, payload)
  flushLink(kind)
  showWindow()
}

// synapz:// links now carry three kinds of payload, routed by host:
//   synapz://auth-callback?...   finish a Google sign-in
//   synapz://listen/<code>       join a Listen Along session
//   synapz://play/<source>/<id>  play one track
function deliverDeepLink(url) {
  if (!url || !url.startsWith(`${OAUTH_PROTOCOL}://`)) return

  let host = ''
  let code = ''
  try {
    const u = new URL(url)
    host = u.hostname
    code = u.pathname.replace(/^\/+|\/+$/g, '')
  } catch {
    return // not a URL we can make sense of
  }

  if (host === 'listen') {
    if (code) queueLink('listen', code)
    return
  }

  // synapz://play/<source>/<id>?t=…&a=… — the profile's "Play on Synapz"
  // button, handed off from the web page. Forwarded as path + query so the
  // renderer parses it with the same code the web build uses.
  if (host === 'play') {
    if (code) queueLink('play', `/play/${code}${new URL(url).search || ''}`)
    return
  }

  // Anything else is treated as the OAuth return, preserving prior behaviour.
  queueLink('oauth', url)
}

// macOS delivers the deep link via open-url.
app.on('open-url', (event, url) => {
  event.preventDefault()
  deliverDeepLink(url)
})

async function startBackend() {
  // In a packaged build, point the backend at the yt-dlp binary shipped under
  // resources/bin. In dev it falls back to the repo's ./bin (see server/index.mjs).
  if (app.isPackaged) {
    const exe = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'
    process.env.YTDLP_PATH = path.join(process.resourcesPath, 'bin', exe)
  }
  const serverEntry = path.join(__dirname, '..', 'server', 'index.mjs')
  const mod = await import(pathToFileURL(serverEntry).href)
  for (;;) {
    try {
      backend = await mod.startBackend(BACKEND_PORT)
      return
    } catch (err) {
      console.warn(`[synapz] port ${BACKEND_PORT} is not available:`, err?.message || err)
    }
    // Everything the app saves belongs to the port, so on the spare one it opens
    // empty and signed out. Say why, or it looks like the library is gone.
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      message: 'Your library can’t be opened right now',
      detail:
        `Another program is using port ${BACKEND_PORT}, which Synapz needs to find your saved songs, ` +
        'settings and sign-in. Nothing is lost. Close that program and try again, or continue ' +
        'without them for now.',
      buttons: ['Try again', 'Continue without them'],
      defaultId: 0,
      cancelId: 1,
    })
    if (response === 1) break
  }
  backend = await mod.startBackend(SPARE_PORT)
}

async function loadApp() {
  // In prod the backend serves UI + api, on whichever port it got.
  const url = isDev ? DEV_URL : `http://localhost:${backend.address().port}`
  // In dev, Electron may start before Vite is listening — retry the load.
  try {
    await win.loadURL(url)
  } catch (err) {
    if (isDev) {
      setTimeout(loadApp, 600)
      return
    }
    throw err
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 940,
    minHeight: 600,
    backgroundColor: '#0a0a0c',
    title: 'Synapz Music',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      // The app streams audio; allow it to start without a synthetic gesture.
      autoplayPolicy: 'no-user-gesture-required',
    },
  })

  // Google's OAuth refuses "insecure" user agents — anything advertising
  // "Electron" gets "this browser or app may not be secure", which would break
  // Supabase → Google sign-in. Present a plain Chrome UA instead.
  const appToken = new RegExp(
    ` (?:Electron|${app.getName().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\/[\\d.]+`,
    'gi',
  )
  win.webContents.setUserAgent(win.webContents.getUserAgent().replace(appToken, ''))

  // Open real external links (Spotify, GitHub, …) in the system browser rather
  // than a bare Electron window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) {
      shell.openExternal(url)
      return { action: 'deny' }
    }
    return { action: 'allow' }
  })

  // The taskbar button has to exist before Windows will accept a thumbnail
  // toolbar, so register it on first paint rather than at construction.
  win.once('ready-to-show', () => {
    thumbar.attach(win)
    updater.start(win)
  })

  // A reload drops the old page's listeners without telling us.
  win.webContents.on('did-navigate', () => listening.clear())
  win.webContents.on('did-finish-load', () =>
    console.log('[synapz] UI loaded:', win.webContents.getURL()),
  )
  win.webContents.on('did-fail-load', (_e, code, desc, url) =>
    console.error('[synapz] UI failed to load:', code, desc, url),
  )

  // "Keep playing in the tray": closing hides the window instead of ending the
  // app. Quit (tray menu, Cmd+Q, restart-to-update) still goes through.
  win.on('close', (e) => {
    if (tray.hidesOnClose()) {
      e.preventDefault()
      win.hide()
    }
  })

  win.on('closed', () => {
    win = null
    listening.clear()
    mini.close()
    // The player went with the window, but on macOS the tray and Discord stay.
    tray.update({ hasTrack: false })
    mini.update({ hasTrack: false })
    discord.clearPresence()
  })

  loadApp()
}

// --- single instance ----------------------------------------------------
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_e, argv) => {
    // Windows/Linux deliver the deep link as an argv of the second launch.
    const url = argv.find((a) => typeof a === 'string' && a.startsWith(`${OAUTH_PROTOCOL}://`))
    if (url) deliverDeepLink(url)
    showWindow()
  })

  app.whenReady().then(async () => {
    // Cold start via the deep link (Windows): the URL rides in our own argv.
    const startupUrl = process.argv.find(
      (a) => typeof a === 'string' && a.startsWith(`${OAUTH_PROTOCOL}://`),
    )
    // No page is listening yet, so this parks the payload under its kind.
    if (startupUrl) deliverDeepLink(startupUrl)

    if (DISCORD_CLIENT_ID) discord.connect(DISCORD_CLIENT_ID)

    // Always run the backend from the main process: in prod it serves the UI +
    // /api + /yt; in dev the Vite server proxies /api + /yt to it. (So the
    // dev:electron script does NOT start a separate `node server/index.mjs`.)
    try {
      await startBackend()
    } catch (err) {
      console.error('[synapz] backend failed to start:', err)
      dialog.showErrorBox(
        'Synapz Music can’t start',
        `Other programs may be using ports ${BACKEND_PORT} and ${SPARE_PORT}. Close them and open ` +
          `Synapz again.\n\n${err?.message || err}`,
      )
      app.quit()
      return
    }

    // SomaFM refuses requests that name a localhost page as their referrer.
    session.defaultSession.webRequest.onBeforeSendHeaders(
      { urls: ['https://*.somafm.com/*'] },
      ({ requestHeaders }, callback) => {
        delete requestHeaders.Referer
        callback({ requestHeaders })
      },
    )

    localFiles.init(() => win)
    started = true
    createWindow()
    tray.init({ getWindow: () => win, showWindow, toggleMini: mini.toggle })
    mini.init({ getWindow: () => win, showWindow })

    app.on('activate', () => {
      if (!win) createWindow()
      else showWindow()
    })
  })
}

// --- OAuth IPC ----------------------------------------------------------
// Renderer hands us the provider URL; we open it in the system browser.
ipcMain.on('oauth:open-external', (_e, url) => {
  if (typeof url === 'string' && /^https?:\/\//.test(url)) shell.openExternal(url)
})

// --- Deep link IPC ------------------------------------------------------
// Renderer pulls any deep link that arrived before it was listening (cold start)…
for (const kind of Object.keys(LINK_CHANNELS)) {
  ipcMain.handle(`${kind}:consume-pending`, () => takeLink(kind))
}
// …and says when it starts or stops listening for a kind.
ipcMain.on('link:listening', (e, kind, on) => {
  if (e.sender !== win?.webContents || !Object.hasOwn(LINK_CHANNELS, kind)) return
  if (on) listening.add(kind)
  else listening.delete(kind)
  flushLink(kind)
})

// --- Auto-update IPC ----------------------------------------------------
// The renderer asks for the current state when it mounts (a check can finish
// before the UI is listening) and can trigger the install itself.
ipcMain.handle('update:status', () => updater.status())
ipcMain.on('update:restart', () => {
  // quitAndInstall closes the windows BEFORE before-quit fires, so without this
  // close-to-tray would swallow the close and the update would never install.
  tray.markQuitting()
  updater.restart()
})

// --- Taskbar mini-player IPC --------------------------------------------
// Renderer mirrors its now-playing state and the on-screen bounds of the player
// bar; we turn those into the thumbnail toolbar + the cropped hover preview.
// The same now-playing feed drives the tray menu and the mini player window.
ipcMain.on('media:state', (_e, s) => {
  thumbar.update(win, s)
  tray.update(s)
  mini.update(s)
})
ipcMain.on('media:player-rect', (_e, r) => thumbar.setPlayerRect(win, r))

// --- Tray / hotkeys / mini player IPC -----------------------------------
ipcMain.on('desktop:prefs', (_e, p) => tray.setPrefs(p))
ipcMain.on('mini:toggle', () => mini.toggle())

// --- Discord IPC from the renderer --------------------------------------
ipcMain.on('discord:set', (_e, data) => discord.setPresence(data))
ipcMain.on('discord:clear', () => discord.clearPresence())
ipcMain.handle('discord:status', () => ({
  configured: !!DISCORD_CLIENT_ID,
  connected: discord.isConnected(),
}))

// --- lifecycle ----------------------------------------------------------
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', async () => {
  await discord.destroy()
  try {
    backend?.close()
  } catch {
    /* noop */
  }
})
