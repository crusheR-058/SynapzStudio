// Preload bridge: exposes a tiny, safe API to the renderer (the React app).
// contextIsolation is on, so the renderer can't touch Node/Electron directly —
// it only sees `window.synapz` with the handful of methods below.

const { contextBridge, ipcRenderer } = require('electron')

// Subscribe to one kind of deep link. The main process holds links back until it
// has heard that somebody is listening for them.
function onLink(kind, channel, cb) {
  const listener = (_e, payload) => cb(payload)
  ipcRenderer.on(channel, listener)
  ipcRenderer.send('link:listening', kind, true)
  return () => {
    ipcRenderer.removeListener(channel, listener)
    ipcRenderer.send('link:listening', kind, ipcRenderer.listenerCount(channel) > 0)
  }
}

contextBridge.exposeInMainWorld('synapz', {
  // Lets the web UI detect it's running inside the desktop shell.
  isDesktop: true,
  // Fire-and-forget now-playing updates (main-process debounces + relays them).
  setPresence: (data) => ipcRenderer.send('discord:set', data),
  clearPresence: () => ipcRenderer.send('discord:clear'),
  // For the Account-page status indicator.
  discordStatus: () => ipcRenderer.invoke('discord:status'),

  // Listen Along: a synapz://listen/<code> invite, either arriving live or
  // waiting from a cold start that the invite itself launched.
  consumePendingListen: () => ipcRenderer.invoke('listen:consume-pending'),
  onListenInvite: (cb) => onLink('listen', 'listen-invite', cb),

  // "Play on Synapz" — a synapz://play/<source>/<id> link, live or from a cold
  // start. Delivered as "/play/<source>/<id>?query" so the renderer can reuse
  // the same parser the web build runs on window.location.
  consumePendingPlay: () => ipcRenderer.invoke('play:consume-pending'),
  onPlayTrack: (cb) => onLink('play', 'play-track', cb),

  // Auto-update: current state, live transitions, and "install it now".
  updateStatus: () => ipcRenderer.invoke('update:status'),
  restartToUpdate: () => ipcRenderer.send('update:restart'),
  onUpdateStatus: (cb) => {
    const listener = (_e, status) => cb(status)
    ipcRenderer.on('update:status', listener)
    return () => ipcRenderer.removeListener('update:status', listener)
  },

  // Windows taskbar mini-player: mirror now-playing + the player bar's bounds
  // up to the main process, and take transport clicks back down from it.
  setNowPlaying: (state) => ipcRenderer.send('media:state', state),
  setPlayerRect: (rect) => ipcRenderer.send('media:player-rect', rect),
  onMediaControl: (cb) => {
    const listener = (_e, action) => cb(action)
    ipcRenderer.on('media:control', listener)
    return () => ipcRenderer.removeListener('media:control', listener)
  },

  // Tray, global hotkeys and the mini player window.
  setDesktopPrefs: (prefs) => ipcRenderer.send('desktop:prefs', prefs),
  toggleMiniPlayer: () => ipcRenderer.send('mini:toggle'),

  // Local music library: the folder is chosen in an OS dialog owned by the main
  // process, so the page can ask for a scan but can never name a path to read.
  localScan: () => ipcRenderer.invoke('local:scan'),
  localAddFolder: () => ipcRenderer.invoke('local:add-folder'),
  localRemoveFolder: (root) => ipcRenderer.invoke('local:remove-folder', root),

  // OAuth: open the provider URL in the system browser; receive the synapz://
  // deep-link callback back from the main process.
  openOAuth: (url) => ipcRenderer.send('oauth:open-external', url),
  consumePendingOAuth: () => ipcRenderer.invoke('oauth:consume-pending'),
  onOAuthCallback: (cb) => onLink('oauth', 'oauth-callback', cb),
})
