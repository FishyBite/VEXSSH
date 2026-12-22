use super::*;
use openssl::{
    bn::BigNum,
    pkey::{PKey, Private},
    rsa::Rsa,
    ssl::SslAcceptor,
    x509::{extension::SubjectAlternativeName, X509NameBuilder},
};
use std::net::TcpListener;

#[test]
fn rejects_invalid_hosts_ports_and_methods() {
    for host in [
        "-w",
        "localhost & whoami",
        "https://localhost/",
        "a..b",
        "127.0.0.1:42",
        " ",
    ] {
        assert!(hostname(host).is_err(), "{host}");
    }
    assert_eq!(hostname("[::1]").unwrap(), "::1");
    assert_eq!(hostname(" localhost ").unwrap(), "localhost");
    assert!(network_probe(
        &json!({"host":"127.0.0.1","operation":"scan","startPort":1,"endPort":65})
    )
    .is_err());
    assert!(network_probe(
        &json!({"host":"127.0.0.1","operation":"scan","startPort":65536,"endPort":65536})
    )
    .is_err());
    assert!(api_request(&json!({"url":"file:///C:/Windows","method":"GET"})).is_err());
    assert!(api_request(&json!({"url":"https://secret:secret@localhost","method":"GET"})).is_err());
    assert!(api_request(&json!({"url":"https://localhost","method":"CONNECT"})).is_err());
    assert!(api_request(
        &json!({"url":"https://localhost","method":"POST","headers":"Host: redirected.example"})
    )
    .is_err());
    assert!(
        api_request(&json!({"url":"https://localhost","method":"GET","body":"content"})).is_err()
    );
}

#[test]
fn probes_dns_and_tcp_against_loopback() {
    let dns = network_probe(&json!({"host":"localhost","operation":"dns"})).unwrap();
    assert!(dns["addresses"].as_array().unwrap().iter().any(|ip| ip
        .as_str()
        .unwrap()
        .parse::<IpAddr>()
        .unwrap()
        .is_loopback()));
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let local_port = listener.local_addr().unwrap().port();
    let payload =
        json!({"host":"127.0.0.1","operation":"scan","startPort":local_port,"endPort":local_port});
    assert_eq!(
        network_probe(&payload).unwrap()["ports"][0]["reachable"],
        true
    );
    drop(listener);
    assert_eq!(
        network_probe(&payload).unwrap()["ports"][0]["reachable"],
        false
    );
}

#[test]
#[cfg(windows)]
fn ping_and_traceroute_use_local_windows_tools() {
    let address = "127.0.0.1".parse().unwrap();
    let ping = network_command("ping", address).unwrap();
    assert_eq!(ping["success"], true);
    assert!(ping["output"].as_str().unwrap().contains("127.0.0.1"));
    let trace = network_command("trace", address).unwrap();
    assert_eq!(trace["timedOut"], false);
    assert!(trace["output"].as_str().unwrap().contains("127.0.0.1"));
}

fn local_certificate() -> (PKey<Private>, X509) {
    let key = PKey::from_rsa(Rsa::generate(2048).unwrap()).unwrap();
    let mut name = X509NameBuilder::new().unwrap();
    name.append_entry_by_text("CN", "localhost").unwrap();
    let name = name.build();
    let mut cert = X509::builder().unwrap();
    cert.set_version(2).unwrap();
    let serial = BigNum::from_u32(41).unwrap().to_asn1_integer().unwrap();
    cert.set_serial_number(&serial).unwrap();
    cert.set_subject_name(&name).unwrap();
    cert.set_issuer_name(&name).unwrap();
    cert.set_pubkey(&key).unwrap();
    cert.set_not_before(&Asn1Time::days_from_now(0).unwrap())
        .unwrap();
    cert.set_not_after(&Asn1Time::days_from_now(2).unwrap())
        .unwrap();
    let san = SubjectAlternativeName::new()
        .dns("localhost")
        .build(&cert.x509v3_context(None, None))
        .unwrap();
    cert.append_extension(san).unwrap();
    cert.sign(&key, MessageDigest::sha256()).unwrap();
    (key, cert.build())
}

