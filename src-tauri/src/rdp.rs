use serde_json::Value;
use std::net::{Ipv4Addr, Ipv6Addr};

fn validated_host(host: &str) -> Result<String, String> {
    let invalid = "Enter a hostname or IP address, and specify the port separately.";
    if host.contains(':') {
        let ip = host
            .strip_prefix('[')
            .and_then(|s| s.strip_suffix(']'))
            .unwrap_or(host);
        let (address, zone) = ip
            .split_once('%')
            .map_or((ip, None), |(ip, zone)| (ip, Some(zone)));
        let address: Ipv6Addr = address.parse().map_err(|_| invalid)?;
        return match zone {
            Some(zone) => {
                let index = zone.parse::<u32>().map_err(|_| invalid)?;
                Ok(format!("{address}%{index}"))
            }
            None => Ok(address.to_string()),
        };
    }
    if let Ok(ip) = host.parse::<Ipv4Addr>() {
        return Ok(ip.to_string());
    }
    let dns = host.strip_suffix('.').unwrap_or(host);
    let valid_label = |label: &str| {
        !label.is_empty()
            && label.len() <= 63
            && !label.starts_with('-')
            && !label.ends_with('-')
            && label
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-')
    };
    if dns.len() > 253 || !dns.split('.').all(valid_label) {
        return Err(invalid.into());
    }
    Ok(host.into())
}

pub(super) fn endpoint(payload: &Value) -> Result<(String, u16), String> {
    let host = validated_host(crate::required(payload, "hostname")?)?;
    let port = payload["port"]
        .as_u64()
        .and_then(|p| u16::try_from(p).ok())
        .filter(|&p| p > 0)
        .ok_or("Enter a port from 1 to 65535.")?;
    Ok((host, port))
}

#[cfg(windows)]
mod native {
    use super::*;
    use serde_json::json;
    use std::{
        collections::HashMap,
        ffi::c_void,
        ptr,
        sync::{mpsc, Arc, Mutex, OnceLock},
    };
    use tauri::Manager;
    use uuid::Uuid;
    use windows::Win32::Foundation::{RECT, SIZE};

    extern "C" {
        fn vex_rdp_surface_open(
            parent: *mut c_void,
            surface: *mut *mut c_void,
            host: *mut *mut c_void,
        ) -> i32;
        fn vex_rdp_surface_present(
            surface: *mut c_void,
            bounds: RECT,
            toolbar: *const RECT,
            size: *mut SIZE,
        ) -> i32;
        fn vex_rdp_surface_hide(surface: *mut c_void);
        fn vex_rdp_surface_close(surface: *mut c_void);
        fn vex_rdp_worker_open(
            host: *mut c_void,
            server: *const u16,
            port: i32,
            clipboard: i32,
            drive: u16,
            clipboard_enabled: *mut i32,
            worker: *mut *mut c_void,
        ) -> i32;
        fn vex_rdp_worker_present(worker: *mut c_void, width: i32, height: i32) -> i32;
        fn vex_rdp_worker_control(worker: *mut c_void, action: i32) -> i32;
        fn vex_rdp_worker_hide(worker: *mut c_void) -> i32;
        fn vex_rdp_worker_status(
            worker: *mut c_void,
            state: *mut i16,
            reason: *mut i32,
            logged_in: *mut i32,
            description: *mut u16,
            capacity: u32,
        ) -> i32;
        fn vex_rdp_worker_close(worker: *mut c_void);
    }

