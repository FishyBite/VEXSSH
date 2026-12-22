use crate::required;
#[cfg(test)]
#[path = "network_tools_tests.rs"]
mod tests;
use openssl::{
    asn1::Asn1Time,
    hash::MessageDigest,
    ssl::{HandshakeError, SslConnector, SslMethod, SslVerifyMode},
    x509::{X509NameRef, X509Ref, X509},
};
use reqwest::{
    blocking::Client,
    header::{HeaderMap, HeaderName, HeaderValue},
    redirect::Policy,
    Method, Url,
};
use serde_json::{json, Value};
use std::{
    io::{self, Read, Write},
    net::{IpAddr, SocketAddr, TcpStream, ToSocketAddrs},
    process::{Command, Stdio},
    sync::{mpsc, Arc, Mutex},
    thread,
    time::{Duration, Instant},
};

const MAX_PORTS: u16 = 64;
const MAX_BODY: usize = 1024 * 1024;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const DNS_TIMEOUT: Duration = Duration::from_secs(6);
static DNS_LOCK: Mutex<()> = Mutex::new(());
static PROBE_LOCK: Mutex<()> = Mutex::new(());
static CERTIFICATE_LOCK: Mutex<()> = Mutex::new(());
static API_LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug)]
struct TlsProbe {
    stream: TcpStream,
    started: Instant,
}

impl TlsProbe {
    fn remaining(&self) -> io::Result<Duration> {
        let remaining = Duration::from_secs(8).saturating_sub(self.started.elapsed());
        if remaining.is_zero() {
            Err(io::Error::new(
                io::ErrorKind::TimedOut,
                "TLS inspection timed out",
            ))
        } else {
            Ok(remaining)
        }
    }
}

impl Read for TlsProbe {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        self.stream.set_read_timeout(Some(self.remaining()?))?;
        self.stream.read(buffer)
    }
}

impl Write for TlsProbe {
    fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
        self.stream.set_write_timeout(Some(self.remaining()?))?;
        self.stream.write(buffer)
    }

    fn flush(&mut self) -> io::Result<()> {
        self.stream.flush()
    }
}

type ToolAction = fn(&Value) -> Result<Value, String>;

pub fn dispatch(action: &str, payload: &Value) -> Result<Value, String> {
    let (lock, run): (&Mutex<()>, ToolAction) = match action {
        "network_probe" => (&PROBE_LOCK, network_probe),
        "certificate_inspect" => (&CERTIFICATE_LOCK, certificate_inspect),
        "api_request" => (&API_LOCK, api_request),
        _ => return Err("Unknown network tool.".into()),
    };
    let _guard = lock
        .try_lock()
        .map_err(|_| "The previous operation is still running.")?;
    run(payload)
}

fn hostname(raw: &str) -> Result<String, String> {
    let raw = raw.trim();
    let name = raw
        .strip_prefix('[')
        .and_then(|v| v.strip_suffix(']'))
        .unwrap_or(raw);
    if let Ok(ip) = name.parse::<IpAddr>() {
        return Ok(ip.to_string());
    }
    let labels = name.trim_end_matches('.');
    if labels.is_empty()
        || name.len() > 253
        || !labels.split('.').all(|part| {
            !part.is_empty()
                && part.len() <= 63
                && !part.starts_with('-')
                && !part.ends_with('-')
                && part.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
        })
    {
        return Err("Enter a valid DNS name or IP address.".into());
    }
    Ok(name.to_owned())
}

fn port(payload: &Value, field: &str) -> Result<u16, String> {
    payload[field]
        .as_u64()
        .and_then(|p| u16::try_from(p).ok())
        .filter(|p| *p > 0)
        .ok_or_else(|| format!("Invalid {field}. Use a port between 1 and 65535."))
}

