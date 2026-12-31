import { useId, useRef } from "react";
import { Ban, Check, ChevronRight, Monitor, Server, TerminalSquare, ShieldAlert } from "lucide-react";
import type { Host } from "./types";
import { startupByteLimit, startupBytes, startupControlError, startupValue, type StartupMode } from "./startupCommand";
import "./host-startup.css";

const presets = [
  { id:"off", label:"Off", detail:"Normal login", icon:Ban },
  { id:"unix", label:"Linux / macOS", detail:"clear", icon:Server },
  { id:"windows", label:"Windows", detail:"cls", icon:Monitor },
  { id:"custom", label:"Custom", detail:"Your commands", icon:TerminalSquare },
] as const;

export function HostStartup({host, mode, command, error, choose, change, rejectPaste, acknowledged, acknowledge, review}: {
  host: Host;
  mode: StartupMode;
  command: string;
  error: string;
  choose: (mode: StartupMode) => void;
  change: (draft: string) => void;
  rejectPaste: (reason: string) => void;
  acknowledged: boolean;
  acknowledge: (enabled: boolean) => void;
  review: boolean;
}) {
  const hint = useId();
  const editor = useRef<HTMLTextAreaElement>(null);
  const bytes = startupBytes(command);
  const destination = [host.username.trim(), host.hostname.trim()].filter(Boolean).join("@");
  return <div className="host-startup">
    <div>
      <h3>After SSH login</h3>
      <p>Run once when you open an SSH terminal. Switching tabs or reconnecting in the background won’t repeat it.</p>
    </div>
    <div className="startup-presets" role="group" aria-label="Startup action">
      {presets.map(({id, label, detail, icon: Icon}) =>
        <button type="button" key={id} aria-label={label} aria-pressed={mode === id}
          onClick={() => {
            choose(id);
            if (id === "custom") requestAnimationFrame(() => editor.current?.focus());
          }}>
          <span><Icon size={16}/>{mode === id && <Check size={14}/>}</span>
          <strong>{label}</strong>
          <small>{detail}</small>
        </button>)}
    </div>
    {mode === "custom" ? <div className="startup-custom">
      <div><label htmlFor={hint+"-input"}>Startup command</label>
        <span className={bytes > startupByteLimit ? "danger-text" : ""}>
          {bytes} / {startupByteLimit} bytes
        </span>
      </div>
      <textarea ref={editor} id={hint+"-input"} aria-describedby={hint} aria-invalid={!!error}
        autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} rows={4}
        placeholder={"clear\ncd /var/log\npwd"} value={command}
        onPaste={event => {
          const pasted = startupValue("custom",event.clipboardData.getData("text/plain"));
          const reason = startupControlError(pasted);
          if (reason) {
            event.preventDefault();
            rejectPaste(reason);
          }
        }}
        onChange={event => change(event.currentTarget.value)}/>
      <p id={hint}>One command per line. Lines are sent together, without waiting for prompts.</p>
    </div> : <div className="startup-preview">
      <div><TerminalSquare size={14}/><span>{destination || "SSH terminal"}</span></div>
      <code><ChevronRight size={15}/>{command || <span>Waiting for your input</span>}</code>
    </div>}
    {review && <label className="startup-review checkbox-field">
      <input type="checkbox" checked={acknowledged} onChange={e => acknowledge(e.target.checked)}/>
      <ShieldAlert size={15}/> I reviewed these automatic commands for this production host.
    </label>}
    <p className="startup-scope">
      {mode === "off" ? "The login banner and shell prompt stay visible."
        : mode === "custom" ? "Saved with this host in plain text. Don’t include passwords or tokens."
        : "Clears the visible terminal after login. Choose the operating system of the remote host."}
    </p>
  </div>;
}