    // These handles cross pool threads, but the native surface is only accessed on
    // the shell STA. Each worker pipe is serialized independently of other tabs.
    #[derive(Default)]
    struct Session {
        surface: usize,
        worker: usize,
        clipboard_enabled: bool,
    }
    type Shared = Arc<Mutex<Session>>;
    fn sessions() -> &'static Mutex<HashMap<Uuid, Shared>> {
        static MAP: OnceLock<Mutex<HashMap<Uuid, Shared>>> = OnceLock::new();
        MAP.get_or_init(Default::default)
    }

    fn check(result: i32, operation: &str) -> Result<(), String> {
        if result >= 0 {
            return Ok(());
        }
        if result as u32 == 0x80040154 {
            return Err(
                "The Microsoft Remote Desktop ActiveX client is not installed on this PC.".into(),
            );
        }
        let error = windows::core::Error::from_hresult(windows::core::HRESULT(result));
        Err(format!(
            "Could not {operation}: {} (0x{result:08X}).",
            error.message()
        ))
    }

    fn ui<T: Send + 'static>(
        app: &tauri::AppHandle,
        task: impl FnOnce() -> T + Send + 'static,
    ) -> Result<T, String> {
        let (tx, rx) = mpsc::channel();
        app.run_on_main_thread(move || {
            let _ = tx.send(task());
        })
        .map_err(|e| e.to_string())?;
        rx.recv()
            .map_err(|_| "The workspace window has closed.".into())
    }

    fn viewport(rect: &Value) -> Result<RECT, String> {
        let coordinate = |key: &str| {
            rect[key]
                .as_i64()
                .and_then(|n| i32::try_from(n).ok())
                .ok_or_else(|| format!("Invalid Remote Desktop viewport {key}."))
        };
        let left = coordinate("x")?;
        let top = coordinate("y")?;
        Ok(RECT {
            left,
            top,
            right: left.saturating_add(coordinate("width")?),
            bottom: top.saturating_add(coordinate("height")?),
        })
    }

    fn unregister(id: Uuid, session: &Shared) {
        let mut map = sessions().lock().unwrap_or_else(|e| e.into_inner());
        if map
            .get(&id)
            .is_some_and(|entry| Arc::ptr_eq(entry, session))
        {
            map.remove(&id);
        }
    }

    fn open(app: &tauri::AppHandle, id: Uuid, payload: &Value) -> Result<Value, String> {
        let (server, port) = endpoint(payload)?;
        let clipboard = match payload.get("redirectClipboard") {
            None => -1,
            Some(value) => i32::from(value.as_bool().ok_or("Invalid clipboard setting.")?),
        };
        let drive = match payload.get("sharedDrive") {
            None | Some(Value::Null) => 0u16,
            Some(value) => {
                let letter = value.as_str().ok_or("Invalid shared drive.")?.as_bytes();
                if letter.len() != 1 || !letter[0].is_ascii_uppercase() {
                    return Err("Choose one Windows drive letter.".into());
                }
                u16::from(letter[0])
            }
        };
        let shell = app.clone();
        let session = Arc::new(Mutex::new(Session::default()));
        let mut state = session.lock().map_err(|e| e.to_string())?;
        {
            let mut map = sessions().lock().map_err(|e| e.to_string())?;
            if map.contains_key(&id) {
                return Err("This Remote Desktop tab already exists.".into());
            }
            map.insert(id, session.clone());
        }
        let result = (|| {
            let (surface, host) = ui(app, move || {
                let window = shell
                    .get_webview_window("main")
                    .ok_or("The workspace window has closed.")?;
                let parent = window.hwnd().map_err(|e| e.to_string())?;
                let (mut surface, mut host) = (ptr::null_mut(), ptr::null_mut());
                check(
                    unsafe { vex_rdp_surface_open(parent.0, &mut surface, &mut host) },
                    "create the Remote Desktop viewport",
                )?;
                Ok::<_, String>((surface as usize, host as usize))
            })??;
            state.surface = surface;
            let server = server.encode_utf16().chain(Some(0)).collect::<Vec<_>>();
            let mut worker = ptr::null_mut();
            let mut clipboard_enabled = 0;
            check(
                unsafe {
                    vex_rdp_worker_open(
                        host as *mut _,
                        server.as_ptr(),
                        i32::from(port),
                        clipboard,
                        drive,
                        &mut clipboard_enabled,
                        &mut worker,
                    )
                },
                "open the Windows Remote Desktop client",
            )?;
            state.worker = worker as usize;
            state.clipboard_enabled = clipboard_enabled != 0;
            Ok(Value::Null)
        })();
        if result.is_err() {
            let surface = std::mem::take(&mut state.surface);
            if surface != 0 {
                let _ = ui(app, move || unsafe {
                    vex_rdp_surface_close(surface as *mut _)
                });
            }
            unregister(id, &session);
        }
        result
    }

    fn close(app: &tauri::AppHandle, id: Uuid, session: Shared) -> Result<(), String> {
        let mut state = session.lock().map_err(|e| e.to_string())?;
        let surface = state.surface;
        if state.worker != 0 {
            // Destroy the cross-process child before changing its shell-owned parent.
            // Hiding that parent can synchronously dispatch messages to a stalled control.
            unsafe { vex_rdp_worker_close(state.worker as *mut _) };
            state.worker = 0;
        }
        let cleanup = if surface != 0 {
            state.surface = 0;
            ui(app, move || unsafe {
                vex_rdp_surface_close(surface as *mut _)
            })
        } else {
            Ok(())
        };
        unregister(id, &session);
        cleanup
    }

    fn all() -> Vec<(Uuid, Shared)> {
        sessions()
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .iter()
            .map(|(id, s)| (*id, s.clone()))
            .collect()
    }

    pub(crate) fn dispatch(
        app: &tauri::AppHandle,
        action: &str,
        payload: Value,
    ) -> Result<Value, String> {
        if action == "rdp_close_all" {
            for (id, session) in all() {
                close(app, id, session)?;
            }
            return Ok(Value::Null);
        }
        if action == "rdp_drives" {
            let mask = unsafe { windows::Win32::Storage::FileSystem::GetLogicalDrives() };
            return Ok(json!((b'A'..=b'Z')
                .filter(|c| mask & (1u32 << (c - b'A')) != 0)
                .map(|c| char::from(c).to_string())
                .collect::<Vec<_>>()));
        }
        let id = Uuid::parse_str(crate::required(&payload, "id")?)
            .map_err(|_| "Invalid Remote Desktop tab ID.")?;
        if action == "rdp_open" {
            return open(app, id, &payload);
        }
        let found = sessions()
            .lock()
            .map_err(|e| e.to_string())?
            .get(&id)
            .cloned();
        if action == "rdp_close" {
            if let Some(session) = found {
                close(app, id, session)?;
            }
            return Ok(Value::Null);
        }
        if action == "rdp_hide" && found.is_none() {
            return Ok(Value::Null);
        }
        let session = found.ok_or("This Remote Desktop tab has closed.")?;
        let state = session.lock().map_err(|e| e.to_string())?;
        let surface = state.surface;
        let worker = state.worker as *mut c_void;
        if surface == 0 || worker.is_null() {
            return Err("This Remote Desktop tab has closed.".into());
        }
        match action {
            "rdp_control" => {
                let code = match crate::required(&payload, "control")? {
                    "ctrlAltDel" => 0,
                    "fit" => 1,
                    "native" => 2,
                    _ => return Err("Unknown Remote Desktop control.".into()),
                };
                check(
                    unsafe { vex_rdp_worker_control(worker, code) },
                    "apply the Remote Desktop control",
                )?;
            }
            "rdp_present" => {
                let bounds = viewport(&payload)?;
                let toolbar = payload
                    .get("toolbar")
                    .filter(|v| !v.is_null())
                    .map(viewport)
                    .transpose()?;
                let size = ui(app, move || {
                    let mut size = SIZE::default();
                    check(
                        unsafe {
                            vex_rdp_surface_present(
                                surface as *mut _,
                                bounds,
                                toolbar.as_ref().map_or(ptr::null(), ptr::from_ref),
                                &mut size,
                            )
                        },
                        "show the Remote Desktop viewport",
                    )?;
                    Ok::<_, String>(size)
                })??;
                if size.cx <= 0 || size.cy <= 0 {
                    check(
                        unsafe { vex_rdp_worker_hide(worker) },
                        "hide the Remote Desktop session",
                    )?;
                } else if let Err(error) = check(
                    unsafe { vex_rdp_worker_present(worker, size.cx, size.cy) },
                    "show the Remote Desktop session",
                ) {
                    ui(app, move || unsafe {
                        vex_rdp_surface_hide(surface as *mut _)
                    })?;
                    return Err(error);
                }
            }
            "rdp_hide" => {
                ui(app, move || unsafe {
                    vex_rdp_surface_hide(surface as *mut _)
                })?;
                check(
                    unsafe { vex_rdp_worker_hide(worker) },
                    "hide the Remote Desktop session",
                )?;
            }
            "rdp_status" => {
                let (mut status, mut reason, mut logged_in) = (0, 0, 0);
                let mut text = [0_u16; 4096];
                check(
                    unsafe {
                        vex_rdp_worker_status(
                            worker,
                            &mut status,
                            &mut reason,
                            &mut logged_in,
                            text.as_mut_ptr(),
                            text.len() as u32,
                        )
                    },
                    "read the session status",
                )?;
                let name = match status {
                    0 => "disconnected",
                    1 => "connected",
                    _ => "connecting",
                };
                let mut result = json!({"state":name,"reason":reason,"loggedIn":status==1 && logged_in!=0,"redirectClipboard":state.clipboard_enabled});
                if status == 0 && text[0] != 0 {
                    let n = text.iter().position(|c| *c == 0).unwrap_or(text.len());
                    result["description"] = String::from_utf16_lossy(&text[..n]).trim().into();
                }
                return Ok(result);
            }
            _ => return Err("Unknown Remote Desktop action.".into()),
        }
        Ok(Value::Null)
    }

    pub(crate) fn close_all(app: &tauri::AppHandle) {
        // Do not include tabs opened by the next page while cleanup is in flight.
        for (id, session) in all() {
            let app = app.clone();
            tauri::async_runtime::spawn_blocking(move || close(&app, id, session));
        }
    }
}