fn resolve(name: &str) -> Result<Vec<IpAddr>, String> {
    if let Ok(address) = name.parse::<IpAddr>() {
        return Ok(vec![address]);
    }
    let hostname = name.to_owned();
    let (send, receive) = mpsc::channel();
    thread::Builder::new()
        .name("vexssh-dns".into())
        .spawn(move || {
            let result = DNS_LOCK
                .try_lock()
                .map_err(|_| "Another DNS lookup is still running.".to_owned())
                .and_then(|_lock| {
                    (hostname.as_str(), 1)
                        .to_socket_addrs()
                        .map(|addresses| {
                            let mut values = Vec::new();
                            for address in addresses {
                                if !values.contains(&address.ip()) {
                                    values.push(address.ip());
                                }
                                if values.len() == 16 {
                                    break;
                                }
                            }
                            values
                        })
                        .map_err(|e| format!("DNS lookup failed: {e}"))
                });
            let _ = send.send(result);
        })
        .map_err(|e| e.to_string())?;
    let addresses = receive
        .recv_timeout(DNS_TIMEOUT)
        .map_err(|_| "DNS lookup timed out.".to_owned())??;
    if addresses.is_empty() {
        return Err("No addresses resolved.".into());
    }
    Ok(addresses)
}

fn connect(addresses: &[IpAddr], port: u16, timeout: Duration) -> Result<TcpStream, io::Error> {
    let started = Instant::now();
    let mut error = io::Error::new(io::ErrorKind::NotFound, "No address available");
    for address in addresses {
        let remaining = timeout.saturating_sub(started.elapsed());
        if remaining.is_zero() {
            return Err(io::Error::new(
                io::ErrorKind::TimedOut,
                "TCP connection timed out",
            ));
        }
        match TcpStream::connect_timeout(
            &SocketAddr::new(*address, port),
            remaining.min(Duration::from_secs(2)),
        ) {
            Ok(stream) => return Ok(stream),
            Err(e) => error = e,
        }
    }
    Err(error)
}

fn scan(addresses: &[IpAddr], start: u16, end: u16) -> Result<Vec<Value>, String> {
    if end < start || end - start >= MAX_PORTS {
        return Err(format!(
            "Scan at most {MAX_PORTS} consecutive ports at a time."
        ));
    }
    let ports: Vec<_> = (start..=end).collect();
    let mut results = Vec::with_capacity(ports.len());
    for batch in ports.chunks(8) {
        thread::scope(|scope| {
            let checks: Vec<_> = batch
                .iter()
                .map(|port| {
                    scope.spawn(move || {
                        let started = Instant::now();
                        let result = connect(addresses, *port, Duration::from_millis(900));
                        let reachable = result.is_ok();
                        json!({"port":port,"reachable":reachable,
                            "elapsedMs":started.elapsed().as_millis() as u64,
                            "detail":result.err().map(|e| e.to_string())})
                    })
                })
                .collect();
            for check in checks {
                results.push(check.join().map_err(|_| "TCP probe stopped.")?);
            }
            Ok::<(), String>(())
        })?;
    }
    Ok(results)
}

fn drain(mut reader: impl Read) -> io::Result<(Vec<u8>, bool)> {
    let mut result = Vec::new();
    let mut chunk = [0; 4096];
    let mut truncated = false;
    loop {
        let size = reader.read(&mut chunk)?;
        if size == 0 {
            return Ok((result, truncated));
        }
        let kept = size.min(65536usize.saturating_sub(result.len()));
        result.extend_from_slice(&chunk[..kept]);
        truncated |= kept != size;
    }
}

