// `window.synapz`: what the page may ask of the desktop app. Its presence is also how
// the page knows it runs inside the app. Runs before the page's own code.
;(() => {
  if (window.top !== window) return
  const { invoke } = window.__TAURI_INTERNALS__
  const send = (command, args) => void invoke(command, args).catch(() => {})

  const listeners = {} // channel -> Set of callbacks
  const on = (channel, cb) => {
    const set = (listeners[channel] ??= new Set())
    set.add(cb)
    return () => set.delete(cb)
  }
  // The app calls this to reach the page (see `send` in main.rs).
  window.__synapz = (channel, payload) => listeners[channel]?.forEach((cb) => cb(payload))

  // Links are held back until the page says that somebody is listening for them.
  const onLink = (kind, cb) => {
    const off = on(kind, cb)
    send('link_listening', { kind, on: true })
    return () => {
      off()
      send('link_listening', { kind, on: listeners[kind].size > 0 })
    }
  }

  window.synapz = {
    isDesktop: true,

    // Discord: fire-and-forget now-playing updates.
    setPresence: (data) => send('set_presence', { data }),
    clearPresence: () => send('clear_presence'),
    discordStatus: () => invoke('discord_status'),

    // synapz:// links: one that opened the app, then those that arrive while it runs.
    consumePendingListen: () => invoke('take_link', { kind: 'listen' }),
    onListenInvite: (cb) => onLink('listen', cb),
    consumePendingPlay: () => invoke('take_link', { kind: 'play' }),
    onPlayTrack: (cb) => onLink('play', cb),
    consumePendingOAuth: () => invoke('take_link', { kind: 'oauth' }),
    onOAuthCallback: (cb) => onLink('oauth', cb),
    openOAuth: (url) => send('open_oauth', { url }),

    updateStatus: () => invoke('update_status'),
    restartToUpdate: () => send('restart_to_update'),
    onUpdateStatus: (cb) => on('update', cb),

    // The taskbar, the tray and the mini player show the song and send back presses.
    setNowPlaying: (state) => send('set_now_playing', { state }),
    // devicePixelRatio covers both the screen's scale and the page's zoom.
    setPlayerRect: ({ x, y, width, height }) =>
      send('set_player_rect', {
        rect: [x, y, width, height].map((n) => Math.round(n * window.devicePixelRatio)),
      }),
    onMediaControl: (cb) => on('control', cb),

    setDesktopPrefs: (prefs) => send('set_desktop_prefs', { prefs }),
    toggleMiniPlayer: () => send('toggle_mini'),

    // The folder is chosen in a system dialog, so the page can ask for a scan but can
    // never name a path to read.
    localScan: () => invoke('local_scan'),
    localAddFolder: () => invoke('local_add_folder'),
    localRemoveFolder: (root) => invoke('local_remove_folder', { root }),
  }

  // A browser's right-click menu (Back, Save as, Print) has no place in an app. Text
  // fields keep theirs for pasting.
  window.addEventListener('contextmenu', (e) => {
    if (!e.target.closest?.('input, textarea, [contenteditable]')) e.preventDefault()
  })
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'F11') return
    e.preventDefault()
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen()
  })
})()