#[cfg(windows)]
pub(super) use native::{close_all, dispatch};

#[cfg(not(windows))]
pub(super) fn dispatch(_: &tauri::AppHandle, action: &str, _: Value) -> Result<Value, String> {
    if action == "rdp_close_all" {
        Ok(Value::Null)
    } else {
        Err("Embedded Remote Desktop is available on Windows.".into())
    }
}

#[cfg(not(windows))]
pub(super) fn close_all(_: &tauri::AppHandle) {}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn accepts_dns_ipv4_and_ipv6() {
        for (host, expected) in [
            ("server-1.test", "server-1.test"),
            ("192.0.2.1", "192.0.2.1"),
            ("2001:db8::4", "2001:db8::4"),
            ("[fe80::2%12]", "fe80::2%12"),
        ] {
            assert_eq!(
                endpoint(&json!({"hostname":host,"port":3390})).unwrap(),
                (expected.into(), 3390)
            );
        }
    }

    #[test]
    fn rejects_paths_and_invalid_ports() {
        for host in [
            "",
            "/edit",
            "server /admin",
            "server:123",
            "user@host",
            "rdp://server",
            "-option",
            "host/../file",
            "host\r\n",
            "[::1]:4444",
            "[::1%bad]",
        ] {
            assert!(endpoint(&json!({"hostname":host,"port":3389})).is_err());
        }
        for port in [json!(0), json!(65536), json!("3389"), json!(1.5)] {
            assert!(endpoint(&json!({"hostname":"server","port":port})).is_err());
        }
    }
}