fn network_command(mode: &str, target: IpAddr) -> Result<Value, String> {
    let address = target.to_string();
    #[cfg(windows)]
    let (program, args) = if mode == "ping" {
        ("ping.exe", vec!["-n", "4", "-w", "1000", &address])
    } else {
        ("tracert.exe", vec!["-d", "-h", "12", "-w", "800", &address])
    };
    #[cfg(not(windows))]
    let (program, args) = if mode == "ping" {
        ("ping", vec!["-c", "4", &address])
    } else {
        ("traceroute", vec!["-n", "-m", "12", "-w", "1", &address])
    };
    #[cfg(windows)]
    let program = std::path::PathBuf::from(
        std::env::var_os("SystemRoot").ok_or("Windows directory not found.")?,
    )
    .join("System32")
    .join(program);
    let mut command = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let mut child = command
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start {mode}: {e}"))?;
    let stdout = child.stdout.take().ok_or("No command output pipe.")?;
    let stderr = child.stderr.take().ok_or("No command error pipe.")?;
    let started = Instant::now();
    let (status, out, err, timed_out) = thread::scope(|scope| {
        let out = scope.spawn(|| drain(stdout));
        let err = scope.spawn(|| drain(stderr));
        let mut timed_out = false;
        let status = loop {
            match child.try_wait() {
                Ok(Some(status)) => break Ok(status),
                Ok(None) if started.elapsed() >= Duration::from_secs(35) => {
                    timed_out = true;
                    let _ = child.kill();
                    break child.wait();
                }
                Ok(None) => thread::sleep(Duration::from_millis(50)),
                Err(error) => {
                    let _ = child.kill();
                    let _ = child.wait();
                    break Err(error);
                }
            }
        };
        (status, out.join(), err.join(), timed_out)
    });
    let status = status.map_err(|e| e.to_string())?;
    let (out, out_truncated) = out
        .map_err(|_| "Output reader stopped.")?
        .map_err(|e| e.to_string())?;
    let (err, err_truncated) = err
        .map_err(|_| "Error reader stopped.")?
        .map_err(|e| e.to_string())?;
    let output = format!(
        "{}{}",
        String::from_utf8_lossy(&out),
        String::from_utf8_lossy(&err)
    );
    Ok(
        json!({"operation":mode,"address":address,"output":output,"success":status.success(),
        "code":status.code(),"timedOut":timed_out,"truncated":out_truncated || err_truncated}),
    )
}

fn network_probe(payload: &Value) -> Result<Value, String> {
    let mode = required(payload, "operation")?;
    if !["dns", "ping", "trace", "scan"].contains(&mode) {
        return Err("Choose a network tool.".into());
    }
    let target = hostname(required(payload, "host")?)?;
    let started = Instant::now();
    let addresses = resolve(&target)?;
    let lookup_ms = started.elapsed().as_millis() as u64;
    match mode {
        "dns" => Ok(json!({"operation":"dns","addresses":addresses,"lookupMs":lookup_ms})),
        "scan" => Ok(json!({"operation":"scan","addresses":addresses,
            "ports":scan(&addresses, port(payload,"startPort")?, port(payload,"endPort")?)?})),
        _ => network_command(mode, addresses[0]),
    }
}

fn x509_name(name: &X509NameRef) -> String {
    name.entries()
        .map(|entry| {
            format!(
                "{}={}",
                entry.object().nid().short_name().unwrap_or("OID"),
                entry
                    .data()
                    .to_string()
                    .unwrap_or_else(|_| "[unreadable]".into())
            )
        })
        .collect::<Vec<_>>()
        .join(", ")
}

