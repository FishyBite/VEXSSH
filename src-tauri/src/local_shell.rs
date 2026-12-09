use crate::required;
use base64::{engine::general_purpose::STANDARD, Engine};
use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{Read, Write},
    path::PathBuf,
    sync::{Arc, Mutex},
    thread,
};
use tauri::{AppHandle, Emitter, Manager};
use uuid::Uuid;

struct Session {
    master: Mutex<Box<dyn MasterPty + Send>>,
    writer: Mutex<Box<dyn Write + Send>>,
    killer: Mutex<Box<dyn ChildKiller + Send + Sync>>,
}

impl Session {
    fn stop(&self) {
        let _ = self.killer.lock().unwrap_or_else(|e| e.into_inner()).kill();
    }
}

#[derive(Default)]
pub struct LocalShells(Mutex<HashMap<Uuid, Arc<Session>>>);

impl LocalShells {
    pub fn close_all(&self) {
        let sessions = std::mem::take(&mut *self.0.lock().unwrap_or_else(|e| e.into_inner()));
        for session in sessions.into_values() {
            session.stop();
        }
    }
}

fn size(payload: &Value) -> Result<PtySize, String> {
    let dimension = |name: &str| {
        payload[name]
            .as_u64()
            .filter(|n| (1..=2048).contains(n))
            .map(|n| n as u16)
            .ok_or_else(|| format!("Invalid terminal {name}."))
    };
    Ok(PtySize {
        cols: dimension("cols")?,
        rows: dimension("rows")?,
        ..Default::default()
    })
}

fn use_system_libraries() -> Result<(), String> {
    // portable-pty probes for an optional conpty.dll by basename. The single-file
    // Windows distribution relies on the OS copy, including when run from Downloads.
    #[link(name = "kernel32")]
    extern "system" {
        fn SetDefaultDllDirectories(flags: u32) -> i32;
    }
    const LOAD_LIBRARY_SEARCH_SYSTEM32: u32 = 0x800;
    if unsafe { SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32) } == 0 {
        return Err(std::io::Error::last_os_error().to_string());
    }
    Ok(())
}

fn command(shell: &str) -> Result<CommandBuilder, String> {
    let system =
        PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows directory is unavailable.")?)
            .join("System32");
    let executable = match shell {
        "powershell" => "WindowsPowerShell/v1.0/powershell.exe",
        "cmd" => "cmd.exe",
        "wsl" | "x11" => "wsl.exe",
        _ => return Err("Unknown local shell.".into()),
    };
    let mut cmd = CommandBuilder::new(system.join(executable));
    if shell == "powershell" {
        cmd.arg("-NoLogo");
    }
    if shell == "cmd" {
        cmd.arg("/D");
    }
    if shell == "wsl" {
        cmd.arg("--cd");
        cmd.arg("~");
    }
    if let Some(home) = std::env::var_os("USERPROFILE") {
        cmd.cwd(home);
    }
    cmd.env("TERM", "xterm-256color");
    Ok(cmd)
}

fn x11_args(host: &Value) -> Result<Vec<String>, String> {
    if host
        .get("jumpHostId")
        .and_then(Value::as_str)
        .is_some_and(|v| !v.is_empty())
    {
        return Err("Choose a direct SSH host for WSL X11 forwarding.".into());
    }
    let (address, port) = crate::rdp::endpoint(host)?;
    let user = required(host, "username")?;
    if user.starts_with('-') || user.chars().any(char::is_control) {
        return Err("Invalid SSH username.".into());
    }
    let mut args = [
        "--exec",
        "/usr/bin/ssh",
        "-F",
        "/dev/null",
        "-X",
        "-oForwardX11Trusted=no",
        "-oStrictHostKeyChecking=ask",
        "-oForwardAgent=no",
        "-p",
    ]
    .map(str::to_owned)
    .to_vec();
    args.extend([
        port.to_string(),
        "-l".into(),
        user.to_owned(),
        "--".into(),
        address,
    ]);
    Ok(args)
}

