import { Bell, Check, TerminalSquare } from "lucide-react";
import "./window-style-picker.css";
import {
  resolveWindowStyle, windowActionOrder, windowStyleLabels, windowStyles,
  type WindowAction, type WindowStyle,
} from "./windowStyles";

function glyphPath(action: WindowAction, look: WindowStyle, maximized: boolean) {
  if (action === "close") return <path d="m3 3 10 10M13 3 3 13"/>;
  if (action === "minimize") {
    if (look === "plasma") return <path d="m2 5 6 6 6-6"/>;
    return <path d={look === "classic" ? "M2 12.5h9" : "M2.5 8h11"}/>;
  }
  if (look === "macos") return <path d={maximized ? "M1 6h5V1zM15 10h-5v5z" : "M2 9V2h7zM14 7v7H7z"} fill="currentColor" stroke="none"/>;
  if (look === "plasma") return <path d={maximized ? "M8 2 14 8 8 14 2 8Z" : "m2 11 6-6 6 6"}/>;
  if (look === "minimal") return <path d={maximized ? "M6 2v4H2M10 14v-4h4" : "M2 7V2h5M9 14h5V9"}/>;
  if (look === "classic") return <path d={maximized ? "M5 6V2h9v9h-4M2 6h8v8H2zM2 8h8M5 4h9" : "M2 2h12v12H2zM2 4h12"}/>;
  return maximized ? <><path d="M5 4V2.5h8.5V11H12"/><rect x="2.5" y="5" width="8.5" height="8.5" rx=".6"/></>
    : <rect x="3" y="3" width="10" height="10" rx=".7"/>;
}

/** Used by the live controls and their non-interactive samples. */
export function WindowGlyph({ action, look, maximized }: {
  action: WindowAction;
  look: WindowStyle;
  maximized: boolean;
}) {
  return <svg viewBox="0 0 16 16" aria-hidden="true">{glyphPath(action, look, maximized)}</svg>;
}

function SampleControls({ look }: { look: WindowStyle }) {
  return <span className="window-controls-sample" data-window-look={look} aria-hidden="true">
    {windowActionOrder(look).map(action => <span key={action} className="window-action" data-action={action}>
      <WindowGlyph action={action} look={look} maximized={false}/>
    </span>)}
  </span>;
}

export function WindowBarSample({ value }: { value?: string }) {
  const look = resolveWindowStyle(value);
  return <div className="window-bar-sample" aria-hidden="true">
    {look === "macos" && <SampleControls look={look}/>}
    <img src="/vexssh.svg" alt="" width="16" height="16" draggable={false}/>
    <span>VEXSSH</span>
    <Bell size={12}/><TerminalSquare size={13}/>
    {look !== "macos" && <SampleControls look={look}/>}
  </div>;
}

export function WindowStylePicker({ value, onChange }: { value?: string; onChange: (look: WindowStyle) => void }) {
  const selected = resolveWindowStyle(value);
  return <div className="window-style-picker">
    <h3>Window style</h3>
    <div className="window-style-options" role="group" aria-label="Window style">
      {windowStyles.map(look => (
        <button key={look} type="button" data-window-option={look} aria-pressed={selected === look}
          onClick={() => onChange(look)}>
          <span className="window-style-sample"><SampleControls look={look}/></span>
          <span className="window-style-name">
            {windowStyleLabels[look]} {selected === look && <Check size={13} aria-hidden="true"/>}
          </span>
        </button>
      ))}
    </div>
    <p>{selected === "macos"
      ? "Close, minimize and maximize move to the left. Hover over the dots to see their icons."
      : "Minimize, maximize and close stay on the right."}</p>
  </div>;
}