fn local_tls_inspection(cert: &X509, key: &PKey<Private>, trust: bool, host: &str) -> Value {
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let endpoint = listener.local_addr().unwrap();
    let mut acceptor = SslAcceptor::mozilla_intermediate(SslMethod::tls()).unwrap();
    acceptor.set_private_key(key).unwrap();
    acceptor.set_certificate(cert).unwrap();
    let acceptor = acceptor.build();
    let server = thread::spawn(move || {
        let stream = listener.accept().unwrap().0;
        stream.set_read_timeout(Some(CONNECT_TIMEOUT)).unwrap();
        stream.set_write_timeout(Some(CONNECT_TIMEOUT)).unwrap();
        let _ = acceptor.accept(stream);
    });
    let mut builder = SslConnector::builder(SslMethod::tls()).unwrap();
    if trust {
        builder.cert_store_mut().add_cert(cert.clone()).unwrap();
    }
    let response = inspect_tls(host, TcpStream::connect(endpoint).unwrap(), builder).unwrap();
    server.join().unwrap();
    response
}

#[test]
fn certificate_metadata_for_valid_untrusted_and_mismatched_tls() {
    let (key, cert) = local_certificate();
    let valid = local_tls_inspection(&cert, &key, true, "localhost");
    assert_eq!(valid["validated"], true);
    let details = &valid["certificates"][0];
    assert_eq!(details["subject"], "CN=localhost");
    assert_eq!(details["names"], json!(["localhost"]));
    assert_eq!(details["serial"], "29");
    assert_eq!(details["sha256"].as_str().unwrap().len(), 95);
    assert!(details["secondsRemaining"].as_i64().unwrap() > 86000);
    let not_trusted = local_tls_inspection(&cert, &key, false, "localhost");
    assert_eq!(not_trusted["validated"], false);
    assert_eq!(not_trusted["certificates"][0]["sha256"], details["sha256"]);
    let wrong_host = local_tls_inspection(&cert, &key, true, "wrong.example.invalid");
    assert_eq!(wrong_host["validated"], false);
    assert_eq!(wrong_host["certificates"][0]["sha256"], details["sha256"]);
}

fn http_fixture(response: Vec<u8>, payload: Value) -> (Value, String) {
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let endpoint = listener.local_addr().unwrap();
    let server = thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        stream.set_read_timeout(Some(CONNECT_TIMEOUT)).unwrap();
        stream.set_write_timeout(Some(CONNECT_TIMEOUT)).unwrap();
        let mut request = Vec::new();
        loop {
            let mut byte = [0; 1];
            if stream.read(&mut byte).unwrap() == 0 {
                break;
            }
            request.push(byte[0]);
            if request.ends_with(b"\r\n\r\n") {
                let length = String::from_utf8_lossy(&request)
                    .lines()
                    .find_map(|line| {
                        line.to_ascii_lowercase()
                            .strip_prefix("content-length:")
                            .and_then(|value| value.trim().parse::<usize>().ok())
                    })
                    .unwrap_or_default();
                let mut body = vec![0; length];
                stream.read_exact(&mut body).unwrap();
                request.extend(body);
                break;
            }
        }
        let _ = stream.write_all(&response);
        String::from_utf8(request).unwrap()
    });
    let mut payload = payload;
    payload["url"] = Value::String(format!("http://{endpoint}/test"));
    let value = api_request(&payload).unwrap();
    (value, server.join().unwrap())
}

#[test]
fn api_sends_request_body_and_returns_status_and_headers() {
    let response = b"HTTP/1.1 201 Created\r\nContent-Length: 7\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n{\"x\":1}".to_vec();
    let (result, received) = http_fixture(
        response,
        json!({
            "method":"POST","headers":"Content-Type: application/json\nX-Test: value","body":"{\"a\":2}"
        }),
    );
    assert_eq!(result["status"], 201);
    assert_eq!(result["body"], "{\"x\":1}");
    assert_eq!(result["encoding"], "text");
    assert!(received.starts_with("POST /test HTTP/1.1"));
    assert!(received.to_ascii_lowercase().contains("x-test: value"));
    assert!(received.ends_with("{\"a\":2}"));
}

#[test]
fn api_reports_redirects_and_caps_large_or_binary_responses() {
    let (redirected, _) = http_fixture(
        b"HTTP/1.1 302 Found\r\nLocation: http://127.0.0.1:1/other\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_vec(),
        json!({"method":"GET"}),
    );
    assert_eq!(redirected["status"], 302);
    let (binary, _) = http_fixture(
        b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\n\xff\xff".to_vec(),
        json!({"method":"GET"}),
    );
    assert_eq!(binary["encoding"], "base64");
    assert_eq!(binary["body"], "//8=");
    let mut oversized = format!(
        "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        MAX_BODY + 1
    )
    .into_bytes();
    oversized.extend(vec![b'a'; MAX_BODY + 1]);
    let (result, _) = http_fixture(oversized, json!({"method":"GET"}));
    assert_eq!(result["truncated"], true);
    assert_eq!(result["body"].as_str().unwrap().len(), MAX_BODY);
}
