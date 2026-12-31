use crate::{required, storage::TerminalCommand, AppState};
use serde_json::Value;
use std::{fs::File, io::Write, path::Path, sync::mpsc};
use uuid::Uuid;

pub fn validate_profile(host: &Value) -> Result<(), String> {
    if let Some(command) = host.get("startupCommand") {
        let command = command.as_str().ok_or("Invalid startup command")?;
        if command.len() > 4096 {
            return Err("Startup commands must fit in 4096 UTF-8 bytes.".into());
        }
        if command.chars().any(|c| c != '\n' && c.is_control()) {
            return Err(
                "Only line breaks are allowed as control characters in startup commands.".into(),
            );
        }
    }
    if let Some(value) = host.get("savedForwards") {
        let rules = value.as_array().ok_or("Saved forwards must be a list")?;
        if rules.len() > 32 {
            return Err("A host can have at most 32 saved forwards.".into());
        }
        let mut ids = std::collections::HashSet::new();
        for rule in rules {
            if !ids.insert(required(rule, "id")?) {
                return Err("Duplicate forwarding rule ID".into());
            }
            let kind = required(rule, "type")?;
            if !matches!(kind, "local" | "remote" | "dynamic") {
                return Err("Invalid forwarding rule type".into());
            }
            if !rule["autoStart"].is_boolean() {
                return Err("Invalid forwarding auto-start option".into());
            }
            endpoint(rule, "bindHost", "bindPort")?;
            if kind != "dynamic" {
                endpoint(rule, "targetHost", "targetPort")?;
            }
        }
    }
    Ok(())
}

fn endpoint(rule: &Value, host: &str, port: &str) -> Result<(), String> {
    let address = required(rule, host)?;
    if address.len() > 253
        || address.chars().any(|c| c.is_control() || c.is_whitespace())
        || !matches!(rule[port].as_u64(), Some(1..=65535))
    {
        return Err("Enter a valid forwarding address and port (1–65535).".into());
    }
    Ok(())
}

pub fn record(state: &AppState, action: &str, payload: &Value) -> Result<Value, String> {
    let id =
        Uuid::parse_str(required(payload, "recordingId")?).map_err(|_| "Invalid recording ID")?;
    let path = if action == "ssh_record_start" {
        Some(required(payload, "path")?.into())
    } else {
        None
    };
    let (sender, reply) = mpsc::channel();
    let sessions = state.inner.sessions.lock().map_err(|e| e.to_string())?;
    sessions
        .get(required(payload, "sessionId")?)
        .ok_or("SSH session has ended")?
        .sender
        .send(TerminalCommand::Record(id, path, sender))
        .map_err(|_| "SSH session has ended")?;
    drop(sessions);
    reply.recv().map_err(|_| "SSH session has ended")??;
    Ok(Value::Null)
}

pub fn save_transcript(payload: &Value) -> Result<Value, String> {
    let path = Path::new(required(payload, "path")?);
    let text = payload["text"].as_str().ok_or("Missing scrollback")?;
    if !path.is_absolute() || path.file_name().is_none() {
        return Err("Choose an absolute path for the transcript.".into());
    }
    let mut file = File::create_new(path)
        .map_err(|e| format!("Could not create transcript (choose a new file): {e}"))?;
    file.write_all(text.as_bytes())
        .and_then(|_| file.sync_all())
        .map_err(|e| format!("Transcript is incomplete: {e}"))?;
    Ok(Value::Null)
}

fn http_url(value: &str) -> Result<tauri::Url, String> {
    if value.len() > 8192 || value.chars().any(char::is_control) {
        return Err("Invalid web address".into());
    }
    let url = tauri::Url::parse(value).map_err(|_| "Invalid web address")?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Choose an HTTP or HTTPS web address without embedded credentials.".into());
    }
    Ok(url)
}

pub fn open_url(value: &str) -> Result<Value, String> {
    let url = http_url(value)?;
    #[cfg(windows)]
    {
        #[link(name = "shell32")]
        extern "system" {
            fn ShellExecuteW(
                window: usize,
                verb: *const u16,
                file: *const u16,
                parameters: *const u16,
                directory: *const u16,
                show: i32,
            ) -> isize;
        }
        let file: Vec<_> = url.as_str().encode_utf16().chain([0]).collect();
        let open: Vec<_> = "open".encode_utf16().chain([0]).collect();
        // ShellExecute receives the validated URL as a document, without a command interpreter.
        if unsafe {
            ShellExecuteW(
                0,
                open.as_ptr(),
                file.as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                1,
            )
        } <= 32
        {
            return Err("Windows could not open the default browser.".into());
        }
    }
    #[cfg(not(windows))]
    std::process::Command::new(if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    })
    .arg(url.as_str())
    .spawn()
    .map_err(|e| e.to_string())?;
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn terminal_links_only_open_web_pages() {
        assert!(http_url("https://example.com/a?q=test").is_ok());
        for text in [
            "file:///tmp/f",
            "javascript:alert(1)",
            "https://joe@host/x",
            "https://a/\rfoo",
        ] {
            assert!(http_url(text).is_err());
        }
    }
    #[test]
    fn scrollback_keeps_existing_files_untouched() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("output.txt");
        save_transcript(&json!({"path":path,"text":"hello\n✓"})).unwrap();
        assert!(save_transcript(&json!({"path":path,"text":"replacement"})).is_err());
        assert_eq!(std::fs::read_to_string(path).unwrap(), "hello\n✓");
        assert!(save_transcript(&json!({"path":"relative.txt","text":"x"})).is_err());
    }
    #[test]
    fn startup_commands_accept_line_feeds_and_count_utf8_bytes() {
        for value in ["", " ", "\n \n", "clear", "cls", "cd /tmp\n  echo ✓\n"] {
            assert!(validate_profile(&json!({"startupCommand":value})).is_ok());
        }
        let limit = "🖥".repeat(1024);
        assert_eq!(limit.len(), 4096);
        assert!(validate_profile(&json!({"startupCommand":limit})).is_ok());
        assert!(validate_profile(&json!({"startupCommand":limit + "\n"})).is_err());
        for value in [
            "\r",
            "\r\n",
            "\0",
            "\t",
            "\u{001b}[2J",
            "\u{007f}",
            "\u{0085}",
        ] {
            assert!(validate_profile(&json!({"startupCommand":value})).is_err());
        }
        assert!(validate_profile(&json!({"startupCommand":["clear","cls"]})).is_err());
    }

    #[test]
    fn rejects_control_sequences_and_bad_saved_ports() {
        assert!(validate_profile(&json!({"startupCommand":"cd /tmp && ls -l"})).is_ok());
        assert!(validate_profile(&json!({"startupCommand":"ls\rwhoami"})).is_err());
        let mut host = json!({"savedForwards":[{"id":"1","type":"dynamic","bindHost":"127.0.0.1","bindPort":1080,"autoStart":false}]});
        assert!(validate_profile(&host).is_ok());
        host["savedForwards"][0]["bindPort"] = json!(65536);
        assert!(validate_profile(&host).is_err());
    }
}
