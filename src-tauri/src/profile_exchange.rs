use crate::{required, storage, AppState};
use serde_json::{json, Map, Value};
use std::collections::HashSet;

fn fields(kind: &str) -> Result<&'static [&'static str], String> {
    Ok(match kind {
        "ssh" => &[
            "name",
            "hostname",
            "username",
            "port",
            "authMethod",
            "jumpHostId",
            "color",
            "environmentLabel",
            "icon",
            "compression",
            "keepalive",
            "timeout",
        ],
        "rdp" => &[
            "name",
            "hostname",
            "port",
            "fullscreen",
            "redirectClipboard",
        ],
        "serial" => &[
            "name",
            "port",
            "baud",
            "dataBits",
            "stopBits",
            "parity",
            "flow",
            "enter",
            "localEcho",
        ],
        "db" => &[
            "name",
            "presetId",
            "host",
            "port",
            "username",
            "database",
            "authSource",
            "path",
            "tls",
            "viaSsh",
            "sshHostId",
            "production",
            "readOnly",
        ],
        _ => return Err("Unsupported profile type.".into()),
    })
}

pub(crate) fn sanitize(input: &Value) -> Result<Value, String> {
    let rows = input
        .as_array()
        .filter(|v| !v.is_empty() && v.len() <= 2048)
        .ok_or("Select between 1 and 2048 profiles.")?;
    let mut output = Vec::new();
    let mut seen = HashSet::new();
    for row in rows {
        let kind = required(row, "kind")?;
        let src = &row["profile"];
        let id = required(src, "id")?;
        if id.len() > 100
            || !id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
            || !seen.insert((kind, id))
        {
            return Err("Invalid or repeated profile ID.".into());
        }
        if required(src, "name")?.trim().is_empty() {
            return Err("A profile name is required.".into());
        }
        let mut clean = Map::new();
        clean.insert("id".into(), json!(id));
        for field in fields(kind)? {
            if let Some(value) = src.get(*field) {
                let valid = match *field {
                    "fullscreen" | "redirectClipboard" | "compression" | "tls" | "viaSsh"
                    | "production" | "readOnly" | "localEcho" => value.is_boolean(),
                    "port" if kind != "serial" => value.is_u64(),
                    "baud" | "dataBits" | "stopBits" | "timeout" | "keepalive" => value.is_u64(),
                    _ => value
                        .as_str()
                        .is_some_and(|s| s.len() <= 4096 && !s.chars().any(char::is_control)),
                };
                if !valid {
                    return Err(format!("Invalid profile field: {field}"));
                }
                clean.insert((*field).into(), value.clone());
            }
        }
        let mut record = Value::Object(clean);
        if kind == "ssh" || kind == "rdp" {
            required(&record, "hostname")?;
            if !record["port"]
                .as_u64()
                .is_some_and(|p| (1..=65535).contains(&p))
            {
                return Err("Invalid connection port.".into());
            }
        }
        if kind == "serial"
            && (!record["port"].is_string()
                || !matches!(record["baud"].as_u64(), Some(50..=4_000_000))
                || !matches!(record["dataBits"].as_u64(), Some(5..=8))
                || !matches!(record["stopBits"].as_u64(), Some(1..=2))
                || !matches!(record["parity"].as_str(), Some("none" | "even" | "odd"))
                || !matches!(
                    record["flow"].as_str(),
                    Some("none" | "hardware" | "software")
                )
                || !matches!(record["enter"].as_str(), Some("cr" | "lf" | "crlf"))
                || !record["localEcho"].is_boolean())
        {
            return Err("Invalid serial framing or port.".into());
        }
        if kind == "ssh" || kind == "rdp" || (kind == "db" && record["presetId"] != "sqlite") {
            let host = required(&record, if kind == "db" { "host" } else { "hostname" })?;
            if host.contains(['/', '\\', '@', '?', '#', ';'])
                || host.chars().any(char::is_whitespace)
            {
                return Err(
                    "Use a hostname or IP address without a connection string or credentials."
                        .into(),
                );
            }
        }
        if kind == "ssh" {
            required(&record, "username")?;
            if !matches!(
                record["authMethod"].as_str(),
                Some("key" | "password" | "agent")
            ) {
                return Err("Invalid SSH authentication method.".into());
            }
            record["favorite"] = false.into();
            record["tags"] = json!([]);
            record["notes"] = "".into();
        }
        if kind == "db" {
            required(&record, "presetId")?;
            if record["presetId"] == "sqlite" {
                required(&record, "path")?;
            } else if !matches!(record["port"].as_u64(), Some(1..=65535)) {
                return Err("Invalid database port.".into());
            }
            record["passwordMode"] = "prompt".into();
        }
        output.push(json!({"kind":kind,"profile":record}));
    }
    Ok(Value::Array(output))
}

