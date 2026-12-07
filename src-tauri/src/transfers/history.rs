use super::*;

pub(super) fn remove(state: &AppState, action: &str, payload: &Value) -> Result<Value, String> {
    // Serialize history deletion with enqueue's read/replace of a retry record.
    let _queue = queue().0.lock().map_err(|e| e.to_string())?;
    let mut db = state.db()?;
    let tx = db
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;
    let removed = if action == "transfer_clear_completed" {
        let ids = payload["ids"]
            .as_array()
            .ok_or("Select the completed transfers to clear")?;
        let mut count = 0;
        let mut delete = tx
            .prepare(&format!(
                "DELETE FROM {} WHERE id=?1 AND json_extract(record,'$.status')='completed'",
                history_table(state)
            ))
            .map_err(|e| e.to_string())?;
        for id in ids {
            count += delete
                .execute([id.as_str().ok_or("Invalid transfer ID")?])
                .map_err(|e| e.to_string())?;
        }
        count
    } else {
        let id = files::text(payload, "id")?;
        let count = tx.execute(
            &format!("DELETE FROM {} WHERE id=?1 AND json_extract(record,'$.status') IN ('completed','skipped','cancelled','failed')", history_table(state)),
            [id],
        ).map_err(|e| e.to_string())?;
        if count == 0 {
            return Err("Only a finished transfer can be removed from history".into());
        }
        count
    };
    tx.commit().map_err(|e| e.to_string())?;
    Ok(json!(removed))
}

pub(super) fn prepare_repeat(state: &AppState, transfer: &mut Transfer) -> Result<(), String> {
    if transfer.status != "completed" {
        return Err("Choose a completed transfer to send it again".into());
    }
    state.check_binding(
        transfer
            .binding
            .as_ref()
            .ok_or("This transfer has no verified host information. Start a new transfer.")?,
    )?;
    if transfer.direction == "relay" {
        state.check_binding(
            transfer
                .source_binding
                .as_ref()
                .ok_or("This transfer has no verified source host. Start a new transfer.")?,
        )?;
    }
    transfer.id = uuid::Uuid::new_v4().to_string();
    transfer.batch_id = None;
    transfer.conflict = None;
    transfer.partial = None;
    transfer.completed_files.clear();
    transfer.skipped_files = 0;
    transfer.skipped_paths.clear();
    transfer.renamed_paths.clear();
    Ok(())
}

pub(super) fn local_folder(transfer: &Transfer) -> Result<&Path, String> {
    let local = match transfer.direction.as_str() {
        "upload" => &transfer.source,
        "download" => transfer
            .renamed_paths
            .get(&transfer.destination)
            .unwrap_or(&transfer.destination),
        _ => return Err("Host-to-host transfers have no local folder".into()),
    };
    let path = Path::new(local);
    let folder = path.parent().filter(|p| p.is_absolute() && p.is_dir());
    folder.ok_or_else(|| "The local transfer folder is no longer available".into())
}

#[cfg(windows)]
pub(super) fn open_folder(folder: &Path) -> Result<(), String> {
    let windows = std::env::var_os("SystemRoot").ok_or("Windows folder is unavailable")?;
    std::process::Command::new(Path::new(&windows).join("explorer.exe"))
        .arg(folder)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Could not open File Explorer: {e}"))
}

#[cfg(not(windows))]
pub(super) fn open_folder(_: &Path) -> Result<(), String> {
    Err("Opening the local transfer folder requires Windows".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clearing_selected_history_survives_reopen_and_preserves_files_and_other_jobs() {
        let root = tempfile::tempdir().unwrap();
        let state = AppState::new(root.path().to_owned()).unwrap();
        state.db().unwrap().execute_batch(
            "CREATE TABLE vexssh_transfers(id TEXT PRIMARY KEY, record TEXT NOT NULL, updated_at INTEGER NOT NULL)",
        ).unwrap();
        let file = root.path().join("sent.txt");
        fs::write(&file, b"keep me").unwrap();
        for (id, status) in [
            ("sent", "completed"),
            ("other", "completed"),
            ("busy", "running"),
            ("skip", "skipped"),
        ] {
            let job: Transfer = serde_json::from_value(json!({
                "id":id,"sessionId":"tab","hostId":"host","direction":"upload","protocol":"sftp",
                "source":file,"destination":"/sent.txt","status":status,"startedAt":0,
                "totalBytes":7,"transferredBytes":7,"speedBytesPerSecond":0
            }))
            .unwrap();
            assert_eq!(local_folder(&job).unwrap(), root.path());
            persist(&state, &job).unwrap();
        }
        assert!(remove(&state, "transfer_remove", &json!({"id":"busy"})).is_err());
        assert!(remove(
            &state,
            "transfer_clear_completed",
            &json!({"ids":["other", 1]})
        )
        .is_err());
        assert_eq!(
            remove(
                &state,
                "transfer_clear_completed",
                &json!({"ids":["sent","sent","busy","skip"]})
            )
            .unwrap(),
            1
        );
        assert_eq!(
            remove(&state, "transfer_remove", &json!({"id":"skip"})).unwrap(),
            1
        );
        drop(state);
        let reopened = AppState::new(root.path().to_owned()).unwrap();
        assert!(get_transfer(&reopened, "sent").is_err());
        assert!(get_transfer(&reopened, "skip").is_err());
        assert_eq!(get_transfer(&reopened, "busy").unwrap().status, "running");
        let mut job = get_transfer(&reopened, "other").unwrap();
        assert!(
            prepare_repeat(&reopened, &mut job).is_err(),
            "Missing legacy binding must be refused"
        );
        job.direction = "download".into();
        job.destination = file.to_string_lossy().into_owned();
        assert_eq!(local_folder(&job).unwrap(), root.path());
        job.direction = "relay".into();
        assert!(local_folder(&job).is_err());
        assert_eq!(fs::read(file).unwrap(), b"keep me");
    }
}