fn describe_certificate(cert: &X509Ref) -> Result<Value, String> {
    let digest = cert
        .digest(MessageDigest::sha256())
        .map_err(|e| e.to_string())?;
    let fingerprint = digest
        .iter()
        .map(|byte| format!("{byte:02X}"))
        .collect::<Vec<_>>()
        .join(":");
    let now = Asn1Time::days_from_now(0).map_err(|e| e.to_string())?;
    let seconds_left = now.diff(cert.not_after()).map_err(|e| e.to_string())?;
    let expires_in = i64::from(seconds_left.days) * 86400 + i64::from(seconds_left.secs);
    let names = cert
        .subject_alt_names()
        .map(|names| {
            names
                .iter()
                .filter_map(|name| {
                    if let Some(value) = name.dnsname() {
                        Some(value.to_owned())
                    } else {
                        let bytes = name.ipaddress()?;
                        if let Ok(octets) = <[u8; 4]>::try_from(bytes) {
                            Some(std::net::Ipv4Addr::from(octets).to_string())
                        } else {
                            <[u8; 16]>::try_from(bytes)
                                .ok()
                                .map(|octets| std::net::Ipv6Addr::from(octets).to_string())
                        }
                    }
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    Ok(
        json!({"subject":x509_name(cert.subject_name()),"issuer":x509_name(cert.issuer_name()),
        "validFrom":cert.not_before().to_string(),"validUntil":cert.not_after().to_string(),
        "secondsRemaining":expires_in,"sha256":fingerprint,"names":names,
        "serial":cert.serial_number().to_bn().and_then(|number| number.to_hex_str()).map(|n| n.to_string()).unwrap_or_default(),
        "pem":String::from_utf8(cert.to_pem().map_err(|e| e.to_string())?).map_err(|e| e.to_string())?}),
    )
}

#[cfg(windows)]
fn add_windows_roots(builder: &mut openssl::ssl::SslConnectorBuilder) -> Result<(), String> {
    let local =
        schannel::cert_store::CertStore::open_local_machine("Root").map_err(|e| e.to_string())?;
    let user =
        schannel::cert_store::CertStore::open_current_user("Root").map_err(|e| e.to_string())?;
    let mut seen = std::collections::HashSet::new();
    for cert in local.certs().chain(user.certs()) {
        if seen.insert(cert.to_der().to_vec()) {
            let Ok(cert) = X509::from_der(cert.to_der()) else {
                continue;
            };
            let _ = builder.cert_store_mut().add_cert(cert);
        }
    }
    Ok(())
}

fn presented_chain(ssl: &openssl::ssl::SslRef) -> Vec<X509> {
    let mut certs = Vec::new();
    if let Some(leaf) = ssl.peer_certificate() {
        certs.push(leaf);
    }
    if let Some(chain) = ssl.peer_cert_chain() {
        for cert in chain {
            if !certs.iter().any(|existing| existing.as_ref() == cert) {
                certs.push(cert.to_owned());
            }
        }
    }
    certs
}

fn inspect_tls(
    target: &str,
    stream: TcpStream,
    mut builder: openssl::ssl::SslConnectorBuilder,
) -> Result<Value, String> {
    // Verification errors are retained and the handshake stops; inspection never sends application data.
    let observed = Arc::new(Mutex::new(Vec::<X509>::new()));
    let callback_chain = observed.clone();
    builder.set_verify_callback(SslVerifyMode::PEER, move |valid, ctx| {
        if let (Ok(mut seen), Some(chain)) = (callback_chain.lock(), ctx.chain()) {
            *seen = chain.iter().map(X509Ref::to_owned).collect();
        }
        valid
    });
    let result = builder.build().connect(
        target,
        TlsProbe {
            stream,
            started: Instant::now(),
        },
    );
    let (mut certs, validated, validation, protocol) = match result {
        Ok(stream) => {
            let ssl = stream.ssl();
            let outcome = ssl.verify_result();
            (
                presented_chain(ssl),
                outcome == openssl::x509::X509VerifyResult::OK,
                outcome.error_string().to_owned(),
                Some(ssl.version_str().to_owned()),
            )
        }
        Err(HandshakeError::Failure(failed)) => {
            let ssl = failed.ssl();
            let verification = ssl.verify_result();
            let validation = if verification == openssl::x509::X509VerifyResult::OK {
                format!("TLS handshake failed: {}", failed.error())
            } else {
                verification.error_string().to_owned()
            };
            (presented_chain(ssl), false, validation, None)
        }
        Err(HandshakeError::WouldBlock(_)) => return Err("TLS inspection timed out.".into()),
        Err(error) => return Err(format!("TLS inspection failed: {error}")),
    };
    let mut source = "presented";
    let seen = observed
        .lock()
        .map_err(|_| "Certificate inspection stopped.")?;
    if certs.is_empty() || (!validated && seen.len() > certs.len()) {
        certs = seen.clone();
        source = "verification";
    }
    if certs.is_empty() {
        return Err(validation);
    }
    let certificates = certs
        .iter()
        .map(|cert| describe_certificate(cert))
        .collect::<Result<Vec<_>, _>>()?;
    Ok(json!({"certificates":certificates,"validated":validated,
        "validation":validation,"protocol":protocol,"chainSource":source}))
}

fn certificate_inspect(payload: &Value) -> Result<Value, String> {
    let target = hostname(required(payload, "host")?)?;
    let server_name = payload["serverName"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .map(hostname)
        .transpose()?
        .unwrap_or_else(|| target.clone());
    let addresses = resolve(&target)?;
    let stream = connect(&addresses, port(payload, "port")?, CONNECT_TIMEOUT)
        .map_err(|e| format!("TCP connection failed: {e}"))?;
    let mut builder = SslConnector::builder(SslMethod::tls()).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    add_windows_roots(&mut builder)?;
    inspect_tls(&server_name, stream, builder)
}

fn api_headers(payload: &Value) -> Result<HeaderMap, String> {
    let mut result = HeaderMap::new();
    let Some(lines) = payload["headers"].as_str() else {
        return Ok(result);
    };
    if lines.len() > 32768 {
        return Err("Request headers exceed 32 KiB.".into());
    }
    for line in lines.lines().filter(|line| !line.trim().is_empty()) {
        let (name, value) = line
            .split_once(':')
            .ok_or("Use one Header-Name: value per line.")?;
        let name =
            HeaderName::from_bytes(name.trim().as_bytes()).map_err(|_| "Invalid header name.")?;
        if [
            "host",
            "content-length",
            "transfer-encoding",
            "connection",
            "upgrade",
            "proxy-authorization",
        ]
        .contains(&name.as_str())
        {
            return Err(format!("The {name} header is managed by the HTTP client."));
        }
        let value = HeaderValue::from_str(value.trim()).map_err(|_| "Invalid header value.")?;
        result.append(name, value);
        if result.len() > 32 {
            return Err("Use at most 32 request headers.".into());
        }
    }
    Ok(result)
}

fn api_request(payload: &Value) -> Result<Value, String> {
    let raw_url = required(payload, "url")?;
    let scheme = raw_url.trim().split_once("://").map(|(scheme, _)| scheme);
    if !scheme.is_some_and(|scheme| {
        scheme.eq_ignore_ascii_case("http") || scheme.eq_ignore_ascii_case("https")
    }) {
        return Err("Enter an HTTP or HTTPS URL with its scheme.".into());
    }
    let url = Url::parse(raw_url.trim()).map_err(|_| "Enter a valid HTTP or HTTPS URL.")?;
    if raw_url.len() > 8192
        || !["http", "https"].contains(&url.scheme())
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Use an HTTP or HTTPS URL without embedded credentials.".into());
    }
    let method = required(payload, "method")?;
    if !["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"].contains(&method) {
        return Err("Unsupported HTTP method.".into());
    }
    let method = Method::from_bytes(method.as_bytes()).map_err(|_| "Invalid HTTP method.")?;
    let headers = api_headers(payload)?;
    let body = payload["body"].as_str().unwrap_or_default();
    if body.len() > MAX_BODY {
        return Err("Request body exceeds 1 MiB.".into());
    }
    if !body.is_empty() && [Method::GET, Method::HEAD].contains(&method) {
        return Err("GET and HEAD requests cannot have a body in this client.".into());
    }
    let mut builder = Client::builder()
        .timeout(Duration::from_secs(20))
        .connect_timeout(CONNECT_TIMEOUT)
        .redirect(Policy::none());
    if payload["systemProxy"].as_bool() != Some(true) {
        builder = builder.no_proxy();
    }
    let client = builder.build().map_err(|e| e.without_url().to_string())?;
    let started = Instant::now();
    let mut request = client.request(method, url).headers(headers);
    if !body.is_empty() {
        request = request.body(body.to_owned());
    }
    let mut response = request.send().map_err(|e| e.without_url().to_string())?;
    let status = response.status();
    let headers: Vec<_> = response
        .headers()
        .iter()
        .map(|(name, value)| {
            (
                name.as_str().to_owned(),
                String::from_utf8_lossy(value.as_bytes()).into_owned(),
            )
        })
        .collect();
    let mut bytes = Vec::new();
    response
        .by_ref()
        .take((MAX_BODY + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|_| "Could not read the HTTP response.")?;
    let truncated = bytes.len() > MAX_BODY;
    bytes.truncate(MAX_BODY);
    let (encoding, body) = match String::from_utf8(bytes) {
        Ok(text) => ("text", text),
        Err(error) => {
            use base64::{engine::general_purpose::STANDARD, Engine};
            ("base64", STANDARD.encode(error.into_bytes()))
        }
    };
    Ok(
        json!({"status":status.as_u16(),"reason":status.canonical_reason().unwrap_or_default(),
        "elapsedMs":started.elapsed().as_millis() as u64,"headers":headers,
        "body":body,"encoding":encoding,"truncated":truncated}),
    )
}
