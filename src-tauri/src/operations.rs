use crate::{required, AppState};
use serde_json::{json, Value};
use std::{
    io::Read,
    time::{Duration, Instant},
};

const MAX_OUTPUT: usize = 1024 * 1024;

fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\"'\"'"))
}

fn command_text(payload: &Value) -> Result<&str, String> {
    let command = required(payload, "command")?;
    if command.trim().is_empty() || command.len() > 8192 || command.contains('\0') {
        return Err("Enter a command of at most 8192 bytes, without NUL characters.".into());
    }
    Ok(command)
}

fn execute(
    state: &AppState,
    session_id: &str,
    command: &str,
    seconds: u32,
) -> Result<Value, String> {
    let binding = state.session_binding(session_id)?;
    let session = state.open_bound_session(&binding)?;
    // Verify the original live session still exists after opening the auxiliary connection.
    if state.session_binding(session_id)? != binding {
        return Err("SSH connection changed. Reconnect before running this operation.".into());
    }
    session.set_timeout((seconds + 10) * 1000);
    let mut channel = session.channel_session().map_err(|e| e.to_string())?;
    channel
        .handle_extended_data(ssh2::ExtendedData::Merge)
        .map_err(|e| e.to_string())?;
    // The remote timeout is also needed when an operation continues producing output
    // within the SSH transport timeout. Command quoting keeps multiline input intact.
    channel
        .exec(&format!(
            "timeout -k 5s {seconds}s sh -c {}",
            shell_quote(command)
        ))
        .map_err(|e| e.to_string())?;
    channel.send_eof().map_err(|e| e.to_string())?;
    let deadline = Instant::now() + Duration::from_secs(u64::from(seconds + 10));
    let mut output = Vec::new();
    let mut chunk = [0; 8192];
    loop {
        if Instant::now() >= deadline {
            return Err("Operation exceeded the execution deadline.".into());
        }
        let read = channel.read(&mut chunk).map_err(|e| e.to_string())?;
        if read == 0 {
            break;
        }
        if output.len() + read > MAX_OUTPUT {
            return Err("Remote output exceeded 1 MiB. Use a narrower query.".into());
        }
        output.extend_from_slice(&chunk[..read]);
    }
    channel.wait_close().map_err(|e| e.to_string())?;
    Ok(json!({
        "output": String::from_utf8_lossy(&output),
        "exitCode": channel.exit_status().map_err(|e| e.to_string())?
    }))
}

fn inventory_command(kind: &str) -> Result<String, String> {
    match kind {
        "docker" => Ok("docker ps -a --no-trunc --format '{{json .}}'".into()),
        "pods" | "services" | "deployments" => Ok(format!("set -e; context=$(kubectl config current-context); printf '%s\\n' \"$context\"; kubectl --context=\"$context\" --request-timeout=20s get {kind} --all-namespaces -o json")),
        _ => Err("Choose a supported resource type.".into()),
    }
}

fn parse_inventory(kind: &str, output: &str) -> Result<Value, String> {
    if kind == "docker" {
        let rows = output
            .lines()
            .filter(|line| !line.trim().is_empty())
            .map(|line| {
                let item: Value = serde_json::from_str(line).map_err(|e| e.to_string())?;
                Ok(json!({
                    "id": required(&item, "ID")?, "name": required(&item, "Names")?,
                    "namespace": "", "status": item["Status"], "detail": item["Image"], "context":""
                }))
            })
            .collect::<Result<Vec<_>, String>>()?;
        return Ok(json!(rows));
    }
    let (context, data) = output
        .split_once('\n')
        .ok_or("Missing Kubernetes context.")?;
    let context = kube_context(context.trim())?;
    let root: Value = serde_json::from_str(data).map_err(|e| e.to_string())?;
    let items = root["items"]
        .as_array()
        .ok_or("Kubernetes returned an invalid resource list.")?;
    let rows: Result<Vec<_>, String> = items
        .iter()
        .map(|item| {
            let meta = &item["metadata"];
            let name = required(meta, "name")?;
            let namespace = required(meta, "namespace")?;
            let status = match kind {
                "pods" => item["status"]["phase"]
                    .as_str()
                    .unwrap_or("Unknown")
                    .to_owned(),
                "services" => item["spec"]["type"]
                    .as_str()
                    .unwrap_or("Unknown")
                    .to_owned(),
                "deployments" => format!(
                    "{}/{} ready",
                    item["status"]["readyReplicas"].as_u64().unwrap_or(0),
                    item["spec"]["replicas"].as_u64().unwrap_or(0)
                ),
                _ => return Err("Unexpected resource type.".into()),
            };
            let detail = match kind {
                "services" => item["spec"]["clusterIP"].as_str().unwrap_or("").to_owned(),
                _ => item["metadata"]["creationTimestamp"]
                    .as_str()
                    .unwrap_or("")
                    .to_owned(),
            };
            Ok(json!({"id": format!("{namespace}/{name}"), "name":name,
            "namespace":namespace, "status":status, "detail":detail,"context":context}))
        })
        .collect();
    Ok(json!(rows?))
}

