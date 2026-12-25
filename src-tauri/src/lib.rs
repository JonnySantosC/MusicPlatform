#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::Mutex;
use std::time::Duration;
use tauri::{Manager, RunEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_shell::{
    process::{CommandChild, CommandEvent},
    ShellExt,
};

/// The music server this window started, so closing the window stops it.
struct Server(Mutex<Option<CommandChild>>);

fn is_backend_healthy(url: &str) -> bool {
    let client = match reqwest::blocking::Client::builder()
        .timeout(Duration::from_millis(250))
        .build()
    {
        Ok(c) => c,
        Err(_) => return false,
    };

    match client.get(url).send() {
        // Something else using this port must not be taken for the music server.
        Ok(resp) => {
            resp.status().is_success()
                && resp.text().is_ok_and(|body| body.contains("monkey-music-api"))
        }
        Err(_) => false,
    }
}

/// What the server says, as it happens.
type Events = tauri::async_runtime::Receiver<CommandEvent>;

/// Says why nothing works, rather than leaving a window that does nothing.
fn explain(app: &tauri::AppHandle, message: String) {
    app.dialog()
        .message(message)
        .title("Monkey Music")
        .kind(MessageDialogKind::Error)
        .show(|_| {});
}

fn start_server(app: &tauri::App) -> Result<(Events, CommandChild), tauri_plugin_shell::Error> {
    // Use the folder containing monkey-music.exe as the working directory
    // so the sidecar can find yt-dlp.exe / ffmpeg.exe / ffprobe.exe
    // both in development and after installation.
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()))
        .unwrap_or_else(|| std::path::PathBuf::from("."));

    // Where the server notes when it last updated yt-dlp (once a week).
    let stamp = app
        .path()
        .app_local_data_dir()
        .ok()
        .filter(|dir| std::fs::create_dir_all(dir).is_ok())
        .map(|dir| dir.join("yt-dlp-updated"));

    // An installed app has yt-dlp and ffmpeg beside the program; the server
    // would otherwise only look in a "bin" folder, as development has.
    let tools = exe_dir.join("yt-dlp.exe").is_file().then(|| exe_dir.clone());

    let mut command = app
        .shell()
        .sidecar("monkey-server")?
        .current_dir(exe_dir);
    if let Some(tools) = tools {
        command = command.env("MONKEY_BIN_DIR", tools);
    }
    if let Some(stamp) = stamp {
        command = command.env("MONKEY_UPDATE_STAMP", stamp);
    }

    command
        .env("HOST", "127.0.0.1")
        .env("PORT", "4173")
        // The server stops by itself if this program is force-closed.
        .env("MONKEY_PARENT_PID", std::process::id().to_string())
        .spawn()
}

/// Windows ends only the process asked for, so yt-dlp and ffmpeg would keep
/// running after the window closed. Take the server's children down with it.
#[cfg(windows)]
fn stop_tree(pid: u32) {
    use std::os::windows::process::CommandExt;
    const NO_WINDOW: u32 = 0x0800_0000;
    let _ = std::process::Command::new("taskkill")
        .args(["/PID", &pid.to_string(), "/T", "/F"])
        .creation_flags(NO_WINDOW)
        .status();
}

/// Elsewhere the server ends its own children when it is told to stop.
#[cfg(not(windows))]
fn stop_tree(_pid: u32) {}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            app.manage(Server(Mutex::new(None)));

            if is_backend_healthy("http://127.0.0.1:4173/api/health") {
                return Ok(());
            }

            match start_server(app) {
                Ok((mut events, child)) => {
                    if let Ok(mut server) = app.state::<Server>().0.lock() {
                        *server = Some(child);
                    }
                    // Starting is not the same as staying up, such as when the port is taken.
                    let handle = app.handle().clone();
                    tauri::async_runtime::spawn(async move {
                        while let Some(event) = events.recv().await {
                            if !matches!(event, CommandEvent::Terminated(_)) {
                                continue;
                            }
                            // Taken out when the window closes: then stopping is expected.
                            let unasked = handle.state::<Server>().0.lock().is_ok_and(|s| s.is_some());
                            if unasked {
                                explain(
                                    &handle,
                                    "Monkey Music's music server stopped. Another program may be using port 4173. Restarting the computer usually fixes this.\n\nEl servidor de música de Monkey Music se detuvo. Otro programa puede estar usando el puerto 4173. Reiniciar la computadora suele solucionarlo."
                                        .into(),
                                );
                            }
                        }
                    });
                }
                Err(err) => explain(
                    app.handle(),
                    format!(
                        "Monkey Music could not start its music server. A virus scanner may have blocked monkey-server. Reinstalling usually fixes this.\n\nMonkey Music no pudo iniciar su servidor de música. Es posible que un antivirus haya bloqueado monkey-server. Reinstalar suele solucionarlo.\n\n{err}"
                    ),
                ),
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Monkey Music")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                let child = app.state::<Server>().0.lock().ok().and_then(|mut s| s.take());
                if let Some(child) = child {
                    stop_tree(child.pid());
                    let _ = child.kill();
                }
            }
        });
}
