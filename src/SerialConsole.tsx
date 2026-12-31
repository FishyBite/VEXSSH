import { useEffect, useRef, useState } from "react";
import { ContextMenu } from "radix-ui";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { Cable, Circle, RotateCw, Square, TerminalSquare, Unplug } from "lucide-react";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import type { LocalShellProfile } from "./LocalShellWorkspace";
import { request, subscribe } from "./api";
import { readClipboardText, writeClipboardText } from "./clipboard";
import { shouldPasteOnRightClick } from "./sessionShortcuts";
import { getTerminalTheme } from "./terminalThemes";
import { applyTerminalFont } from "./applyTerminalFont";
import {
  serialFraming,
  serialInput,
  type SerialProfile,
} from "./serialProfile";
import { message, type Settings } from "./types";
import { Button, ErrorBox } from "./ui";
import { recoveryPorts, serialPortLabel, type DetectedPort } from "./useSerialPorts";

type Status = "Connecting" | "Connected" | "Disconnected";

export default function SerialConsole({
  profile,
  visible,
  settings,
  appearance,
  onConnected,
  onOpenError,
  onStatusChange,
  devices,
  onPortChange,
  onAdapterReady,
}: {
  profile: SerialProfile | LocalShellProfile;
  onConnected?: () => void;
  onOpenError?: (error:string) => void;
  onStatusChange?: (status: string) => void;
  devices?: DetectedPort[];
  onPortChange?: (port: string) => void;
  onAdapterReady?: (port: string) => void;
  visible: boolean;
  settings: Settings;
  appearance: Settings["terminalTheme"];
}) {
  const local = "shell" in profile;
  const protocol = local ? "local_shell" : "serial";
  const events = local ? "local-shell" : "serial";
  const mount = useRef<HTMLDivElement>(null);
  const failed = useRef(onOpenError);
  failed.current = onOpenError;
  const connected = useRef(onConnected);
  connected.current = onConnected;
  const reportStatus = useRef(onStatusChange);
  reportStatus.current = onStatusChange;
  const terminal = useRef<Terminal | null>(null);
  const fit = useRef<FitAddon | null>(null);
  const transport = useRef<string | null>(null);
  const copyOnSelect = useRef(settings.copyOnSelect);
  const clipboardActions = useRef<{ copy: () => void; paste: () => Promise<void> } | null>(null);
  const rightMouseDown = useRef(false);
  const [menuSelection, setMenuSelection] = useState(false);
  copyOnSelect.current = settings.copyOnSelect;
  const [status, setStatus] = useState<Status>("Connecting");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(1);
  const [adapter, setAdapter] = useState<DetectedPort>();
  const [portChoice, setPortChoice] = useState("");
  const reconnectDevice = useRef<DetectedPort | undefined>(undefined);
  const recovering = !local && status === "Disconnected" && !!adapter && attempt > 0;
  const matches = recovering ? recoveryPorts(adapter, devices ?? []) : [];
  const suggested = matches.length === 1 && adapter?.usbSerial ? matches[0].name : "";
  const choice = matches.find(port => port.name === (portChoice || suggested));
  const awaitingAdapter = useRef(false);
  useEffect(() => {
    if (!recovering) {
      awaitingAdapter.current = false;
    } else if (devices && !matches.length) {
      awaitingAdapter.current = true;
    } else if (awaitingAdapter.current && suggested) {
      awaitingAdapter.current = false;
      onAdapterReady?.(suggested);
    }
  }, [devices, recovering, matches.length, suggested, onAdapterReady]);
  const recording = useRef<{ id: string; path: string; started: boolean } | null>(null);
  const changingRecording = useRef(false);
  const [recordingPath, setRecordingPath] = useState("");
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [savedLog, setSavedLog] = useState("");
  const [logError, setLogError] = useState("");
  const theme = settings.followAppTheme ? appearance : settings.terminalTheme;
  useEffect(() => { reportStatus.current?.(status.toLowerCase()); }, [status]);
  useEffect(() => {
    if (local || status === "Disconnected" || adapter) return;
    const usb = devices?.find(device => device.name === profile.port && device.kind === "USB" && device.usbId);
    if (usb) setAdapter(usb);
  }, [devices, adapter, local, profile, status]);
  const missingOnLastScan = useRef(false);
  useEffect(() => {
    if (!adapter || !devices || local || status !== "Connected") {
      missingOnLastScan.current = false;
      return;
    }
    // Some drivers keep returning zero bytes when a device is unplugged.
    // Require two successful polls to avoid disconnecting on a transient rescan.
    const found = devices.some(p => p.name === profile.port && p.usbId === adapter.usbId &&
      (!adapter.usbSerial || p.usbSerial === adapter.usbSerial));
    const missing = !found && missingOnLastScan.current;
    missingOnLastScan.current = !found;
    if (!missing || !transport.current) return;
    const id = transport.current;
    transport.current = null;
    void request("serial_close", {id}).then(() => {
      finishRecording(true);
      setError(profile.port + " was disconnected.");
    }, reason => {
      finishRecording(false);
      setError(message(reason));
    }).finally(() => setStatus("Disconnected"));
  }, [adapter, devices, local, profile, status]);

  function finishRecording(saved: boolean) {
    if (saved && recording.current?.started) setSavedLog(recording.current.path);
    recording.current = null;
    setRecordingPath("");
  }

  async function toggleRecording() {
    const id = transport.current;
    if (local || !id || changingRecording.current) return;
    changingRecording.current = true;
    setRecordingBusy(true);
    setLogError("");
    const current = recording.current;
    try {
      if (current) {
        await request("serial_record_stop", { id, recordingId: current.id });
        if (recording.current === current) finishRecording(true);
      } else {
        const stamp = new Date().toISOString().replace(/:/g, "-");
        const path = await saveDialog({
          title: "Save timestamped Serial log",
          defaultPath: `${profile.port}-${stamp}.log`,
          filters: [{ name: "Serial log", extensions: ["log", "txt"] }],
        });
        if (!path || transport.current !== id || !mount.current?.offsetWidth) return;
        const next = { id: crypto.randomUUID(), path, started: false };
        recording.current = next;
        setSavedLog("");
        await request("serial_record_start", { id, recordingId: next.id, path });
        if (transport.current === id && recording.current === next) {
          next.started = true;
          setRecordingPath(path);
        }
      }
    } catch (e) {
      if (transport.current === id) {
        if (!current) finishRecording(false);
        setLogError(message(e));
      }
    } finally {
      changingRecording.current = false;
      setRecordingBusy(false);
      if (transport.current === id && mount.current?.offsetWidth && !document.querySelector('[role="dialog"]')) terminal.current?.focus();
    }
  }

  useEffect(() => {
    const container = mount.current!;
    const term = new Terminal({
      allowProposedApi: false,
      scrollback: 5000,
      cursorBlink: true,
      convertEol: !local,
    });
    const addon = new FitAddon();
    term.loadAddon(addon);
    term.open(container);
    terminal.current = term;
    fit.current = addon;
    const resize = () => {
      if (container.clientWidth && container.clientHeight) addon.fit();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    const paste = async () => {
      const id = transport.current;
      if (!id) return;
      try {
        const data = await readClipboardText();
        if (transport.current === id && terminal.current === term && container.offsetWidth) {
          term.paste(data);
          term.focus();
        }
      } catch (e) {
        setError(message(e));
      }
    };
    const copy = () => {
      const selection = term.getSelection();
      if (selection)
        void writeClipboardText(selection).catch((e) => setError(message(e)));
    };
    clipboardActions.current = { copy, paste };
    const onSelect = (event: PointerEvent) => {
      if (event.button === 0 && copyOnSelect.current) copy();
    };
    container.addEventListener("pointerup", onSelect);
    term.attachCustomKeyEventHandler((e) => {
      if (!e.ctrlKey || e.altKey || e.metaKey) return true;
      const key = e.key.toLowerCase();
      if (key === "c" && term.hasSelection()) {
        if (e.type === "keydown") copy();
      } else if (key === "v") {
        if (e.type === "keydown") void paste();
      } else return true;
      e.preventDefault();
      return false;
    });
    return () => {
      observer.disconnect();
      clipboardActions.current = null;
      container.removeEventListener("pointerup", onSelect);
      terminal.current = null;
      fit.current = null;
      term.dispose();
    };
  }, [local]);

  useEffect(() => {
    const term = terminal.current;
    if (!term) return;
    return applyTerminalFont(term, settings.fontFamily, settings.fontSize, () => {
      if (mount.current?.clientWidth && mount.current.clientHeight) fit.current?.fit();
    });
  }, [settings.fontFamily, settings.fontSize]);

  useEffect(() => {
    const term = terminal.current;
    if (!term) return;
    term.options.theme = getTerminalTheme(theme, settings.terminalForeground, settings.terminalCursorColor, settings.terminalSelectionColor);
    term.options.cursorStyle = settings.cursorStyle;
  }, [theme, settings.terminalForeground, settings.terminalCursorColor, settings.terminalSelectionColor, settings.cursorStyle]);

  useEffect(() => {
    if (visible && mount.current?.clientWidth && terminal.current) {
      fit.current?.fit();
      terminal.current.focus();
    }
  }, [visible]);

  useEffect(() => {
    if (!attempt) return;
    const term = terminal.current!;
    const id = crypto.randomUUID();
    let disposed = false,
      ended = false,
      opening = false;
    const listeners: (() => void)[] = [];
    let writes = Promise.resolve();
    const close = () => request(protocol + "_close", { id }).catch(() => {});
    setStatus("Connecting");
    setError("");
    const input = term.onData((data) => {
      if (transport.current !== id || !data) return;
      const text = local ? data : serialInput(data, profile.enter);
      writes = writes
        .then(async () => {
          for (const [chunk] of text.matchAll(/[\s\S]{1,8192}/gu)) {
            if (disposed || transport.current !== id) return;
            await request(protocol + "_write", { id, text: chunk });
            if (!local && profile.localEcho && !disposed) term.write(chunk);
          }
        })
        .catch((e) => {
          if (!disposed) setError(message(e));
        });
    });
    const resize = term.onResize(({cols, rows}) => {
      if (local && transport.current === id) void request("local_shell_resize", {id, cols, rows}).catch(() => {});
    });
    const connect = async () => {
      const onData = await subscribe<{ id: string; data: string }>(
        events + "-data",
        (packet) => {
          if (!disposed && packet.id === id)
            term.write(
              Uint8Array.from(atob(packet.data), (c) => c.charCodeAt(0)),
            );
        },
      );
      if (disposed) {
        onData();
        return;
      }
      listeners.push(onData);
      const onRecordError = local ? () => {} : await subscribe<{ id: string; recordingId: string; error: string }>(
        "serial-record-error", packet => {
          if (!disposed && packet.id === id && packet.recordingId === recording.current?.id) {
            finishRecording(false);
            setLogError(packet.error);
          }
        },
      );
      if (disposed) { onRecordError(); return; }
      listeners.push(onRecordError);
      const onClosed = await subscribe<{ id: string; error: string; recordingError?: string }>(
        events + "-closed",
        (packet) => {
          if (disposed || packet.id !== id) return;
          ended = true;
          transport.current = null;
          finishRecording(!packet.recordingError);
          if (packet.recordingError) setLogError(packet.recordingError);
          setStatus("Disconnected");
          setError(packet.error || "");
          void close();
        },
      );
      if (disposed) {
        onClosed();
        return;
      }
      listeners.push(onClosed);
      opening = true;
      // ConPTY may ask xterm for a cursor report before the open promise resolves.
      if (local) transport.current = id;
      const expected = reconnectDevice.current;
      await request(protocol + "_open", { ...profile, id, cols: term.cols, rows: term.rows,
        ...(expected ? {expectedUsbId:expected.usbId, expectedUsbSerial:expected.usbSerial} : {}) });
      if (disposed || ended) {
        await close();
        return;
      }
      transport.current = id;
      if (local) await request("local_shell_resize", {id, cols:term.cols, rows:term.rows});
      if (disposed || ended) return;
      setStatus("Connected");
      connected.current?.();
      if (
        mount.current?.offsetWidth &&
        !document.querySelector('[role="dialog"]')
      )
        term.focus();
    };
    void connect().catch((e) => {
      if (!disposed) {
        setError(message(e));
        failed.current?.(message(e));
        setStatus("Disconnected");
      }
    });
    return () => {
      disposed = true;
      transport.current = null;
      recording.current = null;
      listeners.forEach((remove) => remove());
      input.dispose();
      resize.dispose();
      if (opening) void close();
    };
  }, [attempt, profile, local, protocol, events]);

  const disconnect = async () => {
    const id = transport.current;
    if (!id) return;
    transport.current = null;
    setAdapter(undefined);
    try {
      await request(protocol + "_close", { id });
      finishRecording(true);
      setAttempt(0);
      setStatus("Disconnected");
    } catch (e) {
      finishRecording(false);
      setAttempt(0);
      setError(message(e));
      setStatus("Disconnected");
    }
  };
  return (
    <section
      hidden={!visible}
      className="serial-console"
      aria-label={local ? "Terminal " + profile.name : "Serial terminal " + profile.port}
    >
      <header>
        <div>
          {local ? <TerminalSquare size={17}/> : <Cable size={17} />}
          <strong>{local ? profile.name : profile.port}</strong>
          <span>
            {local ? (profile.shell==="x11" ? "X11 via WSL" : "This computer") : profile.baud + " bps · " + serialFraming(profile)}
          </span>
          <span role="status">{status}</span>
        </div>
        <div className="serial-console-actions">
          {!local && status === "Connected" && <Button onClick={() => void toggleRecording()} busy={recordingBusy}
            aria-pressed={!!recordingPath} title={recordingPath || "Save received device output with UTC timestamps"}>
            {recordingPath ? <Square size={14} /> : <Circle size={14} />}
            {recordingPath ? "Stop recording" : "Record log"}
          </Button>}
          {status === "Disconnected" ? (
            <Button disabled={recovering && !choice} onClick={() => {
              if (recovering && !choice) return;
              reconnectDevice.current = choice;
              if (!choice) setAdapter(undefined);
              if (choice) {
                setAdapter(choice);
                onPortChange?.(choice.name);
              }
              setPortChoice("");
              setAttempt((n) => n + 1);
            }}>
              <RotateCw size={15} />
              Reconnect
            </Button>
          ) : (
            <Button
              disabled={status !== "Connected"}
              onClick={() => void disconnect()}
            >
              <Unplug size={15} />
              Disconnect
            </Button>
          )}
        </div>
      </header>
      {recovering && <div className="serial-recovery" aria-live="polite">
        {!devices ? "Port detection unavailable. Check your USB adapter." :
          !matches.length ? "Waiting for the USB adapter. Reconnect the cable or check if the port is in use." : <>
            <span>{suggested ? "Adapter detected again. Confirm the port to reconnect."
              : "Verify the adapter before reconnecting. More than one device may use this model."}</span>
            <select aria-label="Recovery port" value={choice?.name ?? ""} onChange={event => setPortChoice(event.target.value)}>
              {!suggested && <option value="">Choose adapter…</option>}
              {matches.map(port => <option key={port.name} value={port.name}>{serialPortLabel(port)}</option>)}
            </select>
          </>}
      </div>}
      {(recordingPath || savedLog) && <div className="serial-recording-note" aria-live="polite">
        {recordingPath ? "Recording to " : "Log saved to "}<span>{recordingPath || savedLog}</span>
      </div>}
      <ErrorBox error={logError} />
      <ErrorBox error={error} />
      <ContextMenu.Root onOpenChange={open => {
        if (open) setMenuSelection(terminal.current?.hasSelection() ?? false);
      }}>
        <ContextMenu.Trigger asChild>
          <div ref={mount} className="serial-xterm" style={{ background: getTerminalTheme(theme).background }}
            onMouseDownCapture={event => {
              rightMouseDown.current = event.button === 2;
              if (rightMouseDown.current) { event.preventDefault(); event.stopPropagation(); terminal.current?.focus(); }
            }}
            onKeyDownCapture={() => { rightMouseDown.current = false; }}
            onContextMenuCapture={event => {
              const paste = shouldPasteOnRightClick(settings.terminalRightClick, rightMouseDown.current, event);
              rightMouseDown.current = false;
              if (paste) {
                event.preventDefault();
                event.stopPropagation();
                void clipboardActions.current?.paste();
              }
            }}
          />
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content className="terminal-menu" collisionPadding={8} onCloseAutoFocus={event => {
            event.preventDefault();
            if (mount.current?.offsetWidth) terminal.current?.focus();
          }}>
            <ContextMenu.Item disabled={!menuSelection} onSelect={() => clipboardActions.current?.copy()}>Copy selection</ContextMenu.Item>
            <ContextMenu.Item disabled={status !== "Connected"} onSelect={() => void clipboardActions.current?.paste()}>Paste</ContextMenu.Item>
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    </section>
  );
}