fn kube_name(value: &str) -> Result<&str, String> {
    if value.len() > 253
        || !value
            .as_bytes()
            .first()
            .is_some_and(u8::is_ascii_alphanumeric)
        || !value
            .as_bytes()
            .last()
            .is_some_and(u8::is_ascii_alphanumeric)
        || !value
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'.')
    {
        return Err("Invalid Kubernetes namespace or resource name.".into());
    }
    Ok(value)
}

fn kube_context(value: &str) -> Result<&str, String> {
    if value.is_empty() || value.len() > 512 || value.chars().any(char::is_control) {
        return Err("Invalid Kubernetes context. Refresh the resource list.".into());
    }
    Ok(value)
}

fn resource_command(payload: &Value) -> Result<String, String> {
    let kind = required(payload, "kind")?;
    let operation = required(payload, "operation")?;
    if kind == "docker" {
        let id = required(payload, "id")?;
        if id.len() != 64 || !id.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err("Refresh the container list and select a full container ID.".into());
        }
        let args = match operation {
            "logs" => "logs --tail 200",
            "start" => "start",
            "stop" => "stop -t 10",
            "restart" => "restart -t 10",
            _ => return Err("Unsupported container action.".into()),
        };
        return Ok(format!("docker {args} {id}"));
    }
    let namespace = kube_name(required(payload, "namespace")?)?;
    let name = kube_name(required(payload, "name")?)?;
    let context = kube_context(required(payload, "context")?)?;
    let args = match (kind, operation) {
        ("pods", "logs") => format!("logs --all-containers=true --tail=200 {name}"),
        ("deployments", "restart") => format!("rollout restart deployment/{name}"),
        ("pods", "describe") => format!("describe pod {name}"),
        ("services", "describe") => format!("describe service {name}"),
        ("deployments", "describe") => format!("describe deployment {name}"),
        _ => return Err("Unsupported Kubernetes resource action.".into()),
    };
    Ok(format!(
        "kubectl --context={} --request-timeout=20s -n {namespace} {args}",
        shell_quote(context)
    ))
}

fn absolute_path<'a>(payload: &'a Value, key: &str) -> Result<&'a str, String> {
    let path = required(payload, key)?;
    if path.len() > 4096
        || !path.starts_with('/')
        || path.contains('\0')
        || path.split('/').any(|part| part == "." || part == "..")
    {
        return Err("Choose an absolute path without dot segments.".into());
    }
    Ok(path)
}

fn backup_command(payload: &Value) -> Result<String, String> {
    let source = absolute_path(payload, "source")?.trim_end_matches('/');
    let destination = absolute_path(payload, "destination")?.trim_end_matches('/');
    if source.is_empty()
        || destination.is_empty()
        || destination == source
        || destination.starts_with(&format!("{source}/"))
    {
        return Err(
            "Choose a non-root source and an existing destination folder outside it.".into(),
        );
    }
    // mktemp and ln preserve an existing backup even in the event of a collision.
    let name = format!("vexssh-backup-{}.tar.gz", uuid::Uuid::new_v4());
    Ok(format!(
        "set -eu; src=$(realpath -e -- {}); dst=$(realpath -e -- {}); test \"$src\" != /; test -d \"$dst\"; case \"$dst/\" in \"$src/\"*) echo 'Destination lies inside source'; exit 1;; esac; tmp=$(mktemp -- \"$dst/.vexssh-backup.XXXXXX\"); trap 'rm -f -- \"$tmp\"' EXIT; tar -czf \"$tmp\" -C / -- \"${{src#/}}\"; final=\"$dst/{name}\"; ln -- \"$tmp\" \"$final\"; printf '%s\\n' \"$final\"",
        shell_quote(source),
        shell_quote(destination)
    ))
}