pub(crate) fn portable_rows(raw: &Value) -> Result<Value, String> {
    let mut rows = sanitize(raw)?;
    let originals = raw.as_array().unwrap();
    let mut origin_counts = std::collections::HashMap::new();
    for row in originals {
        let p = &row["profile"];
        let origin = p["importedFromId"].as_str().unwrap_or(required(p, "id")?);
        *origin_counts
            .entry((required(row, "kind")?, origin))
            .or_insert(0usize) += 1;
    }
    let mut host_ids = std::collections::HashMap::new();
    for (clean, row) in rows.as_array_mut().unwrap().iter_mut().zip(originals) {
        let p = &row["profile"];
        let kind = required(row, "kind")?;
        let local_id = required(p, "id")?;
        let source_id = p["importedFromId"]
            .as_str()
            .filter(|id| origin_counts.get(&(kind, id)) == Some(&1))
            .unwrap_or(local_id);
        clean["profile"]["id"] = json!(source_id);
        if kind == "ssh" {
            host_ids.insert(local_id, source_id);
        }
    }
    for row in rows.as_array_mut().unwrap() {
        let r = &mut row["profile"];
        for field in ["jumpHostId", "sshHostId"] {
            if let Some(id) = r[field].as_str().filter(|v| !v.is_empty()) {
                if let Some(mapped) = host_ids.get(id) {
                    r[field] = json!(mapped);
                } else if field == "jumpHostId" || r["viaSsh"] == true {
                    return Err("Include the SSH hosts used by the selected profiles.".into());
                }
            }
        }
    }
    sanitize(&rows)
}

