use crate::required;
use reqwest::Url;
use serde_json::{json, Value};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

const LIST_LIMIT: u64 = 2 * 1024 * 1024;

fn endpoint(payload: &Value, file: bool) -> Result<Url, String> {
    let protocol = required(payload, "protocol")?;
    let scheme = match protocol {
        "ftp" | "explicit" => "ftp",
        "implicit" => "ftps",
        _ => return Err("Choose FTP or FTPS".into()),
    };
    let host = required(payload, "host")?;
    let port = payload["port"]
        .as_u64()
        .and_then(|p| u16::try_from(p).ok())
        .filter(|p| *p != 0)
        .ok_or("Invalid FTP port")?;
    if host.len() > 253
        || host.contains(['/', '\\', '@', '?', '#', '%'])
        || host.chars().any(char::is_whitespace)
    {
        return Err("Invalid FTP host".into());
    }
    let mut url = Url::parse(&format!("{scheme}://localhost/")).map_err(|e| e.to_string())?;
    url.set_host(Some(host)).map_err(|_| "Invalid FTP host")?;
    url.set_port(Some(port)).map_err(|_| "Invalid FTP port")?;
    let path = required(payload, "remotePath")?;
    if !path.starts_with('/') || path.len() > 8192 || path.contains(['\0', '\r', '\n', '\\']) {
        return Err("Choose an absolute remote FTP path".into());
    }
    if file
        && (path.ends_with('/')
            || path
                .rsplit('/')
                .next()
                .is_some_and(|v| v == "." || v == ".."))
    {
        return Err("Choose a remote file".into());
    }
    let mut segments = url.path_segments_mut().map_err(|_| "Invalid FTP path")?;
    segments.clear();
    // An encoded initial slash makes the FTP path server-root-relative.
    segments.push("/");
    for part in path.split('/').filter(|part| !part.is_empty()) {
        if part == "." || part == ".." {
            return Err("Use the resolved remote path".into());
        }
        segments.push(part);
    }
    if !file {
        segments.push("");
    }
    drop(segments);
    Ok(url)
}

fn quote(value: &str) -> Result<String, String> {
    if value.contains(['\0', '\r', '\n']) {
        return Err("FTP settings cannot contain line breaks".into());
    }
    Ok(format!(
        "\"{}\"",
        value.replace('\\', "\\\\").replace('"', "\\\"")
    ))
}

fn auth_config(payload: &Value) -> Result<String, String> {
    let username = required(payload, "username")?;
    let password = payload["password"].as_str().unwrap_or("");
    if username.contains(':') || username.len() > 256 || password.len() > 8192 {
        return Err("Invalid FTP credential".into());
    }
    let mut config = format!("user = {}\n", quote(&format!("{username}:{password}"))?);
    if required(payload, "protocol")? != "ftp" {
        config.push_str("ssl-reqd\n");
    } else if payload["allowPlaintext"] != true {
        return Err("Confirm the plain FTP connection before sending credentials".into());
    }
    Ok(config)
}

#[cfg(windows)]
fn curl() -> Result<Command, String> {
    use std::os::windows::process::CommandExt;
    let root = std::env::var_os("SystemRoot").ok_or("Windows system directory unavailable")?;
    let executable = PathBuf::from(root).join("System32").join("curl.exe");
    if !executable.is_file() {
        return Err("Windows curl is required for FTP and FTPS".into());
    }
    let mut command = Command::new(executable);
    command.creation_flags(0x08000000);
    Ok(command)
}

#[cfg(not(windows))]
fn curl() -> Result<Command, String> {
    Ok(Command::new("curl"))
}

fn run(payload: &Value, url: &Url, options: &[&str], output: Option<&Path>) -> Result<(), String> {
    let config = zeroize::Zeroizing::new(auth_config(payload)?);
    let mut command = curl()?;
    command.arg("--disable");
    if let Some(path) = payload["caPath"].as_str().filter(|p| !p.is_empty()) {
        if required(payload, "protocol")? == "ftp"
            || !Path::new(path).is_absolute()
            || !Path::new(path).is_file()
        {
            return Err("Choose a valid local CA certificate for FTPS".into());
        }
        command.arg("--cacert").arg(path);
        // Private CA certificates may lack reachable revocation endpoints.
        // Schannel still requires a trusted chain, matching hostname and valid dates.
        #[cfg(windows)]
        command.arg("--ssl-revoke-best-effort");
    }
    command
        .args([
            "--config",
            "-",
            "--silent",
            "--show-error",
            "--globoff",
            "--proto",
            "=ftp,ftps",
            "--noproxy",
            "*",
            "--ftp-skip-pasv-ip",
            "--connect-timeout",
            "10",
            "--max-time",
            "600",
        ])
        .args(options);
    if let Some(output) = output {
        command.arg("--output").arg(output);
    }
    let mut child = command
        .arg("--url")
        .arg(url.as_str())
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start FTP client: {e}"))?;
    if let Err(error) = child
        .stdin
        .take()
        .ok_or("FTP client input unavailable")?
        .write_all(config.as_bytes())
    {
        let _ = child.kill();
        let _ = child.wait();
        return Err(error.to_string());
    }
    let result = child.wait_with_output().map_err(|e| e.to_string())?;
    if !result.status.success() {
        let detail = String::from_utf8_lossy(&result.stderr);
        // curl never receives the credential via URL or its command line.
        return Err(format!(
            "FTP operation failed: {}",
            detail.trim().chars().take(1200).collect::<String>()
        ));
    }
    Ok(())
}