pub fn dispatch(state: &AppState, action: &str, payload: &Value) -> Result<Value, String> {
    let session_id = required(payload, "sessionId")?;
    match action {
        "ops_command" => execute(state, session_id, command_text(payload)?, 60),
        "ops_backup" => execute(state, session_id, &backup_command(payload)?, 300),
        "ops_inventory" => {
            let kind = required(payload, "kind")?;
            let result = execute(state, session_id, &inventory_command(kind)?, 60)?;
            let output = result["output"].as_str().unwrap_or_default();
            if result["exitCode"].as_i64() != Some(0) {
                return Err(format!(
                    "Could not list resources. {}",
                    output.chars().take(2048).collect::<String>()
                ));
            }
            parse_inventory(kind, output)
        }
        "ops_resource" => execute(state, session_id, &resource_command(payload)?, 60),
        _ => Err("Unknown operations action.".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn container_commands_only_target_exact_ids() {
        let id = "a".repeat(64);
        assert_eq!(
            resource_command(&json!({"kind":"docker","operation":"logs","id":id})).unwrap(),
            format!("docker logs --tail 200 {}", "a".repeat(64))
        );
        assert!(
            resource_command(&json!({"kind":"docker","operation":"stop","id":"$(whoami)"}))
                .is_err()
        );
        assert!(
            resource_command(&json!({"kind":"docker","operation":"rm","id":"a".repeat(64)}))
                .is_err()
        );
        assert!(resource_command(
            &json!({"kind":"pods","operation":"logs","namespace":"--context","name":"safe"})
        )
        .is_err());
        assert_eq!(
            resource_command(
                &json!({"kind":"deployments","operation":"restart","namespace":"demo","name":"web","context":"test"})
            )
            .unwrap(),
            "kubectl --context='test' --request-timeout=20s -n demo rollout restart deployment/web"
        );
    }

    #[test]
    fn parses_real_cli_shapes_and_rejects_other_data() {
        let container = parse_inventory(
            "docker",
            r#"{"ID":"abc","Names":"demo","Image":"alpine","Status":"Exited (0)"}"#,
        )
        .unwrap();
        assert_eq!(container[0]["name"], "demo");
        let resources = json!({"items":[{"metadata":{"name":"web","namespace":"demo"},"status":{"readyReplicas":2},"spec":{"replicas":3}}]});
        let rows = parse_inventory("deployments", &format!("test\n{resources}")).unwrap();
        assert_eq!(rows[0]["context"], "test");
        assert_eq!(rows[0]["status"], "2/3 ready");
        assert!(parse_inventory("pods", "{}").is_err());
        assert!(inventory_command("arbitrary").is_err());
    }

    #[test]
    fn command_input_is_quoted_and_limited() {
        assert_eq!(shell_quote("a'b"), "'a'\"'\"'b'");
        assert!(command_text(&json!({"command":"echo first\necho second"})).is_ok());
        assert!(command_text(&json!({"command":"foo\u{0}bar"})).is_err());
        assert!(command_text(&json!({"command":"x".repeat(8193)})).is_err());
    }

    #[test]
    fn backups_stage_new_archives_and_quote_paths() {
        let command =
            backup_command(&json!({"source":"/var/data 'x'","destination":"/backups"})).unwrap();
        assert!(command.contains("mktemp"));
        assert!(command.contains("ln --"));
        assert!(command.contains(&shell_quote("/var/data 'x'")));
        assert!(
            backup_command(&json!({"source":"/var/data","destination":"/var/data/archive"}))
                .is_err()
        );
        assert!(
            backup_command(&json!({"source":"/var/../data","destination":"/backups"})).is_err()
        );
    }

    #[test]
    #[ignore = "Requires disposable loopback SSH server configured for operations commands"]
    fn verified_ssh_operations_round_trip() {
        let fixture: Value = serde_json::from_slice(
            &std::fs::read(std::env::var("VEXSSH_TEST_OPERATIONS_CONNECTION").unwrap()).unwrap(),
        )
        .unwrap();
        assert_eq!(fixture["hostname"], "127.0.0.1");
        let directory = tempfile::tempdir().unwrap();
        let state = AppState::new(directory.path().into()).unwrap();
        let port = fixture["port"].as_u64().unwrap() as u16;
        for id in ["first", "second"] {
            let mut config = state.config().unwrap();
            config["hosts"].as_array_mut().unwrap().push(json!({"id":id,"hostname":"127.0.0.1","port":port,"username":"fixture","authMethod":"password"}));
            state.save_config(config).unwrap();
            crate::security::trust_host(
                &state,
                id,
                "127.0.0.1",
                port,
                fixture["fingerprint"].as_str().unwrap(),
            )
            .unwrap();
            crate::ssh::seed_test_credential(&state, id, json!({"password":fixture["password"]}));
            let (sender, _receiver) = std::sync::mpsc::channel();
            state.inner.sessions.lock().unwrap().insert(
                id.into(),
                crate::storage::TerminalSession {
                    host_id: id.into(),
                    binding: state.capture_binding(id).unwrap(),
                    sender,
                },
            );
        }
        for id in ["first", "second"] {
            let response = dispatch(
                &state,
                "ops_command",
                &json!({"sessionId":id,"command":"printf verified"}),
            )
            .unwrap();
            assert_eq!(response["output"], "verified");
            assert_eq!(response["exitCode"], 0);
        }
        let docker = dispatch(
            &state,
            "ops_inventory",
            &json!({"sessionId":"first","kind":"docker"}),
        )
        .unwrap();
        assert_eq!(docker[0]["name"], "test-container");
        let pods = dispatch(
            &state,
            "ops_inventory",
            &json!({"sessionId":"first","kind":"pods"}),
        )
        .unwrap();
        assert_eq!(pods[0]["name"], "test-pod");
        let log = dispatch(
            &state,
            "ops_resource",
            &json!({"sessionId":"first","kind":"docker","operation":"logs","id":"a".repeat(64)}),
        )
        .unwrap();
        assert_eq!(log["output"], "fixture log");
        state.inner.sessions.lock().unwrap().remove("second");
        assert!(dispatch(
            &state,
            "ops_command",
            &json!({"sessionId":"second","command":"printf verified"})
        )
        .is_err());
    }
}
