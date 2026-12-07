//! The ssh2 wrapper can request forwarding, but libssh2 delivers incoming agent
//! channels via its C callback. All channel I/O stays on the terminal worker.
use libssh2_sys as raw;
use ssh2::Session;
use std::{
    ffi::c_void,
    io::{self, Read, Write},
    sync::Mutex,
};

const AUTHAGENT: i32 = 7;
const EAGAIN: isize = -37;
const MAX_CHANNELS: usize = 16;
const MAX_PACKET: usize = 256 * 1024;

extern "C" {
    fn libssh2_session_callback_set2(
        session: *mut raw::LIBSSH2_SESSION,
        kind: i32,
        callback: Option<unsafe extern "C" fn()>,
    ) -> Option<unsafe extern "C" fn()>;
}

#[derive(Default)]
struct Incoming {
    channels: Vec<usize>,
    overloaded: bool,
}

unsafe extern "C" fn accept(
    _: *mut raw::LIBSSH2_SESSION,
    channel: *mut raw::LIBSSH2_CHANNEL,
    context: *mut *mut c_void,
) {
    // The session owns all channels. The boxed queue is installed after auth
    // and unset, under the session lock, before its allocation is released.
    let queue = unsafe { &*((*context).cast::<Mutex<Incoming>>()) };
    let mut incoming = queue.lock().unwrap_or_else(|e| e.into_inner());
    if incoming.channels.len() >= MAX_CHANNELS {
        incoming.overloaded = true;
    } else {
        incoming.channels.push(channel as usize);
    }
}

#[cfg(windows)]
type AgentSocket = std::fs::File;
#[cfg(unix)]
type AgentSocket = std::os::unix::net::UnixStream;

