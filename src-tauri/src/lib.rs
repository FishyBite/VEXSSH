mod agent_forward;
mod clipboard;
mod database;
mod diagnostics;
mod file_checksum;
mod files;
mod ftp;
mod host_check;
#[cfg(windows)]
mod local_shell;
mod log_tail;
mod monitor;
mod network_tools;
mod operations;
mod profile_exchange;
mod profile_paths;
mod rdp;
#[path = "serial/recording.rs"]
mod recording;
mod remote_archive;
mod security;
mod serial;
mod ssh;
mod ssh_attempt;
mod ssh_config_import;
mod storage;
mod terminal_tools;
mod transfers;
mod tunnels;
mod updates;
mod vnc;
mod window_style;

use serde_json::{json, Value};
pub use storage::AppState;
use tauri::Manager;
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
pub use updates::helper_requested as run_update_helper_if_requested;

pub fn required<'a>(value: &'a Value, name: &str) -> Result<&'a str, String> {
    value
        .get(name)
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| format!("Missing {name}"))
}

pub fn dispatch(
    state: &AppState,
    app: &tauri::AppHandle,
    action: &str,
    payload: Value,
) -> Result<Value, String> {
    match action {
        #[cfg(windows)]
        action if action.starts_with("local_shell_") => {
            local_shell::dispatch(app, action, &payload)
        }
        action if action.starts_with("vnc_") => vnc::dispatch(app, state, action, &payload),
        "host_check" => host_check::check(state, &payload),
        "network_probe" | "certificate_inspect" | "api_request" => {
            network_tools::dispatch(action, &payload)
        }
        action if action.starts_with("ops_") => operations::dispatch(state, action, &payload),
        "ftp_download" | "ftp_upload" => transfers::dispatch(state, app, action, payload),
        "ftp_list" => ftp::dispatch(action, &payload),
        action if action.starts_with("rdp_") => rdp::dispatch(app, action, payload),
        action if action.starts_with("serial_") => serial::dispatch(app, action, payload),
        "clipboard_read_text" => clipboard::read_text().map(Value::String),
        "clipboard_write_text" => {
            let text = payload
                .get("text")
                .and_then(Value::as_str)
                .ok_or("Missing clipboard text")?;
            clipboard::write_text(app, text)?;
            Ok(Value::Null)
        }
        "window_theme" => window_style::set_theme(app, payload),
        "window_ready" => {
            window_style::reveal(app)?;
            Ok(Value::Null)
        }
        "diagnostics_report" => Ok(diagnostics::report(state, app, payload)),
        action if action.starts_with("db_") => database::dispatch(state, action, payload),
        action if action.starts_with("updates_") => {
            updates::dispatch(state, Some(app), action, payload)
        }
        "ssh_config_preview" => {
            ssh_config_import::preview(app, payload["browse"].as_bool() == Some(true))
        }
        "state_load" => state.config(),
        "workspace_delete" => state.delete_workspace(required(&payload, "id")?),
        "state_library_edit" => state.edit_library(payload),
        "state_save" => {
            state.save_checked_config(
                payload.get("config").cloned().ok_or("Missing config")?,
                payload.get("expectedWorkspaces"),
            )?;
            Ok(json!({"ok":true}))
        }
        "ssh_connect" => ssh::connect(state, app, payload),
        "open_web_url" => terminal_tools::open_url(required(&payload, "url")?),
        "ssh_scrollback_export" => terminal_tools::save_transcript(&payload),
        "ssh_record_start" | "ssh_record_stop" => terminal_tools::record(state, action, &payload),
        "ssh_begin_connect" => ssh_attempt::begin(state, required(&payload, "attemptId")?),
        "ssh_cancel_connect" => ssh_attempt::cancel(state, required(&payload, "attemptId")?),
        "ssh_open_here" => ssh::open_here(state, app, payload),
        "ssh_check_path_target" => {
            let source = state.session_binding(required(&payload, "sourceId")?)?;
            let target = state.session_binding(required(&payload, "targetId")?)?;
            if source != target {
                return Err("Choose a terminal connected to the same verified host.".into());
            }
            Ok(Value::Null)
        }
        "file_tail" | "file_tail_close" => log_tail::dispatch(state, action, &payload),
        "file_archive" => remote_archive::dispatch(state, &payload),
        "ssh_attach" | "ssh_write" | "ssh_resize" | "ssh_disconnect" => {
            ssh::control(state, action, payload)
        }
        "sessions_list" => state.sessions_list(),
        "monitor" => monitor::read(state, payload),
        "monitor_terminate" => monitor::terminate(state, payload),
        action
            if action.starts_with("keys_")
                || action.starts_with("known_hosts_")
                || action.starts_with("backup_")
                || action.starts_with("snippets_")
                || action == "credential_delete"
                || action == "identity_inspect" =>
        {
            security::dispatch(state, action, payload)
        }
        action if action.starts_with("tunnels_") => tunnels::dispatch(state, action, payload),
        action if action.starts_with("file_checksum_") => {
            file_checksum::dispatch(state, action, &payload)
        }
        action if action.starts_with("file_") => files::dispatch(state, app, action, payload),
        action if action.starts_with("transfer_") => {
            transfers::dispatch(state, app, action, payload)
        }
        _ => Err(format!("Unknown action: {action}")),
    }
}

