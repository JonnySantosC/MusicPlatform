#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::time::Duration;
use tauri::Manager;
use tauri_plugin_shell::ShellExt;

fn wait_for_backend(url: &str) -> bool {
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_millis(500))
        .build();
    if let Ok(c) = client {
        for _ in 0..40 {
            if let Ok(resp) = c.get(url).send() {
                if resp.status().is_success() {
                    return true;
                }
            }
            std::thread::sleep(Duration::from_millis(250));
        }
    }
    false
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let sidecar = app
                .shell()
                .sidecar("aura-server")
                .expect("missing aura-server sidecar")
                .env("HOST", "127.0.0.1")
                .env("PORT", "4173");

            let (mut _rx, _child) = sidecar.spawn().expect("failed to spawn aura-server");

            let ready = wait_for_backend("http://127.0.0.1:4173/api/health");
            let url = if ready {
                "http://127.0.0.1:4173"
            } else {
                "http://localhost:5173"
            };

            let window = tauri::WebviewWindowBuilder::new(
                app,
                "main",
                tauri::WebviewUrl::External(url.parse().unwrap()),
            )
            .title("Aura Music")
            .inner_size(1360.0, 840.0)
            .min_inner_size(900.0, 600.0)
            .build()?;

            let _ = window;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Aura Music");
}