//! Windows taskbar player.
//!
//! Hovering the Synapz button in the taskbar pops up a preview of the window; this
//! turns that preview into a player: previous / play-pause / next under it, the
//! picture cropped to the app's player bar, and "Title — Artist" as its text.
//!
//! Everything here runs on the main thread, as the taskbar calls require.

use std::cell::RefCell;

use tauri::{AppHandle, Manager, WebviewWindow};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance};
use windows::Win32::UI::Shell::{
    DefSubclassProc, ITaskbarList3, SetWindowSubclass, THB_FLAGS, THB_ICON, THB_TOOLTIP,
    THBF_DISABLED, THBF_ENABLED, THBN_CLICKED, THUMBBUTTON, TaskbarList,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateIconFromResourceEx, GetClientRect, HICON, LR_DEFAULTCOLOR, RegisterWindowMessageW,
    WM_COMMAND,
};
use windows::core::{HSTRING, w};

use crate::{NowPlaying, control, tray::label};

const ACTIONS: [&str; 3] = ["prev", "playpause", "next"];

struct Taskbar {
    app: AppHandle,
    window: HWND,
    list: ITaskbarList3,
    icons: Icons,
    /// Sent by Windows each time it makes a button for the window: at first, and
    /// again after the window was hidden or Explorer restarted.
    button_created: u32,
    now: NowPlaying,
    /// The player bar inside the window, in pixels: x, y, width, height.
    player: Option<[i32; 4]>,
}

struct Icons {
    prev: HICON,
    play: HICON,
    pause: HICON,
    next: HICON,
}

thread_local! {
    static TASKBAR: RefCell<Option<Taskbar>> = const { RefCell::new(None) };
}

/// Call before the window is first shown, or its first taskbar button is missed.
pub fn attach(window: &WebviewWindow) {
    let handle = window.clone();
    let _ = window.run_on_main_thread(move || {
        if let Err(err) = hook(&handle) {
            eprintln!("[synapz] no taskbar player: {err}");
        }
    });
}

fn hook(window: &WebviewWindow) -> Result<(), crate::Error> {
    let hwnd = HWND(window.hwnd()?.0);
    let icon = |png: &[u8]| unsafe {
        CreateIconFromResourceEx(png, true, 0x0003_0000, 16, 16, LR_DEFAULTCOLOR)
    };
    let taskbar = Taskbar {
        app: window.app_handle().clone(),
        window: hwnd,
        list: unsafe { CoCreateInstance(&TaskbarList, None, CLSCTX_INPROC_SERVER)? },
        icons: Icons {
            prev: icon(include_bytes!("../icons/thumbar/prev.png"))?,
            play: icon(include_bytes!("../icons/thumbar/play.png"))?,
            pause: icon(include_bytes!("../icons/thumbar/pause.png"))?,
            next: icon(include_bytes!("../icons/thumbar/next.png"))?,
        },
        button_created: unsafe { RegisterWindowMessageW(w!("TaskbarButtonCreated")) },
        now: NowPlaying::default(),
        player: None,
    };
    unsafe { taskbar.list.HrInit()? };
    TASKBAR.set(Some(taskbar));
    unsafe { SetWindowSubclass(hwnd, Some(on_message), 1, 0).ok()? };
    Ok(())
}

extern "system" fn on_message(
    window: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _id: usize,
    _data: usize,
) -> LRESULT {
    TASKBAR.with(|taskbar| {
        // Already borrowed while one of our own calls makes Windows send a message.
        let Ok(taskbar) = taskbar.try_borrow() else { return };
        let Some(taskbar) = taskbar.as_ref() else { return };
        if message == taskbar.button_created {
            taskbar.add();
        } else if message == WM_COMMAND
            && (wparam.0 >> 16) as u32 == THBN_CLICKED
            && let Some(action) = ACTIONS.get(wparam.0 & 0xffff)
        {
            control(&taskbar.app, action);
        }
    });
    unsafe { DefSubclassProc(window, message, wparam, lparam) }
}

impl Taskbar {
    /// Always three buttons: Windows takes a set once, and later calls can only change
    /// how those look.
    fn buttons(&self) -> [THUMBBUTTON; 3] {
        let (toggle, name) = if self.now.is_playing {
            (self.icons.pause, "Pause")
        } else {
            (self.icons.play, "Play")
        };
        let looks = [(self.icons.prev, "Previous"), (toggle, name), (self.icons.next, "Next")];
        std::array::from_fn(|i| {
            let mut button = THUMBBUTTON {
                dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
                iId: i as u32,
                hIcon: looks[i].0,
                dwFlags: if self.now.has_track { THBF_ENABLED } else { THBF_DISABLED },
                ..Default::default()
            };
            for (to, from) in button.szTip.iter_mut().zip(looks[i].1.encode_utf16()) {
                *to = from;
            }
            button
        })
    }

    fn add(&self) {
        if let Err(err) = unsafe { self.list.ThumbBarAddButtons(self.window, &self.buttons()) } {
            eprintln!("[synapz] the taskbar refused the player buttons: {err}");
        }
        self.name();
        self.crop();
    }

    fn name(&self) {
        // Windows cuts it at 260.
        let text = if self.now.has_track { label(&self.now, 255) } else { "Synapz Music".into() };
        let _ = unsafe { self.list.SetThumbnailTooltip(self.window, &HSTRING::from(text)) };
    }

    /// Crop the preview to the player bar. An empty player is left alone: showing a
    /// bare transport is worse than showing the app.
    fn crop(&self) {
        let clip = self.player.filter(|r| self.now.has_track && r[2] >= 80 && r[3] >= 24);
        let clip = clip.and_then(|[x, y, width, height]| {
            let mut all = RECT::default();
            unsafe { GetClientRect(self.window, &mut all).ok()? };
            Some(RECT {
                left: x.max(0),
                top: y.max(0),
                right: (x + width).min(all.right),
                bottom: (y + height).min(all.bottom),
            })
        });
        let clip = clip.as_ref().map_or(std::ptr::null(), std::ptr::from_ref);
        let _ = unsafe { self.list.SetThumbnailClip(self.window, clip) };
    }
}

pub fn update(_app: &AppHandle, now: &NowPlaying) {
    with(|taskbar| {
        let was = taskbar.now.has_track;
        taskbar.now = now.clone();
        let _ = unsafe { taskbar.list.ThumbBarUpdateButtons(taskbar.window, &taskbar.buttons()) };
        taskbar.name();
        // Play and pause don't move the bar.
        if was != now.has_track {
            taskbar.crop();
        }
    });
}

pub fn set_player_rect(_app: &AppHandle, rect: [i32; 4]) {
    with(|taskbar| {
        taskbar.player = Some(rect);
        taskbar.crop();
    });
}

fn with(change: impl FnOnce(&mut Taskbar)) {
    TASKBAR.with(|taskbar| {
        if let Ok(mut taskbar) = taskbar.try_borrow_mut()
            && let Some(taskbar) = taskbar.as_mut()
        {
            change(taskbar);
        }
    });
}