pub fn dispatch(app: &AppHandle, action: &str, payload: &Value) -> Result<Value, String> {
    let id = required(payload, "id")?
        .parse::<Uuid>()
        .map_err(|_| "Invalid local tab.")?;
    let service = app.state::<LocalShells>();
    let mut sessions = service.0.lock().map_err(|e| e.to_string())?;
    match action {
        "local_shell_open" => {
            if sessions.contains_key(&id) || sessions.len() >= 32 {
                return Err("Close a local shell before opening another.".into());
            }
            let shell = required(payload, "shell")?;
            let mut cmd = command(shell)?;
            if shell == "x11" {
                let config = app.state::<crate::AppState>().config()?;
                let id = required(payload, "hostId")?;
                let host = config["hosts"]
                    .as_array()
                    .and_then(|all| all.iter().find(|host| host["id"] == id))
                    .ok_or("Saved SSH profile not found.")?;
                cmd.args(x11_args(host)?);
            }
            use_system_libraries()?;
            let pair = native_pty_system()
                .openpty(size(payload)?)
                .map_err(|e| e.to_string())?;
            let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
            let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
            let mut child = pair
                .slave
                .spawn_command(cmd)
                .map_err(|e| format!("Could not start the local shell: {e}"))?;
            drop(pair.slave);
            let session = Arc::new(Session {
                killer: Mutex::new(child.clone_killer()),
                writer: Mutex::new(writer),
                master: Mutex::new(pair.master),
            });
            sessions.insert(id, session);
            let emitter = app.clone();
            let output = thread::spawn(move || {
                let mut buf = [0u8; 16384];
                while let Ok(count) = reader.read(&mut buf) {
                    if count == 0
                        || emitter
                            .emit(
                                "local-shell-data",
                                json!({"id":id,"data":STANDARD.encode(&buf[..count])}),
                            )
                            .is_err()
                    {
                        break;
                    }
                }
            });
            let app = app.clone();
            thread::spawn(move || {
                let exit_code = child.wait().ok().map(|status| status.exit_code());
                let session = app
                    .state::<LocalShells>()
                    .0
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .remove(&id);
                // Closing the pseudoconsole flushes the final screen and releases the reader.
                drop(session);
                let _ = output.join();
                let _ = app.emit("local-shell-closed", json!({"id":id,"exitCode":exit_code}));
            });
        }
        "local_shell_close" => {
            let session = sessions.remove(&id);
            drop(sessions);
            if let Some(session) = session {
                session.stop();
            }
        }
        "local_shell_write" | "local_shell_resize" => {
            let session = sessions
                .get(&id)
                .cloned()
                .ok_or("Local shell has closed.")?;
            drop(sessions);
            if action == "local_shell_write" {
                let data = required(payload, "text")?;
                if data.len() > 512 * 1024 {
                    return Err("Local terminal input is too large.".into());
                }
                session
                    .writer
                    .lock()
                    .map_err(|e| e.to_string())?
                    .write_all(data.as_bytes())
                    .map_err(|e| e.to_string())?;
            } else {
                session
                    .master
                    .lock()
                    .map_err(|e| e.to_string())?
                    .resize(size(payload)?)
                    .map_err(|e| e.to_string())?;
            }
        }
        _ => return Err("Unknown local shell action.".into()),
    }
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn x11_uses_untrusted_forwarding_and_separate_arguments() {
        let mut host = json!({"hostname":"example.org","port":2222,"username":"core"});
        let args = x11_args(&host).unwrap();
        assert!(args.iter().any(|arg| arg == "-oForwardX11Trusted=no"));
        assert!(args.ends_with(&[
            "-l".into(),
            "core".into(),
            "--".into(),
            "example.org".into()
        ]));
        host["hostname"] = json!("-oProxyCommand=anything");
        assert!(x11_args(&host).is_err());
    }

    #[test]
    fn command_prompt_round_trip() {
        use_system_libraries().unwrap();
        let pair = native_pty_system().openpty(PtySize::default()).unwrap();
        let mut reader = pair.master.try_clone_reader().unwrap();
        let mut writer = pair.master.take_writer().unwrap();
        let mut child = pair.slave.spawn_command(command("cmd").unwrap()).unwrap();
        drop(pair.slave);
        let (received, output) = std::sync::mpsc::channel();
        let reader_thread = thread::spawn(move || {
            let mut bytes = [0; 4096];
            while let Ok(n) = reader.read(&mut bytes) {
                if n == 0 || received.send(bytes[..n].to_vec()).is_err() {
                    break;
                }
            }
        });
        let started = std::time::Instant::now();
        let mut screen = Vec::new();
        let mut reported = false;
        let mut sent = false;
        loop {
            if let Ok(chunk) = output.recv_timeout(std::time::Duration::from_millis(50)) {
                screen.extend(chunk);
                // ConPTY asks for the cursor position before starting cmd. xterm answers
                // the device-status query automatically when it renders the first packet.
                if !reported && screen.windows(4).any(|s| s == b"\x1b[6n") {
                    writer.write_all(b"\x1b[1;1R").unwrap();
                    reported = true;
                }
                if !sent && screen.contains(&b'>') {
                    writer.write_all(b"@echo VEX_%OS%_PTY\rexit\r").unwrap();
                    sent = true;
                }
                if String::from_utf8_lossy(&screen).contains("VEX_Windows_NT_PTY") {
                    break;
                }
            }
            if started.elapsed().as_secs() > 12 {
                let _ = child.kill();
                panic!(
                    "CMD session did not reply: {:?}",
                    String::from_utf8_lossy(&screen)
                );
            }
        }
        let _ = child.kill();
        let _ = child.wait();
        drop(writer);
        drop(pair.master);
        drop(output);
        reader_thread.join().unwrap();
    }
}
