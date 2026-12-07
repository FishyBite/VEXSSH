use crate::{files::remote_join, required, AppState};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::io::{BufRead, BufReader, Read, Write};

const HELPER: &str = include_str!("remote_archive.py");

fn archive_job(payload: &Value) -> Result<Value, String> {
    let folder = required(payload, "folder")?;
    if !folder.starts_with('/')
        || folder.len() > 4096
        || folder.chars().any(char::is_control)
        || folder.split('/').any(|part| part == "." || part == "..")
    {
        return Err("Choose an absolute remote folder.".into());
    }
    let mode = required(payload, "mode")?;
    let output = required(payload, "output")?;
    let name = |value: &str| {
        remote_join(folder, value)?;
        if value.len() > 255 || value.chars().any(char::is_control) || value.contains(':') {
            return Err("Unsupported file name.".into());
        }
        Ok::<_, String>(())
    };
    name(output)?;
    let entries = payload["entries"]
        .as_array()
        .filter(|e| !e.is_empty() && e.len() <= 256)
        .ok_or("Select between 1 and 256 files or folders.")?;
    let mut names = HashSet::new();
    for value in entries {
        let item = value.as_str().ok_or("Invalid archive selection.")?;
        name(item)?;
        if item == output || !names.insert(item) {
            return Err("Choose distinct source and destination names.".into());
        }
    }
    let valid = match mode {
        "zip" => output.to_ascii_lowercase().ends_with(".zip"),
        "tar.gz" => output.to_ascii_lowercase().ends_with(".tar.gz"),
        "extract" if entries.len() == 1 => {
            let archive = entries[0].as_str().unwrap_or_default().to_ascii_lowercase();
            [".zip", ".tar.gz", ".tgz"]
                .iter()
                .any(|s| archive.ends_with(s))
        }
        _ => false,
    };
    if !valid {
        return Err("Choose a .zip or .tar.gz archive and the matching format.".into());
    }
    Ok(json!({ "folder":folder, "entries":entries, "output":output, "mode":mode }))
}

pub fn dispatch(state: &AppState, payload: &Value) -> Result<Value, String> {
    let job = archive_job(payload)?;
    let argument = STANDARD.encode(job.to_string());
    let session = state.open_session_for(required(payload, "sessionId")?)?;
    let mut channel = session.channel_session().map_err(|e| e.to_string())?;
    channel
        .handle_extended_data(ssh2::ExtendedData::Merge)
        .map_err(|e| e.to_string())?;
    // Standard base64 contains no shell metacharacters and cannot start an option.
    channel
        .exec(&format!("python3 -I - {argument}"))
        .map_err(|e| e.to_string())?;
    channel
        .write_all(HELPER.as_bytes())
        .map_err(|e| e.to_string())?;
    channel.send_eof().map_err(|e| e.to_string())?;
    let mut output = BufReader::new(&mut channel);
    let mut detail = String::new();
    loop {
        let mut line = Vec::new();
        let size = output
            .by_ref()
            .take(8193)
            .read_until(b'\n', &mut line)
            .map_err(|e| e.to_string())?;
        if size == 0 {
            break;
        }
        if size > 8192 {
            return Err("Unexpected remote archive output.".into());
        }
        let text = String::from_utf8_lossy(&line);
        if text.trim() != "WORKING" {
            detail = text.trim().into();
        }
    }
    channel.wait_close().map_err(|e| e.to_string())?;
    if channel.exit_status().map_err(|e| e.to_string())? != 0 {
        return Err(format!(
            "Archive operation failed. {detail} (Requires Python 3 on the remote host.)"
        ));
    }
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "Run with tests/archive-ssh.py on an isolated loopback fixture"]
    fn archive_roundtrip_over_verified_ssh() {
        let fixture: Value = serde_json::from_slice(
            &std::fs::read(std::env::var("VEXSSH_TEST_ARCHIVE").unwrap()).unwrap(),
        )
        .unwrap();
        let dir = tempfile::tempdir().unwrap();
        let state = AppState::new(dir.path().to_owned()).unwrap();
        let port = fixture["port"].as_u64().unwrap() as u16;
        state
            .save_config(
                json!({"hosts":[{"id":"archive","hostname":"127.0.0.1","port":port,
            "username":"fixture","authMethod":"password"}]}),
            )
            .unwrap();
        crate::security::trust_host(
            &state,
            "archive",
            "127.0.0.1",
            port,
            fixture["fingerprint"].as_str().unwrap(),
        )
        .unwrap();
        crate::ssh::seed_test_credential(
            &state,
            "archive",
            json!({"password":fixture["password"]}),
        );
        let binding = state.capture_binding("archive").unwrap();
        let (sender, _receiver) = std::sync::mpsc::channel();
        state.inner.sessions.lock().unwrap().insert(
            "tab".into(),
            crate::storage::TerminalSession {
                host_id: "archive".into(),
                binding,
                sender,
            },
        );
        let folder = fixture["folder"].as_str().unwrap();
        let src = "owner's; files [old]";
        for fmt in ["zip", "tar.gz"] {
            let archive = format!("team's backup.{fmt}");
            let out = format!("unpacked {fmt}");
            let create = json!({"sessionId":"tab","folder":folder,"entries":[src],"output":archive,"mode":fmt});
            dispatch(&state, &create).unwrap();
            assert!(dispatch(&state, &create)
                .unwrap_err()
                .contains("already exists"));
            let extract = json!({"sessionId":"tab","folder":folder,"entries":[archive],"output":out,"mode":"extract"});
            dispatch(&state, &extract).unwrap();
            assert!(dispatch(&state, &extract)
                .unwrap_err()
                .contains("already exists"));
        }
    }

    #[test]
    fn validates_names_and_format_without_interpolating_shell_text() {
        let mut job = json!({"folder":"/data","entries":["sales; 'week 1'"],"output":"report.zip","mode":"zip"});
        assert!(archive_job(&job).is_ok());
        for bad in ["..", "../a", "a/b", "x\ny", ""] {
            job["entries"] = json!([bad]);
            assert!(archive_job(&job).is_err());
        }
        job["entries"] = json!(["report.zip"]);
        assert!(archive_job(&job).is_err());
    }
}
