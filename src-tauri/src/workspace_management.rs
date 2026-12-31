use super::{AppState, Value};
use std::collections::HashSet;

fn owned_library(key: &str, workspace: &str) -> bool {
    for prefix in [
        "db.profiles.v1.",
        "hosts.activity.v1.",
        "hosts.details.v1.",
        "layouts.v1.",
        "workspace.projects.v1.",
    ] {
        if key.strip_prefix(prefix) == Some(workspace) {
            return true;
        }
    }
    ["db.history.v1.", "db.queries.v1."].iter().any(|prefix| {
        key.strip_prefix(prefix)
            .and_then(|scope| serde_json::from_str::<(String, String)>(scope).ok())
            .is_some_and(|(id, _)| id == workspace)
    })
}

impl AppState {
    pub fn delete_workspace(&self, id: &str) -> Result<Value, String> {
        let _guard = self.inner.config_lock.lock().map_err(|e| e.to_string())?;
        let mut db = self.db()?;
        let tx = db
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(|e| e.to_string())?;
        let mut config = Self::load_config(&tx)?;
        let spaces = config["workspaces"]
            .as_array_mut()
            .ok_or("Missing workspaces")?;
        let index = spaces
            .iter()
            .position(|w| w["id"] == id)
            .ok_or("Workspace no longer exists")?;
        if index == 0 {
            return Err("The default workspace cannot be deleted.".into());
        }
        spaces.remove(index);
        let hosts: HashSet<String> = config["hosts"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|h| h["workspaceId"] == id)
            .filter_map(|h| h["id"].as_str().map(str::to_owned))
            .collect();
        // Other workspaces may depend on one of these hosts as a jump host.
        if config["hosts"].as_array().into_iter().flatten().any(|h| {
            h["workspaceId"] != id
                && ["jumpHostId", "proxyJump"]
                    .iter()
                    .any(|k| h[*k].as_str().is_some_and(|v| hosts.contains(v)))
        }) {
            return Err("A host in another workspace uses this workspace as a jump host. Update that connection first.".into());
        }
        if let Some(libs) = config["libraries"].as_object() {
            for (key, profiles) in libs {
                if key.starts_with("db.profiles.v1.")
                    && !owned_library(key, id)
                    && profiles.as_array().into_iter().flatten().any(|p| {
                        p["viaSsh"] == true
                            && p["sshHostId"].as_str().is_some_and(|v| hosts.contains(v))
                    })
                {
                    return Err("A database in another workspace uses one of these SSH hosts. Update that connection first.".into());
                }
            }
        }
        let mut cached = self.inner.credentials.lock().map_err(|e| e.to_string())?;
        for host in &hosts {
            tx.execute("DELETE FROM ssh_legacy_routes WHERE host_id=?1", [host])
                .map_err(|e| e.to_string())?;
            tx.execute("DELETE FROM known_hosts WHERE host_id=?1", [host])
                .map_err(|e| e.to_string())?;
            tx.execute("DELETE FROM secrets WHERE id=?1", [format!("host:{host}")])
                .map_err(|e| e.to_string())?;
        }
        for p in config["libraries"][format!("db.profiles.v1.{id}")]
            .as_array()
            .into_iter()
            .flatten()
        {
            if let Some(profile) = p["id"].as_str() {
                let secret = crate::database::stored_password_id(id, profile)?;
                tx.execute("DELETE FROM secrets WHERE id=?1", [secret])
                    .map_err(|e| e.to_string())?;
            }
        }
        for key in ["hosts", "groups", "rdpProfiles", "serialProfiles"] {
            if let Some(items) = config[key].as_array_mut() {
                items.retain(|v| v["workspaceId"] != id);
            }
        }
        if let Some(snippets) = config["snippets"].as_array_mut() {
            snippets.retain(|s| {
                !(s["scope"] == "workspace" && s["workspaceId"] == id
                    || s["scope"] == "host"
                        && s["hostId"].as_str().is_some_and(|h| hosts.contains(h)))
            });
        }
        if let Some(libs) = config["libraries"].as_object_mut() {
            libs.retain(|k, _| !owned_library(k, id));
            if let Some(pairs) = libs.get_mut("files.pairs.v1").and_then(Value::as_array_mut) {
                pairs.retain(|p| !p["hostId"].as_str().is_some_and(|h| hosts.contains(h)));
            }
        }
        tx.execute(
            "UPDATE configuration SET data=?1 WHERE id=1",
            [config.to_string()],
        )
        .map_err(|e| e.to_string())?;
        let mut sessions = self.inner.sessions.lock().map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
        cached.retain(|host, _| !hosts.contains(host));
        drop(cached);
        sessions.retain(|id, terminal| {
            if hosts.contains(&terminal.host_id)
                || terminal
                    .binding
                    .route
                    .iter()
                    .any(|hop| hop["id"].as_str().is_some_and(|id| hosts.contains(id)))
            {
                let _ = terminal.sender.send(super::TerminalCommand::Close);
                crate::tunnels::stop_for_session(self, id);
                false
            } else {
                true
            }
        });
        drop(sessions);
        crate::transfers::cancel_for_workspace(id, &hosts);
        Ok(config)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn deleting_a_workspace_preserves_default_and_other_workspace_data() {
        let dir = tempfile::tempdir().unwrap();
        let state = AppState::new(dir.path().into()).unwrap();
        let mut cfg = state.config().unwrap();
        cfg["workspaces"]
            .as_array_mut()
            .unwrap()
            .push(json!({"id":"two","name":"Two"}));
        cfg["groups"] = json!([{"id":"g","workspaceId":"two"}]);
        cfg["hosts"] = json!([{"id":"a","hostname":"test","workspaceId":"two"},{"id":"b","hostname":"test","workspaceId":"personal","jumpHostId":"a"}]);
        state.save_config(cfg.clone()).unwrap();
        let (sender, receiver) = std::sync::mpsc::channel();
        state.inner.sessions.lock().unwrap().insert(
            "active-test".into(),
            super::super::TerminalSession {
                host_id: "a".into(),
                sender,
                binding: super::super::SessionBinding {
                    host_id: "a".into(),
                    route: vec![],
                },
            },
        );
        assert!(state.delete_workspace("personal").is_err());
        assert!(state.delete_workspace("two").is_err());
        assert!(receiver.try_recv().is_err());
        cfg["hosts"][1]
            .as_object_mut()
            .unwrap()
            .remove("jumpHostId");
        state.save_config(cfg.clone()).unwrap();
        assert!(owned_library(r#"db.queries.v1.["two","xyz"]"#, "two"));
        assert!(!owned_library("layouts.v1.two-longer", "two"));
        assert!(owned_library("hosts.details.v1.two", "two"));
        assert!(!owned_library("hosts.details.v1.two-longer", "two"));
        let result = state.delete_workspace("two").unwrap();
        assert!(matches!(
            receiver.try_recv(),
            Ok(super::super::TerminalCommand::Close)
        ));
        assert!(!state
            .inner
            .sessions
            .lock()
            .unwrap()
            .contains_key("active-test"));
        assert_eq!(result["workspaces"].as_array().unwrap().len(), 1);
        assert_eq!(result["hosts"][0]["id"], "b");
        assert_eq!(result["groups"], json!([]));
        assert!(state
            .save_checked_config(cfg, Some(&json!(["personal", "two"])))
            .is_err());
        assert_eq!(state.config().unwrap(), result);
    }
}