#[tauri::command]
async fn request(
    state: tauri::State<'_, AppState>,
    app: tauri::AppHandle,
    action: String,
    payload: Value,
) -> Result<Value, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || dispatch(&state, &app, &action, payload))
        .await
        .map_err(|error| error.to_string())?
}

fn startup_error(app: &tauri::AppHandle, message: String) {
    let exit = app.clone();
    app.dialog()
        .message(message)
        .title("VEXSSH could not open")
        .kind(MessageDialogKind::Error)
        .show(move |_| exit.exit(1));
}

pub fn run() {
    tauri::Builder::default()
        .manage(vnc::VncSessions::default())
        .manage(serial::SerialSessions::default())
        .on_page_load(|webview, event| {
            if webview.label() == "main"
                && matches!(event.event(), tauri::webview::PageLoadEvent::Started)
            {
                #[cfg(windows)]
                if let Some(shells) = webview.try_state::<local_shell::LocalShells>() {
                    shells.close_all();
                }
                webview.state::<vnc::VncSessions>().close_all();
                webview.state::<serial::SerialSessions>().close_all();
                let app = webview.app_handle().clone();
                let _ = webview
                    .app_handle()
                    .run_on_main_thread(move || rdp::close_all(&app));
            }
        })
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let state = app
                .path()
                .app_data_dir()
                .map_err(|error| error.to_string())
                .and_then(|directory| {
                    let directory = profile_paths::existing_profile(
                        directory,
                        std::env::current_exe().ok().as_deref(),
                    );
                    #[cfg(debug_assertions)]
                    let directory = std::env::var_os("VEXSSH_TEST_DATA_DIR")
                        .map(std::path::PathBuf::from)
                        .unwrap_or(directory);
                    AppState::new(directory)
                });
            let state = match state {
                Ok(state) => state,
                Err(error) => {
                    startup_error(
                        app.handle(),
                        format!("Could not open your local workspace data.\n\n{error}"),
                    );
                    return Ok(());
                }
            };
            #[cfg(windows)]
            app.manage(local_shell::LocalShells::default());
            updates::initialize(&state);
            app.manage(state);
            if let Err(error) = window_style::initialize(app.handle()) {
                startup_error(
                    app.handle(),
                    format!("Could not create the workspace window.\n\n{error}"),
                );
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![request])
        .build(tauri::generate_context!())
        .expect("Unable to initialize VEXSSH")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                #[cfg(windows)]
                if let Some(shells) = app.try_state::<local_shell::LocalShells>() {
                    shells.close_all();
                }
                app.state::<vnc::VncSessions>().close_all();
                app.state::<serial::SerialSessions>().close_all();
                if let Some(state) = app.try_state::<AppState>() {
                    state.shutdown();
                    updates::on_exit(&state);
                }
            }
        });
}