pub(crate) fn merge(state: &AppState, payload: &Value) -> Result<Value, String> {
    let workspace = required(payload, "workspace")?;
    let rows = sanitize(&payload["profiles"])?;
    let conflict = required(payload, "conflict")?;
    if !matches!(conflict, "keep" | "copy") {
        return Err("Choose a conflict policy.".into());
    }
    let _lock = state.inner.config_lock.lock().map_err(|e| e.to_string())?;
    let mut db = state.db()?;
    let tx = db
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;
    let mut config = AppState::load_config(&tx)?;
    if !config["workspaces"]
        .as_array()
        .is_some_and(|ws| ws.iter().any(|w| w["id"] == workspace))
    {
        return Err("Workspace no longer exists.".into());
    }
    let db_key = format!("db.profiles.v1.{workspace}");
    let mut added = 0;
    let mut skipped = 0;
    // SSH profiles are merged first so a copied database route can follow its copied host.
    let mut host_ids = std::collections::HashMap::new();
    let mut remaining = rows.as_array().unwrap().clone();
    let source_ids: HashSet<String> = remaining
        .iter()
        .filter(|r| r["kind"] == "ssh")
        .map(|r| r["profile"]["id"].as_str().unwrap().to_owned())
        .collect();
    let mut processed = HashSet::new();
    let dependency = |row: &Value| -> Option<String> {
        let record = &row["profile"];
        let key = if row["kind"] == "ssh" {
            "jumpHostId"
        } else if row["kind"] == "db" && record["viaSsh"] == true {
            "sshHostId"
        } else {
            return None;
        };
        record[key]
            .as_str()
            .filter(|v| !v.is_empty())
            .map(str::to_owned)
    };
    while !remaining.is_empty() {
        let index = remaining
            .iter()
            .position(|row| {
                dependency(row)
                    .is_none_or(|id| processed.contains(&id) || !source_ids.contains(&id))
            })
            .ok_or("The profile pack contains a circular SSH jump route.")?;
        let row = remaining.remove(index);
        let kind = required(&row, "kind")?;
        let mut record = row["profile"].clone();
        let original_id = required(&record, "id")?.to_owned();
        if kind == "ssh" {
            processed.insert(original_id.clone());
        }
        if let Some(id) = dependency(&row) {
            let field = if kind == "ssh" {
                "jumpHostId"
            } else {
                "sshHostId"
            };
            record[field] = Value::String(host_ids.get(&id).cloned()
                .ok_or("Include the route's SSH hosts. For a differing host with the same ID, choose Keep both before importing dependent connections.")?);
        } else if kind == "db" && record["viaSsh"] == true {
            return Err("Missing SSH host for this database.".into());
        }
        let target = match kind {
            "ssh" => &mut config["hosts"],
            "rdp" => &mut config["rdpProfiles"],
            "serial" => &mut config["serialProfiles"],
            _ => &mut config["libraries"][&db_key],
        };
        if target.is_null() {
            *target = json!([]);
        }
        let list = target.as_array_mut().ok_or("Invalid local profile list.")?;
        if kind != "db" {
            record["workspaceId"] = workspace.into();
        }
        let in_workspace = |local: &&Value| kind == "db" || local["workspaceId"] == workspace;
        let same_origin =
            |local: &&Value| local["id"] == original_id || local["importedFromId"] == original_id;
        let candidates: Vec<_> = list
            .iter()
            .filter(in_workspace)
            .filter(same_origin)
            .collect();
        let imported_name = format!("{} (imported)", required(&record, "name")?);
        let equivalent = |local: &&Value| {
            record
                .as_object()
                .unwrap()
                .iter()
                .all(|(k, v)| match k.as_str() {
                    "id" | "tags" | "favorite" | "notes" | "passwordMode" => true,
                    "jumpHostId" if v.as_str() == Some("") => {
                        local[k].as_str().unwrap_or("").is_empty()
                    }
                    "name" => {
                        local[k] == *v
                            || local["name"] == imported_name
                                && local["importedFromId"] == original_id
                    }
                    _ => local.get(k) == Some(v),
                })
        };
        if let Some(local) = candidates.iter().copied().find(equivalent) {
            if kind == "ssh" {
                host_ids.insert(original_id, required(local, "id")?.to_owned());
            }
            skipped += 1;
            continue;
        }
        if !candidates.is_empty() {
            if conflict == "keep" {
                skipped += 1;
                continue;
            }
            record["name"] = imported_name.into();
        }
        // A pack may choose its own source IDs. Local credentials and trust records
        // are keyed by ID and must never attach to a newly imported endpoint.
        record["id"] = uuid::Uuid::new_v4().to_string().into();
        record["importedFromId"] = original_id.clone().into();
        if kind == "ssh" {
            host_ids.insert(original_id, required(&record, "id")?.to_owned());
        }
        list.push(record);
        added += 1;
    }
    storage::validate_config(&mut config)?;
    storage::validate_library(&db_key, &config["libraries"][&db_key])?;
    tx.execute("INSERT INTO configuration(id,data) VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET data=excluded.data",[config.to_string()]).map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(json!({"added":added,"skipped":skipped}))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn host(id: &str, hostname: &str) -> Value {
        json!({"kind":"ssh","profile":{"id":id,"name":"Gateway","hostname":hostname,"username":"test","port":22,"authMethod":"password","favorite":true,"password":"test-secret","identityFile":"C:/secret.key","environment":{"TOKEN":"test"}}})
    }
    fn database(id: &str, gateway: &str) -> Value {
        json!({"kind":"db","profile":{"id":id,"name":"App","presetId":"postgresql","host":"db.internal","port":5432,"viaSsh":true,"sshHostId":gateway,"passwordMode":"saved"}})
    }
    fn apply(state: &AppState, ws: &str, policy: &str, rows: &Value) -> Result<Value, String> {
        merge(
            state,
            &json!({"workspace":ws,"profiles":rows,"conflict":policy}),
        )
    }
    #[test]
    fn secrets_and_invalid_fields_never_reach_profile_packs() {
        let rows = portable_rows(&json!([host("a", "test.local"), database("d", "a")])).unwrap();
        let clean = &rows[0]["profile"];
        for key in ["password", "identityFile", "environment", "credentials"] {
            assert!(clean.get(key).is_none());
        }
        assert_eq!(rows[1]["profile"]["passwordMode"], "prompt");
        assert!(sanitize(&json!([host("a", "mysql://user:pass@host")])).is_err());
        let mut bad = host("a", "test.local");
        bad["profile"]["username"] = true.into();
        assert!(sanitize(&json!([bad])).is_err());
        assert!(portable_rows(&json!([database("d", "missing")])).is_err());
    }
    #[test]
    fn cross_workspace_and_repeated_imports_preserve_routes_without_reusing_secrets() {
        let dir = tempfile::tempdir().unwrap();
        let state = AppState::new(dir.path().into()).unwrap();
        let mut config = state.config().unwrap();
        config["workspaces"]
            .as_array_mut()
            .unwrap()
            .push(json!({"id":"other","name":"Other"}));
        let mut original = host("source", "gateway.local")["profile"].clone();
        original["workspaceId"] = "personal".into();
        config["hosts"] = json!([original]);
        state.save_config(config).unwrap();
        let mut jump = host("through", "app.local");
        jump["profile"]["jumpHostId"] = "source".into();
        let rows = json!([
            database("db", "through"),
            jump,
            host("source", "gateway.local")
        ]);
        assert_eq!(apply(&state, "other", "keep", &rows).unwrap()["added"], 3);
        let config = state.config().unwrap();
        let hosts = config["hosts"].as_array().unwrap();
        let gw = hosts
            .iter()
            .find(|h| h["workspaceId"] == "other" && h["hostname"] == "gateway.local")
            .unwrap();
        let target = hosts.iter().find(|h| h["hostname"] == "app.local").unwrap();
        let db = &config["libraries"]["db.profiles.v1.other"][0];
        assert_ne!(gw["id"], "source");
        assert_ne!(db["id"], "db");
        assert_eq!(target["jumpHostId"], gw["id"]);
        assert_eq!(db["sshHostId"], target["id"]);
        let exported = portable_rows(&json!([{"kind":"ssh","profile":gw},{"kind":"db","profile":db},{"kind":"ssh","profile":target}])).unwrap();
        assert_eq!(exported[0]["profile"]["id"], "source");
        assert_eq!(exported[1]["profile"]["sshHostId"], "through");
        assert_eq!(exported[2]["profile"]["jumpHostId"], "source");
        assert_eq!(
            apply(&state, "other", "copy", &exported).unwrap()["skipped"],
            3
        );
        let mut updated = rows.clone();
        updated[2]["profile"]["hostname"] = "new.local".into();
        let before = state.config().unwrap();
        assert!(apply(&state, "other", "keep", &updated).is_err());
        assert_eq!(state.config().unwrap(), before);
        assert_eq!(
            apply(&state, "other", "copy", &updated).unwrap()["added"],
            3
        );
        assert_eq!(
            apply(&state, "other", "copy", &updated).unwrap()["skipped"],
            3
        );
    }
    #[test]
    fn invalid_dependency_rolls_back_prior_rows_and_wrong_password_cannot_read_pack() {
        let dir = tempfile::tempdir().unwrap();
        let state = AppState::new(dir.path().into()).unwrap();
        let before = state.config().unwrap();
        assert!(apply(
            &state,
            "personal",
            "copy",
            &json!([host("a", "first.local"), database("d", "other")])
        )
        .is_err());
        assert_eq!(state.config().unwrap(), before);
        let path = dir.path().join("test.vexprofiles");
        let invoke = |action, password| {
            crate::security::dispatch(
                &state,
                action,
                json!({"path":path,"password":password,"profiles":[host("a","test.local")]}),
            )
        };
        assert!(invoke("backup_profiles_export", "   ").is_err());
        assert!(!path.exists());
        invoke("backup_profiles_export", " test password ").unwrap();
        assert!(invoke("backup_profiles_read", "wrong").is_err());
        assert_eq!(
            invoke("backup_profiles_read", " test password ").unwrap()[0]["profile"]["id"],
            "a"
        );
        std::fs::write(&path, serde_json::to_vec(&json!({"format":"vexssh-profiles","version":1,"profiles":[host("a","test.local")]})).unwrap()).unwrap();
        assert!(invoke("backup_profiles_read", " test password ").is_err());
    }
}