#[cfg(windows)]
fn local_agent() -> io::Result<AgentSocket> {
    use std::os::windows::io::AsRawHandle;
    #[link(name = "kernel32")]
    extern "system" {
        fn SetNamedPipeHandleState(
            pipe: *mut c_void,
            mode: *const u32,
            count: *const u32,
            timeout: *const u32,
        ) -> i32;
    }
    let path =
        std::env::var_os("SSH_AUTH_SOCK").unwrap_or_else(|| r"\\.\pipe\openssh-ssh-agent".into());
    if !path
        .to_string_lossy()
        .to_ascii_lowercase()
        .starts_with(r"\\.\pipe\")
    {
        return Err(io::Error::other(
            "SSH_AUTH_SOCK must name a local Windows agent pipe",
        ));
    }
    let file = std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .open(path)?;
    // PIPE_NOWAIT | PIPE_READMODE_BYTE keeps disk/agent waits off the terminal.
    if unsafe {
        SetNamedPipeHandleState(file.as_raw_handle(), &1, std::ptr::null(), std::ptr::null())
    } == 0
    {
        return Err(io::Error::last_os_error());
    }
    Ok(file)
}
#[cfg(unix)]
fn local_agent() -> io::Result<AgentSocket> {
    let path = std::env::var_os("SSH_AUTH_SOCK")
        .ok_or_else(|| io::Error::other("SSH_AUTH_SOCK is not set"))?;
    let socket = AgentSocket::connect(path)?;
    socket.set_nonblocking(true)?;
    Ok(socket)
}

fn frame_len(bytes: &[u8]) -> io::Result<Option<usize>> {
    let Some(header) = bytes.get(..4) else {
        return Ok(None);
    };
    let len = u32::from_be_bytes(header.try_into().unwrap()) as usize;
    if !(1..=MAX_PACKET).contains(&len) {
        return Err(io::Error::other("Invalid agent packet size"));
    }
    Ok((bytes.len() >= len + 4).then_some(len + 4))
}

fn permitted(packet: &[u8]) -> bool {
    // Permit listing identities, signing, and OpenSSH session binding. Never
    // forward key management, arbitrary extensions, or provider loading.
    match packet.first() {
        Some(11) => packet.len() == 1,
        Some(13) => true,
        Some(27) => {
            packet.get(1..5) == Some(&[0, 0, 0, 24])
                && packet.get(5..29) == Some(b"session-bind@openssh.com")
        }
        _ => false,
    }
}

struct Relay {
    channel: usize,
    agent: Option<AgentSocket>,
    input: Vec<u8>,
    request: Option<Vec<u8>>,
    reply: Vec<u8>,
    offset: usize,
    replying: bool,
}

impl Relay {
    fn new(channel: usize) -> Self {
        Self {
            channel,
            agent: local_agent().ok(),
            input: Vec::new(),
            request: None,
            reply: Vec::new(),
            offset: 0,
            replying: false,
        }
    }
    // Caller holds Session::raw() for the entire operation. The callback only
    // queues arriving channels; it never calls back into libssh2.
    unsafe fn tick(&mut self) -> io::Result<()> {
        let channel = self.channel as *mut raw::LIBSSH2_CHANNEL;
        if self.agent.is_none() {
            return Err(io::Error::other("Agent disconnected"));
        }
        let mut buf = [0u8; 8192];
        if self.request.is_none() && !self.replying {
            if frame_len(&self.input)?.is_none() {
                let n = unsafe {
                    raw::libssh2_channel_read_ex(channel, 0, buf.as_mut_ptr().cast(), buf.len())
                };
                if n == EAGAIN {
                    return Ok(());
                }
                if n <= 0 {
                    return Err(io::Error::other("Agent channel closed"));
                }
                self.input.extend_from_slice(&buf[..n as usize]);
            }
            if let Some(len) = frame_len(&self.input)? {
                let packet: Vec<_> = self.input.drain(..len).collect();
                self.offset = 0;
                if permitted(&packet[4..]) {
                    self.request = Some(packet);
                } else {
                    self.reply = vec![0, 0, 0, 1, 5];
                    self.replying = true;
                }
            }
        }
        if let Some(request) = self.request.as_ref() {
            let socket = self.agent.as_mut().unwrap();
            if self.offset < request.len() {
                self.offset += nonblocking(socket.write(&request[self.offset..]))?;
                if self.offset < request.len() {
                    return Ok(());
                }
            }
            let n = nonblocking(socket.read(&mut buf))?;
            if n == 0 {
                return Ok(());
            }
            self.reply.extend_from_slice(&buf[..n]);
            if frame_len(&self.reply)?.is_some() {
                self.request = None;
                self.offset = 0;
                self.replying = true;
            }
        }
        if self.replying {
            let part = &self.reply[self.offset..];
            let n = unsafe {
                raw::libssh2_channel_write_ex(channel, 0, part.as_ptr().cast(), part.len())
            };
            if n == EAGAIN {
                return Ok(());
            }
            if n < 0 {
                return Err(io::Error::other("Agent channel write failed"));
            }
            self.offset += n as usize;
            if self.offset == self.reply.len() {
                self.reply.clear();
                self.offset = 0;
                self.replying = false;
            }
        }
        Ok(())
    }
}

fn nonblocking(result: io::Result<usize>) -> io::Result<usize> {
    match result {
        Err(e)
            if e.kind() == io::ErrorKind::WouldBlock
                || cfg!(windows) && e.raw_os_error() == Some(232) =>
        {
            Ok(0)
        }
        Ok(0) if cfg!(unix) => Err(io::Error::other("Local agent closed")),
        value => value,
    }
}

pub struct Forwarding {
    session: Session,
    incoming: Box<Mutex<Incoming>>,
    relays: Vec<Relay>,
}

impl Forwarding {
    pub fn enable(session: &Session, channel: &mut ssh2::Channel) -> Result<Self, String> {
        local_agent().map_err(|e| format!("Cannot connect to the local OpenSSH agent: {e}"))?;
        let mut result = Self {
            session: session.clone(),
            incoming: Box::default(),
            relays: Vec::new(),
        };
        {
            let mut lock = session.raw();
            unsafe {
                *raw::libssh2_session_abstract(&mut *lock) =
                    (&mut *result.incoming as *mut Mutex<Incoming>).cast();
                libssh2_session_callback_set2(
                    &mut *lock,
                    AUTHAGENT,
                    Some(std::mem::transmute::<
                        unsafe extern "C" fn(_, _, _),
                        unsafe extern "C" fn(),
                    >(accept)),
                );
            }
        }
        channel
            .request_auth_agent_forwarding()
            .map_err(|e| format!("Server rejected agent forwarding: {e}"))?;
        Ok(result)
    }
    pub fn poll(&mut self) -> Result<(), String> {
        let _guard = self.session.raw();
        {
            let mut incoming = self.incoming.lock().map_err(|e| e.to_string())?;
            if incoming.overloaded || self.relays.len() + incoming.channels.len() > MAX_CHANNELS {
                return Err("Too many forwarded agent channels".into());
            }
            self.relays
                .extend(incoming.channels.drain(..).map(Relay::new));
        }
        self.relays.retain_mut(|relay| unsafe {
            if relay.tick().is_ok() {
                return true;
            }
            relay.agent = None;
            raw::libssh2_channel_free(relay.channel as *mut raw::LIBSSH2_CHANNEL) == EAGAIN as i32
        });
        Ok(())
    }
}
impl Drop for Forwarding {
    fn drop(&mut self) {
        let mut lock = self.session.raw();
        unsafe {
            libssh2_session_callback_set2(&mut *lock, AUTHAGENT, None);
            *raw::libssh2_session_abstract(&mut *lock) = std::ptr::null_mut();
        }
        // Remaining channels are freed by libssh2_session_free.
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_forwards_authentication_messages() {
        assert!(permitted(&[11]));
        assert!(permitted(&[13, 0]));
        assert!(!permitted(&[17]));
        assert!(!permitted(&[20]));
        assert!(permitted(b"\x1b\0\0\0\x18session-bind@openssh.com"));
        assert!(!permitted(b"\x1b\0\0\0\x05other"));
    }
    #[test]
    fn waits_for_whole_frames_and_rejects_oversized_messages() {
        assert_eq!(frame_len(&[0, 0, 0, 2, 11]).unwrap(), None);
        assert_eq!(frame_len(&[0, 0, 0, 1, 11, 0]).unwrap(), Some(5));
        assert!(frame_len(&[255; 4]).is_err());
    }
}
