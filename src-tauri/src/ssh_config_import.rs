use serde_json::{json, Value};
use std::{fs::File, io::Read, path::Path};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

const MAX_BYTES: u64 = 2 * 1024 * 1024;

fn read_config(path: &Path) -> Result<String, String> {
    let meta = std::fs::metadata(path)
        .map_err(|e| format!("Could not open the SSH configuration: {e}"))?;
    if !meta.is_file() || meta.len() > MAX_BYTES {
        return Err("Choose a regular SSH config file no larger than 2 MiB.".into());
    }
    let file =
        File::open(path).map_err(|e| format!("Could not open the SSH configuration: {e}"))?;
    let meta = file.metadata().map_err(|e| e.to_string())?;
    if !meta.is_file() || meta.len() > MAX_BYTES {
        return Err("Choose a regular SSH config file no larger than 2 MiB.".into());
    }
    let mut text = String::new();
    file.take(MAX_BYTES + 1)
        .read_to_string(&mut text)
        .map_err(|_| "Could not read the configuration as UTF-8 text.".to_string())?;
    if text.len() as u64 > MAX_BYTES
        || text.contains('\0')
        || text.lines().any(|line| {
            line.trim_start_matches(['\u{feff}', ' ', '\t'])
                .starts_with("-----BEGIN ")
        })
    {
        return Err("Choose an OpenSSH configuration file.".into());
    }
    Ok(text)
}

pub fn preview(app: &tauri::AppHandle, browse: bool) -> Result<Value, String> {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    let path = if browse {
        let Some(file) = app
            .dialog()
            .file()
            .set_title("Choose SSH configuration")
            .set_directory(home.join(".ssh"))
            .blocking_pick_file()
        else {
            return Ok(Value::Null);
        };
        file.into_path().map_err(|e| e.to_string())?
    } else {
        home.join(".ssh").join("config")
    };
    let user = std::env::var("USERNAME")
        .or_else(|_| std::env::var("USER"))
        .unwrap_or_default();
    Ok(json!({"text": read_config(&path)?, "path": path, "home": home, "user": user}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_config_and_rejects_key_material_before_preview() {
        let directory = tempfile::tempdir().unwrap();
        let config = directory.path().join("config");
        std::fs::write(&config, "Host lab\n  Port 2322\n").unwrap();
        assert!(read_config(&config).unwrap().contains("Port 2322"));
        std::fs::write(&config, "\u{feff}  -----BEGIN OPENSSH PRIVATE KEY-----\n").unwrap();
        assert!(read_config(&config).is_err());
        assert!(read_config(directory.path()).is_err());
    }
}
