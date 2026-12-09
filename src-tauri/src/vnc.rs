use crate::{required, AppState};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{ErrorKind, Read, Write},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};
use uuid::Uuid;

struct Client {
    ssh_id: String,
    channel: Mutex<Option<ssh2::Channel>>,
}
#[derive(Default)]
pub struct VncSessions(Mutex<HashMap<Uuid, Arc<Client>>>);
impl VncSessions {
    pub fn close_all(&self) {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).clear();
    }
}

pub fn dispatch(
    app: &AppHandle,
    state: &AppState,
    action: &str,
    payload: &Value,
) -> Result<Value, String> {
    let id = required(payload, "id")?
        .parse::<Uuid>()
        .map_err(|_| "Invalid VNC tab.")?;
    let service = app.state::<VncSessions>();
    if action == "vnc_open" {
        let ssh_id = required(payload, "sessionId")?;
        let port = payload["port"]
            .as_u64()
            .and_then(|n| u16::try_from(n).ok())
            .filter(|n| *n > 0)
            .ok_or("Invalid VNC port.")?;
        let client = Arc::new(Client {
            ssh_id: ssh_id.to_owned(),
            channel: Mutex::new(None),
        });
        {
            let mut all = service.0.lock().map_err(|e| e.to_string())?;
            if all.len() >= 16 || all.contains_key(&id) {
                return Err("Close an existing VNC desktop before opening another.".into());
            }
            all.insert(id, client.clone());
        }
        let result = (|| {
            let binding = state.session_binding(ssh_id)?;
            let ssh = state.open_bound_session(&binding)?;
            // The verified SSH connection carries the whole RFB session to a daemon on
            // the same host. Credentials and input never go to a local network listener.
            let channel = ssh
                .channel_direct_tcpip("127.0.0.1", port, None)
                .map_err(|e| format!("Could not open VNC on the SSH host: {e}"))?;
            if state.session_binding(ssh_id)? != binding {
                return Err("The SSH connection changed.".to_owned());
            }
            ssh.set_blocking(false);
            *client.channel.lock().map_err(|e| e.to_string())? = Some(channel);
            Ok(())
        })();
        let mut all = service.0.lock().map_err(|e| e.to_string())?;
        if !all
            .get(&id)
            .is_some_and(|entry| Arc::ptr_eq(entry, &client))
        {
            return Err("This VNC connection was cancelled.".into());
        }
        if let Err(error) = result {
            all.remove(&id);
            return Err(error);
        }
        return Ok(Value::Null);
    }
    if action == "vnc_close" {
        service.0.lock().map_err(|e| e.to_string())?.remove(&id);
        return Ok(Value::Null);
    }
    let client = service
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .get(&id)
        .cloned()
        .ok_or("The VNC desktop has closed.")?;
    // A VNC stream must end with the SSH session from which the user opened it.
    if !state
        .inner
        .sessions
        .lock()
        .map_err(|e| e.to_string())?
        .contains_key(&client.ssh_id)
    {
        service.0.lock().map_err(|e| e.to_string())?.remove(&id);
        return Err("The SSH session has closed.".into());
    }
    match action {
        "vnc_read" => {
            let started = Instant::now();
            let mut buf = vec![0; 128 * 1024];
            while started.elapsed() < Duration::from_millis(250) {
                {
                    let mut slot = client.channel.lock().map_err(|e| e.to_string())?;
                    let channel = slot.as_mut().ok_or("VNC is still connecting.")?;
                    match channel.read(&mut buf) {
                        Ok(0) if channel.eof() => return Ok(json!({"closed":true})),
                        Ok(n) if n > 0 => return Ok(json!({"data":STANDARD.encode(&buf[..n])})),
                        Ok(_) => (),
                        Err(e) if e.kind() == ErrorKind::WouldBlock => (),
                        Err(e) => return Err(e.to_string()),
                    }
                }
                std::thread::sleep(Duration::from_millis(9));
            }
            Ok(Value::Null)
        }
        "vnc_write" => {
            let data = required(payload, "data")?;
            if data.len() > 512 * 1024 {
                return Err("VNC input is too large.".into());
            }
            let data = STANDARD.decode(data).map_err(|_| "Invalid VNC input.")?;
            let mut rest = data.as_slice();
            let start = Instant::now();
            while !rest.is_empty() {
                match client
                    .channel
                    .lock()
                    .map_err(|e| e.to_string())?
                    .as_mut()
                    .ok_or("VNC is still connecting.")?
                    .write(rest)
                {
                    Ok(0) => return Err("VNC desktop closed.".into()),
                    Ok(n) => rest = &rest[n..],
                    Err(e)
                        if e.kind() == ErrorKind::WouldBlock
                            && start.elapsed() < Duration::from_secs(5) => {}
                    Err(e) => return Err(e.to_string()),
                }
                if !rest.is_empty() {
                    std::thread::sleep(Duration::from_millis(4));
                }
            }
            Ok(Value::Null)
        }
        _ => Err("Unknown VNC action.".into()),
    }
}
