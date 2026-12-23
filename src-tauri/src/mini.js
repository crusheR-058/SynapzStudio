// `window.mini`: what the mini player window may ask of the app.
;(() => {
  if (window.top !== window) return
  const { invoke } = window.__TAURI_INTERNALS__
  const send = (command, args) => void invoke(command, args).catch(() => {})

  let onState = () => {}
  // The app calls this with each new state (see `send` in main.rs).
  window.__synapz = (_channel, state) => onState(state)

  window.mini = {
    control: (action) => send('mini_control', { action }),
    close: () => send('mini_close'),
    expand: () => send('mini_expand'),
    drag: () => send('mini_drag'),
    getState: () => invoke('mini_state'),
    onState: (cb) => (onState = cb),
  }
  window.addEventListener('contextmenu', (e) => e.preventDefault())
})()
