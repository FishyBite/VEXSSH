use std::path::{Path, PathBuf};

// Existing installations may still use the original application identifier and vault.
// Keep the database and the WebView profile together so startup can import their localStorage.
pub fn existing_profile(directory: PathBuf, executable: Option<&Path>) -> PathBuf {
    if !matches!(
        directory.file_name().and_then(|s| s.to_str()),
        Some("com.vexssh.desktop" | "com.nexssh.desktop")
    ) {
        return directory;
    }
    let legacy = directory.with_file_name("com.nexssh.desktop");
    let current = directory.with_file_name("com.vexssh.desktop");
    let original_launcher = executable
        .and_then(Path::file_name)
        .and_then(|s| s.to_str())
        .is_some_and(|s| s.eq_ignore_ascii_case("NEXSSH.exe"));
    let has_current = current.join("vexssh.sqlite3").is_file();
    if legacy.join("nexssh.sqlite3").is_file() && (original_launcher || !has_current) {
        legacy
    } else if has_current {
        current
    } else {
        directory
    }
}

pub fn legacy(directory: &Path) -> bool {
    directory.file_name().and_then(|s| s.to_str()) == Some("com.nexssh.desktop")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn both_launchers_keep_their_own_existing_profile() {
        let tmp = tempfile::tempdir().unwrap();
        let current = tmp.path().join("com.vexssh.desktop");
        let old = tmp.path().join("com.nexssh.desktop");
        std::fs::create_dir(&old).unwrap();
        std::fs::write(old.join("nexssh.sqlite3"), []).unwrap();
        assert_eq!(existing_profile(current.clone(), None), old);
        std::fs::create_dir(&current).unwrap();
        std::fs::write(current.join("vexssh.sqlite3"), []).unwrap();
        assert_eq!(existing_profile(current.clone(), None), current);
        assert_eq!(
            existing_profile(current.clone(), Some(Path::new("NEXSSH.exe"))),
            old
        );
        assert_eq!(
            existing_profile(old.clone(), Some(Path::new("NEXSSH.exe"))),
            old
        );
        assert_eq!(
            existing_profile(old.clone(), Some(Path::new("VEXSSH.exe"))),
            current
        );
        std::fs::remove_file(old.join("nexssh.sqlite3")).unwrap();
        assert_eq!(
            existing_profile(old, Some(Path::new("NEXSSH.exe"))),
            current
        );
    }
}
