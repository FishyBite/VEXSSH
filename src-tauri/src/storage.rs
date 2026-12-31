use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc::Sender,
        Arc, Mutex,
    },
};

pub enum TerminalCommand {
    Record(uuid::Uuid, Option<PathBuf>, Sender<Result<(), String>>),
    Attach,
    Write(Vec<u8>),
    Resize(u32, u32),
    Close,
}
pub struct TerminalSession {
    pub host_id: String,
    pub sender: Sender<TerminalCommand>,
    pub binding: SessionBinding,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionBinding {
    pub host_id: String,
    pub route: Vec<Value>,
}
impl SessionBinding {
    pub fn route_token(&self) -> Result<String, String> {
        use sha2::{Digest, Sha256};
        let encoded = serde_json::to_vec(self).map_err(|e| e.to_string())?;
        Ok(format!("{:x}", Sha256::digest(encoded)))
    }
}
pub struct Tunnel {
    pub details: Value,
    pub stop: Arc<AtomicBool>,
    pub finished: Arc<AtomicBool>,
}
#[derive(Clone)]
pub struct AppState {
    pub inner: Arc<Inner>,
}
pub struct Inner {
    pub(crate) sftp_bandwidth: crate::transfers::bandwidth::SftpBandwidth,
    pub checksums: crate::file_checksum::Jobs,
    pub databases: crate::database::Sessions,
    pub log_reader: Mutex<Option<crate::log_tail::LogReader>>,
    pub directory: PathBuf,
    pub config_lock: Mutex<()>,
    pub sessions: Mutex<HashMap<String, TerminalSession>>,
    pub ssh_attempts: Mutex<HashMap<String, Arc<crate::ssh_attempt::Attempt>>>,
    pub credentials: Mutex<HashMap<String, Value>>,
    pub tunnels: Mutex<HashMap<String, Tunnel>>,
}

#[path = "workspace_management.rs"]
mod workspace_management;

impl AppState {
    pub fn new(directory: PathBuf) -> Result<Self, String> {
        std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
        let state = Self {
            inner: Arc::new(Inner {
                sftp_bandwidth: Default::default(),
                checksums: Default::default(),
                databases: crate::database::Sessions::default(),
                log_reader: Mutex::new(None),
                directory,
                config_lock: Mutex::new(()),
                sessions: Mutex::new(HashMap::new()),
                ssh_attempts: Mutex::new(HashMap::new()),
                credentials: Mutex::new(HashMap::new()),
                tunnels: Mutex::new(HashMap::new()),
            }),
        };
        state.db()?.execute_batch("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS configuration (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS known_hosts (host_id TEXT PRIMARY KEY, hostname TEXT NOT NULL, port INTEGER NOT NULL, fingerprint TEXT NOT NULL); CREATE TABLE IF NOT EXISTS keys (id TEXT PRIMARY KEY, metadata TEXT NOT NULL); CREATE TABLE IF NOT EXISTS secrets (id TEXT PRIMARY KEY, ciphertext BLOB NOT NULL);")
            .map_err(|e| e.to_string())?;
        crate::ssh::bind_legacy_credentials(&state)?;
        let saved = state.config()?;
        state.inner.sftp_bandwidth.configure(
            crate::transfers::bandwidth::settings(&saved["settings"]).unwrap_or_default(),
        );
        Ok(state)
    }
    pub fn data_dir(&self) -> PathBuf {
        self.inner.directory.clone()
    }
    pub fn db(&self) -> Result<Connection, String> {
        let file = if crate::profile_paths::legacy(&self.inner.directory) {
            "nexssh.sqlite3"
        } else {
            "vexssh.sqlite3"
        };
        let db = Connection::open(self.inner.directory.join(file)).map_err(|e| e.to_string())?;
        db.busy_timeout(std::time::Duration::from_secs(10))
            .map_err(|e| e.to_string())?;
        Ok(db)
    }
    pub fn config(&self) -> Result<Value, String> {
        Self::load_config(&self.db()?)
    }
    pub(crate) fn load_config(db: &Connection) -> Result<Value, String> {
        let value = db.query_row("SELECT data FROM configuration WHERE id=1", [], |row| {
            row.get::<_, String>(0)
        });
        match value {
            Ok(value) => serde_json::from_str(&value).map_err(|e| e.to_string()),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(default_config()),
            Err(error) => Err(error.to_string()),
        }
    }
    pub fn save_config(&self, value: Value) -> Result<(), String> {
        self.write_config(value, false, None)
    }
    pub fn restore_config(&self, value: Value) -> Result<(), String> {
        self.write_config(value, true, None)
    }
    pub fn save_checked_config(
        &self,
        value: Value,
        expected_spaces: Option<&Value>,
    ) -> Result<(), String> {
        self.write_config(value, false, expected_spaces)
    }
    fn write_config(
        &self,
        mut value: Value,
        restoring: bool,
        expected_spaces: Option<&Value>,
    ) -> Result<(), String> {
        if !value.is_object() || !value["hosts"].is_array() {
            return Err("Configuration must contain a hosts array".into());
        }
        validate_config(&mut value)?;
        merge_duplicate_groups(&mut value);
        let limits = crate::transfers::bandwidth::settings(&value["settings"])?;
        strip_secrets(&mut value);
        let _guard = self.inner.config_lock.lock().map_err(|e| e.to_string())?;
        let mut db = self.db()?;
        let tx = db
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(|e| e.to_string())?;
        if !restoring {
            // A settings or host form may hold a snapshot older than a library edit.
            let previous = Self::load_config(&tx)?;
            if let Some(expected) = expected_spaces {
                let ids: Vec<_> = previous["workspaces"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|w| &w["id"])
                    .collect();
                if *expected != json!(ids) {
                    return Err(
                        "Workspaces changed in another window. Reload before saving.".into(),
                    );
                }
            }
            value["libraries"] = previous.get("libraries").cloned().unwrap_or(json!({}));
        } else if let Some(libraries) = value.get("libraries") {
            let entries = libraries
                .as_object()
                .ok_or("Invalid configuration libraries")?;
            for (key, entry) in entries {
                validate_library(key, entry)?;
            }
        }
        prune_profile_details(&mut value);
        tx.execute("INSERT INTO configuration(id,data) VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET data=excluded.data", [value.to_string()]).map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
        self.inner.sftp_bandwidth.configure(limits);
        Ok(())
    }
    pub fn host(&self, id: &str) -> Result<Value, String> {
        self.config()?["hosts"]
            .as_array()
            .and_then(|hosts| hosts.iter().find(|host| host["id"].as_str() == Some(id)))
            .cloned()
            .ok_or_else(|| "Host profile no longer exists".into())
    }
    /// Compare and set one library inside the same transaction as its read. Older
    /// windows can reapply their edit on the returned value without losing entries.
    pub fn edit_library(&self, payload: Value) -> Result<Value, String> {
        let key = crate::required(&payload, "key")?;
        let mut next = payload
            .get("next")
            .cloned()
            .ok_or("Missing library value")?;
        validate_library(key, &next)?;
        strip_secrets(&mut next);
        let _guard = self.inner.config_lock.lock().map_err(|e| e.to_string())?;
        let mut db = self.db()?;
        let tx = db
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(|e| e.to_string())?;
        let mut config = Self::load_config(&tx)?;
        let current = &config["libraries"][key];
        if current != &payload["expected"] {
            return Ok(json!({"applied":false, "value":current}));
        }
        if next.is_null() {
            if let Some(map) = config["libraries"].as_object_mut() {
                map.remove(key);
            }
        } else {
            config["libraries"][key] = next;
        }
        if key.starts_with("db.profiles.v1.") || key.starts_with("hosts.details.v1.") {
            prune_profile_details(&mut config);
            // A second window can delete a connection while its note editor
            // is open. A retried library edit must not recreate orphan notes.
            if key.starts_with("hosts.details.v1.") && config["libraries"][key] != payload["next"] {
                return Err("The connection was removed. Reload before saving notes.".into());
            }
        }
        tx.execute("INSERT INTO configuration(id,data) VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET data=excluded.data", [config.to_string()]).map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(json!({"applied":true}))
    }
    pub fn session_host(&self, id: &str) -> Result<String, String> {
        Ok(self.session_binding(id)?.host_id)
    }
    pub fn session_binding(&self, id: &str) -> Result<SessionBinding, String> {
        let binding = self
            .inner
            .sessions
            .lock()
            .map_err(|e| e.to_string())?
            .get(id)
            .map(|session| session.binding.clone())
            .ok_or_else(|| "SSH session is disconnected".to_string())?;
        let _guard = self.inner.config_lock.lock().map_err(|e| e.to_string())?;
        self.check_binding(&binding)?;
        Ok(binding)
    }
    pub fn capture_binding(&self, host_id: &str) -> Result<SessionBinding, String> {
        let config = self.config()?;
        let hosts = config["hosts"]
            .as_array()
            .ok_or("Host configuration is unavailable")?;
        let mut route = Vec::new();
        let mut current = host_id.to_string();
        let mut visited = std::collections::HashSet::new();
        loop {
            if route.len() >= 8 || !visited.insert(current.clone()) {
                return Err(
                    "Invalid or circular jump-host route. Reconnect after correcting the profile."
                        .into(),
                );
            }
            let host = hosts
                .iter()
                .find(|host| host["id"].as_str() == Some(&current))
                .ok_or("The session host profile changed. Reconnect before using remote files.")?;
            let hostname = host["hostname"].as_str().ok_or("Host address is missing")?;
            let port = host["port"].as_u64().unwrap_or(22);
            if port == 0 || port > 65535 {
                return Err("Invalid host port".into());
            }
            let fingerprint = crate::security::known_fingerprint(self, &current, hostname, port as u16)?.ok_or("The session host identity changed or was forgotten. Reconnect and verify the server.")?;
            let jump = host["jumpHostId"]
                .as_str()
                .filter(|value| !value.is_empty())
                .or_else(|| host["proxyJump"].as_str().filter(|value| !value.is_empty()));
            route.push(json!({"id":current,"hostname":hostname,"port":port,"username":host["username"],"jumpHostId":jump,"authMethod":host["authMethod"],"keySource":host["keySource"],"keyId":host["keyId"],"identityFile":host["identityFile"],"hostKeyAlgorithm":host["hostKeyAlgorithm"],"fingerprint":fingerprint}));
            match jump {
                Some(id) => current = id.to_string(),
                None => break,
            }
        }
        Ok(SessionBinding {
            host_id: host_id.to_string(),
            route,
        })
    }
    pub(crate) fn check_binding(&self, binding: &SessionBinding) -> Result<(), String> {
        if self.capture_binding(&binding.host_id)? != *binding {
            return Err("This session's host profile, jump route, or fingerprint has changed. Reconnect before using remote files or starting a new transfer.".into());
        }
        Ok(())
    }
    pub fn open_bound_session(&self, binding: &SessionBinding) -> Result<ssh2::Session, String> {
        // Hold this lock through authentication to keep the verified route stable.
        let _guard = self.inner.config_lock.lock().map_err(|e| e.to_string())?;
        self.check_binding(binding)?;
        self.open_session(&binding.host_id)
    }
    pub fn open_session_for(&self, session_id: &str) -> Result<ssh2::Session, String> {
        let binding = self.session_binding(session_id)?;
        self.open_bound_session(&binding)
    }
    pub fn open_session(&self, id: &str) -> Result<ssh2::Session, String> {
        crate::ssh::open_session(self, id).map_err(|e| e.message())
    }
    pub fn open_cancellable_for(
        &self,
        session_id: &str,
        attempt: &crate::ssh_attempt::Attempt,
    ) -> Result<ssh2::Session, String> {
        let binding = self.session_binding(session_id)?;
        let _guard = self.inner.config_lock.lock().map_err(|e| e.to_string())?;
        self.check_binding(&binding)?;
        crate::ssh::open_cancellable_session(self, &binding.host_id, attempt)
            .map_err(|e| e.message())
    }
    pub fn sessions_list(&self) -> Result<Value, String> {
        Ok(Value::Array(
            self.inner
                .sessions
                .lock()
                .map_err(|e| e.to_string())?
                .iter()
                .map(|(id, s)| json!({"sessionId":id,"hostId":s.host_id}))
                .collect(),
        ))
    }
    pub fn shutdown(&self) {
        self.inner.checksums.shutdown();
        if let Ok(mut attempts) = self.inner.ssh_attempts.lock() {
            for (_, attempt) in attempts.drain() {
                attempt.cancel();
            }
        }
        self.inner.databases.shutdown();
        crate::transfers::shutdown();
        if let Ok(sessions) = self.inner.sessions.lock() {
            for s in sessions.values() {
                let _ = s.sender.send(TerminalCommand::Close);
            }
        }
        if let Ok(tunnels) = self.inner.tunnels.lock() {
            for t in tunnels.values() {
                t.stop.store(true, Ordering::Relaxed);
            }
        }
    }
}

// Notes for non-SSH connections are local to a workspace. Do not leave them
// behind after the owning profile has been removed.
fn prune_profile_details(config: &mut Value) {
    if !config["libraries"]
        .as_object()
        .is_some_and(|map| map.keys().any(|key| key.starts_with("hosts.details.v1.")))
    {
        return;
    }
    let mut ids = std::collections::HashSet::new();
    for (key, kind) in [("rdpProfiles", "rdp"), ("serialProfiles", "serial")] {
        for p in config[key].as_array().into_iter().flatten() {
            if let (Some(workspace), Some(id)) = (p["workspaceId"].as_str(), p["id"].as_str()) {
                ids.insert((workspace.to_owned(), format!("{kind}:{id}")));
            }
        }
    }
    let Some(libraries) = config["libraries"].as_object_mut() else {
        return;
    };
    for (key, entries) in libraries.iter() {
        if let Some(workspace) = key.strip_prefix("db.profiles.v1.") {
            for p in entries.as_array().into_iter().flatten() {
                if let Some(id) = p["id"].as_str() {
                    ids.insert((workspace.to_owned(), format!("db:{id}")));
                }
            }
        }
    }
    for (key, entries) in libraries {
        if let Some(workspace) = key.strip_prefix("hosts.details.v1.") {
            if let Some(list) = entries.as_array_mut() {
                list.retain(|p| {
                    p["id"]
                        .as_str()
                        .is_some_and(|id| ids.contains(&(workspace.to_owned(), id.to_owned())))
                });
            }
        }
    }
}

pub(crate) fn validate_library(key: &str, value: &Value) -> Result<(), String> {
    if key.len() > 2048 || key.chars().any(char::is_control) {
        return Err("Invalid library key".into());
    }
    let layout = key == "terminal.layout.v1";
    if !layout
        && key != "files.pairs.v1"
        && ![
            "layouts.v1.",
            "db.queries.v1.",
            "db.history.v1.",
            "db.profiles.v1.",
            "hosts.activity.v1.",
            "hosts.details.v1.",
            "workspace.projects.v1.",
        ]
        .iter()
        .any(|prefix| key.starts_with(prefix))
    {
        return Err("Unknown configuration library".into());
    }
    if !value.is_null()
        && !(if layout {
            value.is_object()
        } else {
            value.is_array()
        })
    {
        return Err("Invalid configuration library contents".into());
    }
    if let Some(entries) = value.as_array() {
        let mut ids = std::collections::HashSet::new();
        for entry in entries {
            let id = crate::required(entry, "id")?;
            if !ids.insert(id) {
                return Err("Duplicate configuration library entry".into());
            }
            let activity = key.starts_with("hosts.activity.v1.");
            if activity || key.starts_with("hosts.details.v1.") {
                if !["rdp:", "serial:", "db:"]
                    .iter()
                    .any(|prefix| id.starts_with(prefix) && id.len() > prefix.len())
                {
                    return Err("Invalid profile reference".into());
                }
                if activity {
                    if entry.as_object().is_none_or(|record| record.len() != 2)
                        || chrono::DateTime::parse_from_rfc3339(crate::required(entry, "at")?)
                            .is_err()
                    {
                        return Err("Invalid profile activity record".into());
                    }
                } else if entry.as_object().is_none_or(|record| record.len() != 3)
                    || !entry["favorite"].is_boolean()
                    || entry["notes"]
                        .as_str()
                        .is_none_or(|s| s.chars().count() > 16384)
                {
                    return Err("Invalid profile details".into());
                }
                continue;
            }
            if key.starts_with("workspace.projects.v1.") {
                let items = entry["items"]
                    .as_array()
                    .filter(|items| !items.is_empty() && items.len() <= 24)
                    .ok_or("A launch set must have between one and 24 connections")?;
                let mut seen = std::collections::HashSet::new();
                if entry.as_object().is_none_or(|fields| fields.len() != 3)
                    || entries.len() > 500
                    || crate::required(entry, "name")?.chars().count() > 60
                {
                    return Err("Invalid workspace project".into());
                }
                for item in items {
                    let kind = crate::required(item, "kind")?;
                    let profile = crate::required(item, "profile")?;
                    if !matches!(kind, "ssh" | "sftp" | "rdp" | "db" | "serial" | "local")
                        || profile.len() > 160
                        || profile.chars().any(char::is_control)
                        || (kind == "local" && !matches!(profile, "powershell" | "cmd" | "wsl"))
                        || item.as_object().is_none_or(|fields| fields.len() != 2)
                        || !seen.insert((kind, profile))
                    {
                        return Err("Invalid project connection".into());
                    }
                }
            }
            if key.starts_with("db.history.v1.") {
                crate::required(entry, "at")?;
                if !entry["snippet"].is_string()
                    || !entry["ms"].is_u64()
                    || !matches!(entry["status"].as_str(), Some("success" | "error"))
                    || entry.get("error").is_some_and(|v| !v.is_string())
                {
                    return Err("Invalid query history entry".into());
                }
            } else {
                crate::required(entry, "name")?;
            }
            if key.starts_with("db.queries.v1.") && !entry["text"].is_string() {
                return Err("Invalid saved query text".into());
            }
            if key == "files.pairs.v1" {
                for field in ["hostId", "binding", "local", "remote"] {
                    crate::required(entry, field)?;
                }
            }
            if key.starts_with("layouts.v1.") {
                let panes = entry["panes"]
                    .as_array()
                    .filter(|p| p.len() == 2)
                    .ok_or("Invalid saved split panes")?;
                if !matches!(entry["split"].as_str(), Some("vertical" | "horizontal"))
                    || !entry["ratio"].is_number()
                {
                    return Err("Invalid saved split layout".into());
                }
                for pane in panes {
                    for field in ["hostId", "tabId", "binding", "routeToken"] {
                        crate::required(pane, field)?;
                    }
                    if !matches!(
                        pane["view"].as_str(),
                        Some("Terminal" | "Database" | "Files")
                    ) || pane.get("folders").is_some_and(|v| !v.is_object())
                    {
                        return Err("Invalid saved pane view".into());
                    }
                }
            }
        }
    }
    Ok(())
}

pub(crate) fn validate_config(value: &mut Value) -> Result<(), String> {
    if let Some(hosts) = value["hosts"].as_array() {
        for host in hosts {
            crate::terminal_tools::validate_profile(host)?;
        }
    }
    if let Some(profiles) = value.get("rdpProfiles") {
        let mut ids = std::collections::HashSet::new();
        for profile in profiles
            .as_array()
            .ok_or("Remote Desktop profiles must be a list")?
        {
            let id = crate::required(profile, "id")?;
            if !ids.insert(id) {
                return Err("Duplicate Remote Desktop profile ID".into());
            }
            crate::required(profile, "workspaceId")?;
            crate::required(profile, "name")?;
            crate::rdp::endpoint(profile)?;
        }
    }
    let defaults = default_config();
    for name in ["workspaces", "groups", "snippets", "terminalProfiles"] {
        if value.get(name).is_none() {
            value[name] = defaults[name].clone();
        }
        if !value[name].is_array() {
            return Err(format!("Configuration {name} must be an array"));
        }
    }
    for name in [
        "hosts",
        "workspaces",
        "groups",
        "snippets",
        "terminalProfiles",
    ] {
        let mut ids = std::collections::HashSet::new();
        for item in value[name].as_array().ok_or("Invalid configuration list")? {
            let id = item["id"]
                .as_str()
                .filter(|s| !s.is_empty())
                .ok_or_else(|| format!("Every {name} entry needs an id"))?;
            if !ids.insert(id) {
                return Err(format!("Duplicate id in {name}"));
            }
            for field in [
                "name",
                "hostname",
                "username",
                "command",
                "category",
                "workspaceId",
                "groupId",
                "keyId",
                "notes",
                "color",
                "lastConnected",
            ] {
                if item
                    .get(field)
                    .is_some_and(|v| !v.is_string() && !v.is_null())
                {
                    return Err(format!("{name}.{field} must be text"));
                }
            }
            if item.get("tags").is_some_and(|v| {
                !v.as_array()
                    .is_some_and(|tags| tags.iter().all(Value::is_string))
            }) {
                return Err("Host tags must be text values".into());
            }
            if item.get("environment").is_some_and(|v| {
                !v.as_object()
                    .is_some_and(|env| env.values().all(Value::is_string))
            }) {
                return Err("Environment must map names to text values".into());
            }
        }
    }
    if value.get("settings").is_none() {
        value["settings"] = defaults["settings"].clone();
    }
    let settings = value["settings"]
        .as_object_mut()
        .ok_or("Settings must be an object")?;
    for (key, default) in defaults["settings"].as_object().ok_or("Invalid defaults")? {
        match settings.get(key) {
            None => {
                settings.insert(key.clone(), default.clone());
            }
            Some(value)
                if (default.is_string() && !value.is_string())
                    || (default.is_boolean() && !value.is_boolean())
                    || (default.is_number() && !value.is_number()) =>
            {
                return Err(format!("Invalid setting {key}"));
            }
            _ => {}
        }
    }
    Ok(())
}

fn merge_duplicate_groups(config: &mut Value) {
    let mut by_name = std::collections::HashMap::new();
    let mut aliases = std::collections::HashMap::new();
    if let Some(groups) = config["groups"].as_array_mut() {
        groups.retain(|group| {
            let (Some(id), Some(name)) = (group["id"].as_str(), group["name"].as_str()) else {
                return true;
            };
            let name = name.trim().to_lowercase();
            if name.is_empty() {
                return true;
            }
            let key = (
                group["workspaceId"].as_str().unwrap_or_default().to_owned(),
                name,
            );
            match by_name.entry(key) {
                std::collections::hash_map::Entry::Vacant(entry) => {
                    entry.insert(id.to_owned());
                    true
                }
                std::collections::hash_map::Entry::Occupied(entry) => {
                    aliases.insert(id.to_owned(), entry.get().clone());
                    false
                }
            }
        });
    }
    if aliases.is_empty() {
        return;
    }
    if let Some(hosts) = config["hosts"].as_array_mut() {
        for host in hosts {
            if let Some(target) = host["groupId"].as_str().and_then(|id| aliases.get(id)) {
                host["groupId"] = json!(target);
            }
        }
    }
}

pub fn strip_secrets(value: &mut Value) {
    match value {
        Value::Object(object) => {
            object.retain(|key, _| {
                !matches!(
                    key.to_ascii_lowercase().as_str(),
                    "password"
                        | "passphrase"
                        | "privatekey"
                        | "private_key"
                        | "secret"
                        | "credentials"
                )
            });
            for value in object.values_mut() {
                strip_secrets(value);
            }
        }
        Value::Array(array) => {
            for value in array {
                strip_secrets(value);
            }
        }
        _ => {}
    }
}
fn default_config() -> Value {
    json!({"hosts":[],"workspaces":[{"id":"personal","name":"Personal"}],"groups":[],"snippets":[],"terminalProfiles":[],"settings":{"theme":"dark","fontFamily":"Cascadia Code, Consolas, monospace","fontSize":14,"cursorStyle":"block","copyOnSelect":true,"timeout":15,"keepalive":30,"defaultPort":22,"downloadDirectory":"","transferConcurrency":2,"sidebarCollapsed":false,"reconnectAttempts":0,"reconnectDelay":5}})
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn activity_and_notes_are_validated_without_a_name_and_pruned_on_deletion() {
        let dir = tempfile::tempdir().unwrap();
        let state = AppState::new(dir.path().into()).unwrap();
        let mut original = state.config().unwrap();
        original["serialProfiles"] = json!([{"id":"a","workspaceId":"personal"}]);
        state.save_config(original.clone()).unwrap();
        let activity = "hosts.activity.v1.personal";
        let key = "hosts.details.v1.personal";
        let recent = json!([{"id":"serial:a","at":"2026-01-02T00:00:00Z"}]);
        let entries = json!([{"id":"serial:a","notes":"Runbook","favorite":true}]);
        for (key, next) in [(activity, &recent), (key, &entries)] {
            state
                .edit_library(json!({"key":key,"expected":null,"next":next}))
                .unwrap();
        }
        state.save_config(original.clone()).unwrap();
        assert_eq!(state.config().unwrap()["libraries"][key], entries);
        assert!(validate_library(key, &recent).is_err());
        assert!(validate_library(activity, &entries).is_err());
        assert!(
            validate_library(key, &json!([{"id":"ssh:a","notes":"a","favorite":true}])).is_err()
        );
        original["serialProfiles"] = json!([]);
        state.save_config(original).unwrap();
        assert_eq!(state.config().unwrap()["libraries"][key], json!([]));
        assert!(state
            .edit_library(json!({"key":key,"expected":[],"next":entries}))
            .is_err());
        let db_key = "db.profiles.v1.personal";
        let db = json!([{"id":"a","name":"Test database"}]);
        state
            .edit_library(json!({"key":db_key,"expected":null,"next":db}))
            .unwrap();
        let db_notes = json!([{"id":"db:a","notes":"Test","favorite":false}]);
        state
            .edit_library(json!({"key":key,"expected":[],"next":db_notes}))
            .unwrap();
        assert_eq!(state.config().unwrap()["libraries"][key], db_notes);
        state
            .edit_library(json!({"key":db_key,"expected":db,"next":[]}))
            .unwrap();
        assert_eq!(state.config().unwrap()["libraries"][key], json!([]));
    }
    #[test]
    fn library_edits_survive_stale_forms_and_restore_replaces_them() {
        let directory = tempfile::tempdir().unwrap();
        let state = AppState::new(directory.path().to_owned()).unwrap();
        let original = state.config().unwrap();
        let key = "db.queries.v1.[\"personal\",\"one\"]";
        let entries = json!([{"id":"a","name":"First","text":"SELECT 1"}]);
        let edit = json!({"key":key,"next":entries,"expected":null});
        assert_eq!(state.edit_library(edit.clone()).unwrap()["applied"], true);
        assert_eq!(state.edit_library(edit).unwrap()["value"], entries);
        state.save_config(original.clone()).unwrap();
        let backup = state.config().unwrap();
        assert_eq!(backup["libraries"][key], entries);
        let path = directory.path().join("configuration.enc");
        let parameters = json!({"path":path,"password":"backup-fixture-only"});
        crate::security::dispatch(&state, "backup_export", parameters.clone()).unwrap();
        let envelope = std::fs::read_to_string(&path).unwrap();
        assert!(!envelope.contains("SELECT 1"));
        state.restore_config(original).unwrap();
        assert!(state.config().unwrap()["libraries"][key].is_null());
        crate::security::dispatch(&state, "backup_import", parameters).unwrap();
        assert_eq!(state.config().unwrap()["libraries"][key], entries);
    }
    #[test]
    fn opens_existing_profile_and_preserves_its_pinned_fingerprint_and_ciphertext() {
        let profile = tempfile::tempdir().unwrap();
        let legacy = Connection::open(profile.path().join("vexssh.sqlite3")).unwrap();
        legacy.execute_batch(r#"
            CREATE TABLE configuration (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);
            CREATE TABLE known_hosts (host_id TEXT PRIMARY KEY, hostname TEXT NOT NULL, port INTEGER NOT NULL, fingerprint TEXT NOT NULL);
            CREATE TABLE secrets (id TEXT PRIMARY KEY, ciphertext BLOB NOT NULL);
            INSERT INTO configuration VALUES (1, '{"hosts":[{"id":"router","hostname":"router.invalid","name":"Lab router"}]}');
            INSERT INTO known_hosts VALUES ('router', 'router.invalid', 22, 'fixture-fingerprint');
            INSERT INTO secrets VALUES ('host:router', X'01020304');
        "#).unwrap();
        drop(legacy);

        let state = AppState::new(profile.path().to_path_buf()).unwrap();
        assert_eq!(state.host("router").unwrap()["name"], "Lab router");
        assert_eq!(
            crate::security::known_fingerprint(&state, "router", "router.invalid", 22)
                .unwrap()
                .as_deref(),
            Some("fixture-fingerprint")
        );
        let bytes: Vec<u8> = state
            .db()
            .unwrap()
            .query_row(
                "SELECT ciphertext FROM secrets WHERE id='host:router'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(bytes, [1, 2, 3, 4]);
    }

    #[test]
    fn credentials_are_removed_recursively() {
        let mut config = json!({"hosts":[{"id":"1","password":"do-not-persist","nested":{"privateKey":"secret","keyId":"safe"}}],"passphrase":"secret"});
        strip_secrets(&mut config);
        assert_eq!(
            config,
            json!({"hosts":[{"id":"1","nested":{"keyId":"safe"}}]})
        );
    }
    #[test]
    fn configuration_survives_reopening_database() {
        let directory = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let state = AppState::new(directory.clone()).unwrap();
        state
            .save_config(json!({"hosts":[{"id":"h1","hostname":"localhost","password":"secret"}]}))
            .unwrap();
        let reloaded = AppState::new(directory.clone()).unwrap().config().unwrap();
        assert_eq!(reloaded["hosts"][0]["hostname"], "localhost");
        assert!(reloaded["hosts"][0].get("password").is_none());
        drop(state);
        std::fs::remove_dir_all(directory).unwrap();
    }
    #[test]
    fn malformed_import_does_not_replace_saved_configuration() {
        let directory = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let state = AppState::new(directory.clone()).unwrap();
        state
            .save_config(json!({"hosts": [{"id":"server", "hostname":"localhost"}]}))
            .unwrap();
        assert!(state
            .save_config(json!({"hosts": [], "settings": "invalid"}))
            .is_err());
        assert_eq!(state.config().unwrap()["hosts"][0]["id"], "server");
        assert!(state
            .save_config(json!({"hosts": [{"id":"duplicate"},{"id":"duplicate"}]}))
            .is_err());
        assert!(state
            .save_config(json!({"hosts": [{"id":"server", "tags":"invalid"}]}))
            .is_err());
        drop(state);
        std::fs::remove_dir_all(directory).unwrap();
    }
    #[test]
    fn persisted_session_binding_rejects_profile_and_jump_redirection_before_connecting() {
        let directory = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let state = AppState::new(directory.clone()).unwrap();
        let mut config = json!({"hosts":[{"id":"target","hostname":"127.0.0.1","port":22001,"username":"core","jumpHostId":"jump"},{"id":"jump","hostname":"127.0.0.1","port":22002,"username":"bastion"}]});
        state.save_config(config.clone()).unwrap();
        crate::security::trust_host(
            &state,
            "target",
            "127.0.0.1",
            22001,
            "SHA256:target-original",
        )
        .unwrap();
        crate::security::trust_host(&state, "jump", "127.0.0.1", 22002, "SHA256:jump-original")
            .unwrap();
        let original = state.capture_binding("target").unwrap();
        let serialized = serde_json::to_string(&original).unwrap();
        let restored: SessionBinding = serde_json::from_str(&serialized).unwrap();
        let token = original.route_token().unwrap();
        assert_eq!(token.len(), 64);
        assert_eq!(token, restored.route_token().unwrap());
        crate::security::trust_host(&state, "jump", "127.0.0.1", 22002, "SHA256:jump-rotated")
            .unwrap();
        assert_ne!(
            token,
            state
                .capture_binding("target")
                .unwrap()
                .route_token()
                .unwrap()
        );
        crate::security::trust_host(&state, "jump", "127.0.0.1", 22002, "SHA256:jump-original")
            .unwrap();
        config["hosts"][0]["name"] = json!("Renamed display label");
        state.save_config(config.clone()).unwrap();
        assert_eq!(original, state.capture_binding("target").unwrap());
        let listener = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        listener.set_nonblocking(true).unwrap();
        let redirected_port = listener.local_addr().unwrap().port();
        config["hosts"][0]["port"] = json!(redirected_port);
        state.save_config(config.clone()).unwrap();
        crate::security::trust_host(
            &state,
            "target",
            "127.0.0.1",
            redirected_port,
            "SHA256:target-new",
        )
        .unwrap();
        assert!(state
            .open_bound_session(&restored)
            .err()
            .unwrap()
            .contains("Reconnect"));
        assert_eq!(
            listener.accept().unwrap_err().kind(),
            std::io::ErrorKind::WouldBlock
        );
        config["hosts"][0]["port"] = json!(22001);
        config["hosts"][1]["username"] = json!("different-bastion-user");
        state.save_config(config).unwrap();
        crate::security::trust_host(
            &state,
            "target",
            "127.0.0.1",
            22001,
            "SHA256:target-original",
        )
        .unwrap();
        assert!(state
            .open_bound_session(&restored)
            .err()
            .unwrap()
            .contains("Reconnect"));
        drop(state);
        let reopened = AppState::new(directory.clone()).unwrap();
        assert!(reopened.open_bound_session(&restored).is_err());
        drop(reopened);
        std::fs::remove_dir_all(directory).unwrap();
    }
    #[test]
    fn profile_writes_wait_until_bound_connection_setup_finishes() {
        let directory = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let state = AppState::new(directory.clone()).unwrap();
        let listener = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        listener.set_nonblocking(true).unwrap();
        let port = listener.local_addr().unwrap().port();
        let mut config = json!({"hosts":[{"id":"target","hostname":"127.0.0.1","port":port,"username":"core","timeout":2}]});
        state.save_config(config.clone()).unwrap();
        crate::security::trust_host(&state, "target", "127.0.0.1", port, "SHA256:original")
            .unwrap();
        let binding = state.capture_binding("target").unwrap();
        let connection_state = state.clone();
        let connection =
            std::thread::spawn(move || connection_state.open_bound_session(&binding).is_err());
        let started = std::time::Instant::now();
        let accepted = loop {
            match listener.accept() {
                Ok((stream, _)) => break stream,
                Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                    assert!(started.elapsed() < std::time::Duration::from_secs(3));
                    std::thread::sleep(std::time::Duration::from_millis(5));
                }
                Err(error) => panic!("{error}"),
            }
        };
        config["hosts"][0]["username"] = json!("changed-user");
        let saved = Arc::new(AtomicBool::new(false));
        let saved_worker = saved.clone();
        let writer_state = state.clone();
        let writer = std::thread::spawn(move || {
            writer_state.save_config(config).unwrap();
            saved_worker.store(true, Ordering::SeqCst);
        });
        std::thread::sleep(std::time::Duration::from_millis(40));
        assert!(!saved.load(Ordering::SeqCst));
        drop(accepted);
        assert!(connection.join().unwrap());
        writer.join().unwrap();
        assert!(saved.load(Ordering::SeqCst));
        drop(state);
        std::fs::remove_dir_all(directory).unwrap();
    }
}
