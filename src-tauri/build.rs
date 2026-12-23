// The page is served from http://localhost, so to Tauri it is a remote page. Such
// a page may call only the commands listed here and allowed in capabilities/.
fn main() {
    // The version comes from there, and Tauri only watches its own config file.
    println!("cargo:rerun-if-changed=../package.json");
    let commands = tauri_build::AppManifest::new().commands(&[
        "clear_presence",
        "discord_status",
        "link_listening",
        "local_add_folder",
        "local_remove_folder",
        "local_scan",
        "mini_close",
        "mini_control",
        "mini_drag",
        "mini_expand",
        "mini_state",
        "open_oauth",
        "restart_to_update",
        "set_desktop_prefs",
        "set_now_playing",
        "set_player_rect",
        "set_presence",
        "take_link",
        "toggle_mini",
        "update_status",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands))
        .expect("failed to run the Tauri build script");
}
