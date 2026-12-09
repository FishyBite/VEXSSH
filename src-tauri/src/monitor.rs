use crate::{required, AppState};
use serde_json::{json, Value};
use std::io::Read;

const SCRIPT: &str = r#"export LC_ALL=C; printf 'HOST\n'; hostname; printf 'OS\n'; uname -srm; printf 'UPTIME\n'; cat /proc/uptime; printf 'LOAD\n'; cat /proc/loadavg; printf 'CPU1\n'; head -n 1 /proc/stat; sleep 0.25; printf 'CPU2\n'; head -n 1 /proc/stat; printf 'RAM\n'; cat /proc/meminfo; printf 'DISK\n'; df -Pk /; printf 'MOUNTS\n'; df -Pk; printf 'NETWORK\n'; cat /proc/net/dev; printf 'PROCESSES\n'
ps -eo pid=,user:32=,pcpu=,pmem=,comm= --sort=-pcpu | head -n 512 | while read -r pid owner cpu mem command; do
    IFS= read -r stat 2>/dev/null < "/proc/$pid/stat" || continue
    set -- ${stat##*) }
    printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$pid" "$owner" "$cpu" "$mem" "${20}" "$command"
done"#;

// pidfd pins the task across the identity check and SIGTERM. On older kernels
// the operation fails closed rather than accidentally signalling a recycled PID.
const TERMINATE: &str = r#"import os, signal, sys
pid, expected = map(int, sys.argv[1:])
fd = os.pidfd_open(pid)
with open('/proc/%d/stat' % pid, 'rb') as f:
    start = int(f.read().rsplit(b') ', 1)[1].split()[19])
if start != expected:
    sys.exit('The process changed. Refresh the process list.')
signal.pidfd_send_signal(fd, signal.SIGTERM)
"#;

pub fn terminate(state: &AppState, payload: Value) -> Result<Value, String> {
    let pid = payload["pid"]
        .as_u64()
        .filter(|p| (2..=i32::MAX as u64).contains(p))
        .ok_or("Invalid process ID.")?;
    let start = required(&payload, "started")?
        .parse::<u64>()
        .map_err(|_| "Invalid process identity.")?;
    let session = state.open_session_for(required(&payload, "sessionId")?)?;
    let mut channel = session.channel_session().map_err(|e| e.to_string())?;
    channel
        .handle_extended_data(ssh2::ExtendedData::Merge)
        .map_err(|e| e.to_string())?;
    channel
        .exec(&format!(
            "python3 -I - {pid} {start} <<'VEX_PROCESS'\n{TERMINATE}\nVEX_PROCESS"
        ))
        .map_err(|e| e.to_string())?;
    let mut detail = String::new();
    channel
        .by_ref()
        .take(8192)
        .read_to_string(&mut detail)
        .map_err(|e| e.to_string())?;
    channel.wait_close().map_err(|e| e.to_string())?;
    if channel.exit_status().map_err(|e| e.to_string())? != 0 {
        return Err(format!(
            "Could not send SIGTERM (requires Linux pidfd support and Python 3.9+). {}",
            detail.lines().last().unwrap_or("")
        ));
    }
    Ok(Value::Null)
}

fn processes(output: &str) -> Vec<Value> {
    output.lines().filter_map(|line| {
        let mut fields = line.splitn(6, '\t');
        let pid = fields.next()?.parse::<u32>().ok()?;
        let user = fields.next()?;
        let cpu = fields.next()?.parse::<f64>().ok()?;
        let mem = fields.next()?.parse::<f64>().ok()?;
        let started = fields.next()?.parse::<u64>().ok()?.to_string();
        let command = fields.next()?;
        (cpu.is_finite() && mem.is_finite()).then(|| json!({ "pid":pid, "user":user, "cpu":cpu, "mem":mem, "started":started, "command":command }))
    }).collect()
}

pub fn read(state: &AppState, payload: Value) -> Result<Value, String> {
    let session = state.open_session_for(required(&payload, "sessionId")?)?;
    let mut channel = session.channel_session().map_err(|e| e.to_string())?;
    channel.exec(SCRIPT).map_err(|e| e.to_string())?;
    let mut output = String::new();
    channel
        .by_ref()
        .take(1024 * 1024 + 1)
        .read_to_string(&mut output)
        .map_err(|e| e.to_string())?;
    if output.len() > 1024 * 1024 {
        return Err("Server monitoring sample exceeds 1 MiB".into());
    }
    channel.wait_close().map_err(|e| e.to_string())?;
    parse(&output)
}
fn section<'a>(output: &'a str, name: &str, next: &str) -> Result<&'a str, String> {
    let start = format!("{name}\n");
    let after = output.strip_prefix(&start).or_else(|| {
        output
            .split_once(&format!("\n{start}"))
            .map(|(_, rest)| rest)
    });
    after
        .and_then(|tail| {
            let next = format!("{next}\n");
            if tail.starts_with(&next) {
                Some("")
            } else {
                tail.split_once(&format!("\n{next}"))
                    .map(|(value, _)| value.trim_end())
            }
        })
        .ok_or_else(|| {
            format!("Monitoring requires Linux /proc and standard shell utilities. Missing {name}.")
        })
}
fn cpu_sample(line: &str) -> Result<(u64, u64), String> {
    let values = line
        .split_whitespace()
        .skip(1)
        .map(str::parse::<u64>)
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    if values.len() < 4 {
        return Err("This server does not expose Linux CPU counters".into());
    }
    let total = values
        .iter()
        .take(8)
        .try_fold(0u64, |sum, value| sum.checked_add(*value))
        .ok_or("CPU counters exceed supported range")?;
    let idle = values[3]
        .checked_add(values.get(4).copied().unwrap_or(0))
        .ok_or("CPU idle counter exceeds supported range")?;
    Ok((total, idle))
}
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct MountUsage<'a> {
    filesystem: &'a str,
    mount_point: &'a str,
    total: u64,
    used: u64,
    percent: u32,
}

