#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::time::Duration;
use tauri_plugin_shell::ShellExt;

fn is_backend_healthy(url: &str) -> bool {
    let client = match reqwest::blocking::Client::builder()
        .timeout(Duration::from_millis(250))
        .build()
    {
        Ok(c) => c,
        Err(_) => return false,
    };

    match client.get(url).send() {
        Ok(resp) => resp.status().is_success(),
        Err(_) => false,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let health_url = "http://127.0.0.1:4173/api/health";

            if is_backend_healthy(health_url) {
                return Ok(());
            }

            // Use the folder containing aura-music.exe as the working directory
            // so the sidecar can find yt-dlp.exe / ffmpeg.exe / ffprobe.exe
            // both in development and after installation.
            let exe_dir = std::env::current_exe()
                .ok()
                .and_then(|p| p.parent().map(|p| p.to_path_buf()))
                .unwrap_or_else(|| std::path::PathBuf::from("."));

            let sidecar = app
                .shell()
                .sidecar("aura-server")
                .expect("missing aura-server sidecar")
                .current_dir(exe_dir)
                .env("HOST", "127.0.0.1")
                .env("PORT", "4173");

            let (mut _rx, _child) = sidecar.spawn().expect("failed to spawn aura-server");
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Aura Music");
}