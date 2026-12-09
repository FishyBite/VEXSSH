use crate::{required, AppState};
use serde_json::{json, Value};
use std::{
    net::{TcpStream, ToSocketAddrs},
    time::{Duration, Instant},
};

/// Resolve only the endpoint on the selected saved profile. Never authenticate or run a command.
pub fn check(state: &AppState, payload: &Value) -> Result<Value, String> {
    let config = state.config()?;
    let id = required(payload, "id")?;
    let collection = match required(payload, "kind")? {
        "ssh" => "hosts",
        "rdp" => "rdpProfiles",
        _ => return Err("Choose an SSH or Remote Desktop profile.".into()),
    };
    let host = config[collection]
        .as_array()
        .and_then(|all| all.iter().find(|h| h["id"] == id))
        .ok_or("The saved profile no longer exists.")?;
    let hostname = required(host, "hostname")?;
    let port = host["port"]
        .as_u64()
        .and_then(|p| u16::try_from(p).ok())
        .filter(|p| *p > 0)
        .ok_or("Invalid profile port.")?;
    probe(hostname, port)
}

fn probe(hostname: &str, port: u16) -> Result<Value, String> {
    let started = Instant::now();
    let addresses: Vec<_> = (hostname.trim_matches(['[', ']']), port)
        .to_socket_addrs()
        .map_err(|e| format!("Name resolution failed: {e}"))?
        .collect();
    let lookup_ms = started.elapsed().as_millis() as u64;
    let started = Instant::now();
    let mut last_error = "No address resolved for this host.".to_owned();
    for address in &addresses {
        let remaining = Duration::from_secs(5).saturating_sub(started.elapsed());
        if remaining.is_zero() {
            break;
        }
        match TcpStream::connect_timeout(address, remaining.min(Duration::from_secs(2))) {
            Ok(_) => {
                return Ok(
                    json!({"addresses":addresses,"lookupMs":lookup_ms,"tcpMs":started.elapsed().as_millis() as u64,"connected":true}),
                )
            }
            Err(error) => last_error = error.to_string(),
        }
    }
    Ok(json!({"addresses":addresses,"lookupMs":lookup_ms,"connected":false,"error":last_error}))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reports_reachable_and_closed_saved_endpoint() {
        let listener = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        assert_eq!(probe("127.0.0.1", port).unwrap()["connected"], true);
        drop(listener);
        assert_eq!(probe("127.0.0.1", port).unwrap()["connected"], false);
    }
}