// The device and mount path may both contain whitespace. Locate the numeric
// columns, then keep the original names, including spaces inside a path.
fn mount_usage(line: &str) -> Option<MountUsage<'_>> {
    let mut fields = line.split_ascii_whitespace();
    let mut blocks = fields.next()?;
    let mut used = fields.next()?;
    let mut available = fields.next()?;
    for capacity in fields {
        if let Some(percent) = capacity
            .strip_suffix('%')
            .and_then(|v| v.parse::<u32>().ok())
        {
            let start = blocks.as_ptr() as usize - line.as_ptr() as usize;
            let end = capacity.as_ptr() as usize - line.as_ptr() as usize + capacity.len();
            let filesystem = line[..start].trim();
            let mount_point = line[end..].trim_start();
            if !filesystem.is_empty()
                && mount_point.starts_with('/')
                && available.parse::<i128>().is_ok()
            {
                return Some(MountUsage {
                    filesystem,
                    mount_point,
                    total: blocks.parse::<u64>().ok()?.checked_mul(1024)?,
                    used: used.parse::<u64>().ok()?.checked_mul(1024)?,
                    percent,
                });
            }
        }
        (blocks, used, available) = (used, available, capacity);
    }
    None
}

fn parse(output: &str) -> Result<Value, String> {
    let first = cpu_sample(section(output, "CPU1", "CPU2")?)?;
    let second = cpu_sample(section(output, "CPU2", "RAM")?)?;
    let delta = second.0.saturating_sub(first.0);
    if delta == 0 {
        return Err("Server CPU counters did not advance".into());
    }
    let cpu = (1.0 - second.1.saturating_sub(first.1) as f64 / delta as f64) * 100.0;
    let ram = section(output, "RAM", "DISK")?;
    let memory = |name: &str| -> Result<u64, String> {
        ram.lines()
            .find(|line| line.starts_with(name))
            .and_then(|line| line.split_whitespace().nth(1))
            .and_then(|v| v.parse::<u64>().ok())
            .and_then(|value| value.checked_mul(1024))
            .ok_or_else(|| format!("Server did not return {name}"))
    };
    let total = memory("MemTotal:")?;
    let available = memory("MemAvailable:")?;
    let disk = section(output, "DISK", "MOUNTS")?
        .lines()
        .find_map(mount_usage)
        .ok_or("Unable to parse root filesystem usage")?;
    let mounts = section(output, "MOUNTS", "NETWORK")?
        .lines()
        .filter_map(mount_usage)
        .collect::<Vec<_>>();
    let mut rx = 0u64;
    let mut tx = 0u64;
    for line in section(output, "NETWORK", "PROCESSES")?.lines() {
        if let Some((interface, values)) = line.split_once(':') {
            if interface.trim() == "lo" {
                continue;
            }
            let values = values.split_whitespace().collect::<Vec<_>>();
            if values.len() >= 9 {
                rx = rx
                    .checked_add(values[0].parse::<u64>().map_err(|e| e.to_string())?)
                    .ok_or("Network counter exceeds supported range")?;
                tx = tx
                    .checked_add(values[8].parse::<u64>().map_err(|e| e.to_string())?)
                    .ok_or("Network counter exceeds supported range")?;
            }
        }
    }
    let load = section(output, "LOAD", "CPU1")?
        .split_whitespace()
        .take(3)
        .map(str::parse::<f64>)
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Invalid server load average: {error}"))?;
    if load.len() != 3 || load.iter().any(|value| !value.is_finite() || *value < 0.0) {
        return Err("Server did not return three valid load averages".into());
    }
    let uptime = section(output, "UPTIME", "LOAD")?
        .split_whitespace()
        .next()
        .and_then(|value| value.parse::<f64>().ok())
        .filter(|value| value.is_finite() && *value >= 0.0)
        .ok_or("Missing or invalid uptime")?;
    Ok(
        json!({"hostname":section(output,"HOST","OS")?,"os":section(output,"OS","UPTIME")?,"uptime":uptime,"load":load,"cpu":cpu.clamp(0.0,100.0),"ram":{"used":total.saturating_sub(available),"total":total},"disk":{"used":disk.used,"total":disk.total},"mounts":mounts,"network":{"rx":rx,"tx":tx},"processes":processes(output.split_once("PROCESSES\n").map(|(_,value)|value).unwrap_or(""))}),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cpu_ignores_guest_counters_already_in_user_time() {
        assert_eq!(
            cpu_sample("cpu 100 10 20 800 20 0 0 50 10 1").unwrap(),
            (1000, 820)
        );
    }
    #[test]
    fn refuses_missing_metrics() {
        assert!(parse("HOST\nserver\nOS\nDarwin").is_err());
    }
    #[test]
    fn process_sample_preserves_spaces_and_ignores_malformed_lines() {
        assert_eq!(
            processes("251\tuser\t1.5\t2.5\t12782\tworker pool\ninvalid\n"),
            vec![
                json!({"pid":251,"user":"user","cpu":1.5,"mem":2.5,"started":"12782","command":"worker pool"})
            ]
        );
    }
    const SAMPLE: &str = "HOST\nfixture\nOS\nLinux 6.8 x86_64\nUPTIME\n1234.5 4567.8\nLOAD\n0.25 0.50 1.00 1/10 100\nCPU1\ncpu 100 10 20 800 20 0 0 50 10 1\nCPU2\ncpu 150 10 40 820 20 0 0 60 10 1\nRAM\nMemTotal: 8192 kB\nMemAvailable: 2048 kB\nDISK\nFilesystem 1024-blocks Used Available Capacity Mounted on\n/dev/root 10000 5000 5000 50% /\nMOUNTS\n/dev/root 10000 5000 5000 50% /\nNETWORK\nInter-| Receive | Transmit\n lo: 50 0 0 0 0 0 0 0 50 0 0 0 0 0 0 0\n eth0: 1200 0 0 0 0 0 0 0 3400 0 0 0 0 0 0 0\nPROCESSES\nPID COMMAND %CPU %MEM\n1 init 0 0\n";
    #[test]
    fn parses_counter_format_and_units() {
        let sample = parse(SAMPLE).unwrap();
        assert_eq!(sample["hostname"], "fixture");
        assert_eq!(sample["cpu"], 80.0);
        assert_eq!(sample["ram"]["total"], 8192 * 1024);
        assert_eq!(sample["ram"]["used"], 6144 * 1024);
        assert_eq!(sample["disk"]["used"], 5000 * 1024);
        assert_eq!(sample["network"]["rx"], 1200);
        assert_eq!(sample["network"]["tx"], 3400);
        assert_eq!(sample["load"], json!([0.25, 0.5, 1.0]));
    }
    #[test]
    fn malformed_or_missing_load_is_an_error() {
        assert!(parse(&SAMPLE.replace("0.25 0.50 1.00", "unavailable 0.50 1.00")).is_err());
        assert!(parse(&SAMPLE.replace("0.25 0.50 1.00 1/10 100", "0.25")).is_err());
        assert!(parse(&SAMPLE.replace("0.25 0.50 1.00", "NaN 0.50 1.00")).is_err());
    }
    #[test]
    fn lists_mounts_independently_of_root_and_keeps_spaces() {
        let output = SAMPLE.replace(
            "MOUNTS\n/dev/root 10000 5000 5000 50% /",
            "MOUNTS\nFilesystem 1024-blocks Used Available Capacity Mounted on\n\
             /dev/mapper/data disk 230 220 10 96% /mnt/Server  files\n\
             //server/share 100 25 75 25% /srv/NETWORK\n\
             overlay 10000 5000 5000 50% /bind/root",
        );
        let sample = parse(&output).unwrap();
        let mounts = sample["mounts"].as_array().unwrap();
        assert_eq!(mounts.len(), 3);
        assert_eq!(mounts[0]["filesystem"], "/dev/mapper/data disk");
        assert_eq!(mounts[0]["mountPoint"], "/mnt/Server  files");
        assert_eq!(mounts[0]["total"], 230 * 1024);
        assert_eq!(mounts[0]["percent"], 96);
        assert_eq!(sample["disk"]["total"], 10000 * 1024);
    }
    #[test]
    fn skips_invalid_mounts_without_losing_root_metrics() {
        let output = SAMPLE.replace(
            "MOUNTS\n/dev/root 10000 5000 5000 50% /",
            "MOUNTS\nbad row\n/dev/data 18446744073709551615 1 0 100% /data\n\
             /dev/data 60 x 5 92% /data\n/dev/data 60 65 -5 109% /data",
        );
        let sample = parse(&output).unwrap();
        assert_eq!(sample["mounts"].as_array().unwrap().len(), 1);
        assert_eq!(sample["mounts"][0]["percent"], 109);
        assert!(parse(&SAMPLE.replace("DISK\nFilesystem", "XXXX\nFilesystem")).is_err());
    }
    #[test]
    fn incomplete_memory_sample_is_an_error() {
        assert!(parse(&SAMPLE.replace("MemAvailable: 2048 kB\n", "")).is_err());
    }
}