pub fn dispatch(action: &str, payload: &Value) -> Result<Value, String> {
    match action {
        "ftp_list" => {
            let url = endpoint(payload, false)?;
            let temp = tempfile::NamedTempFile::new().map_err(|e| e.to_string())?;
            run(
                payload,
                &url,
                &["--list-only", "--max-filesize", "2097152"],
                Some(temp.path()),
            )?;
            if temp.as_file().metadata().map_err(|e| e.to_string())?.len() > LIST_LIMIT {
                return Err("FTP directory listing is too large".into());
            }
            let listing =
                fs::read_to_string(temp.path()).map_err(|_| "FTP listing is not UTF-8")?;
            Ok(json!(listing
                .lines()
                .filter(|line| !line.is_empty() && *line != "." && *line != "..")
                .map(str::to_owned)
                .collect::<Vec<_>>()))
        }
        "ftp_download" => {
            let url = endpoint(payload, true)?;
            let path = PathBuf::from(required(payload, "localPath")?);
            if !path.is_absolute() || path.exists() {
                return Err("Choose a new absolute local file path".into());
            }
            let parent = path.parent().ok_or("Missing download folder")?;
            let temp = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
            run(payload, &url, &[], Some(temp.path()))?;
            temp.persist_noclobber(path).map_err(|e| e.to_string())?;
            Ok(Value::Null)
        }
        "ftp_upload" => {
            let url = endpoint(payload, true)?;
            if payload["confirmed"] != true {
                return Err("Confirm the destination before uploading".into());
            }
            let path = PathBuf::from(required(payload, "localPath")?);
            if !path.is_absolute() || !fs::symlink_metadata(&path).is_ok_and(|meta| meta.is_file())
            {
                return Err("Choose an existing local file".into());
            }
            // curl's upload arguments are literal; absolute paths cannot be option names.
            let path = path.to_str().ok_or("Unsupported local file path")?;
            run(payload, &url, &["--upload-file", path], None)?;
            Ok(Value::Null)
        }
        _ => Err("Unknown FTP operation".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_path_and_credential_boundaries() {
        let mut p = json!({"protocol":"explicit","host":"127.0.0.1","port":21,"username":"test","password":"a\"b\\c","remotePath":"/folder/a #.txt"});
        assert!(endpoint(&p, true)
            .unwrap()
            .as_str()
            .ends_with("/%2F/folder/a%20%23.txt"));
        assert_eq!(
            auth_config(&p).unwrap(),
            "user = \"test:a\\\"b\\\\c\"\nssl-reqd\n"
        );
        p["remotePath"] = json!("/folder/../test");
        assert!(endpoint(&p, true).is_err());
        p["protocol"] = json!("ftp");
        assert!(auth_config(&p).is_err());
        p["allowPlaintext"] = json!(true);
        assert!(auth_config(&p).is_ok());
        p["password"] = json!("bad\nconfig");
        assert!(auth_config(&p).is_err());
    }

    // Optional real FTP/FTPS integration using a disposable localhost fixture.
    #[test]
    fn localhost_file_round_trip() {
        let Ok(port) = std::env::var("VEXSSH_TEST_FTP_PORT") else {
            return;
        };
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("input.txt");
        let target = dir.path().join("output.txt");
        fs::write(&source, b"VEXSSH FTP round trip").unwrap();
        let mut payload = json!({
            "protocol":"ftp","host":"127.0.0.1","port":port.parse::<u16>().unwrap(),
            "username":"fixture","password":"fixture-only","allowPlaintext":true,
            "remotePath":"/","confirmed":true
        });
        for protocol in ["ftp", "explicit"] {
            if protocol == "explicit" {
                let Ok(tls_port) = std::env::var("VEXSSH_TEST_FTPS_PORT") else {
                    break;
                };
                payload["port"] = json!(tls_port.parse::<u16>().unwrap());
                payload["protocol"] = json!("explicit");
                assert!(dispatch("ftp_list", &payload).is_err());
                payload["caPath"] = json!(std::env::var("VEXSSH_TEST_FTPS_CA").unwrap());
            }
            payload["remotePath"] = json!(format!("/round-trip-{protocol}.txt"));
            payload["localPath"] = json!(source);
            dispatch("ftp_upload", &payload).unwrap();
            payload["localPath"] = json!(target);
            dispatch("ftp_download", &payload).unwrap();
            assert_eq!(fs::read(&target).unwrap(), b"VEXSSH FTP round trip");
            assert!(dispatch("ftp_download", &payload).is_err());
            fs::remove_file(&target).unwrap();
            payload["remotePath"] = json!("/");
            let listing = dispatch("ftp_list", &payload).unwrap();
            assert!(listing
                .as_array()
                .unwrap()
                .contains(&json!(format!("round-trip-{protocol}.txt"))));
        }
    }
}
