export const windowStyles = [
  "windows", "macos", "gnome", "plasma", "minimal", "capsule", "outline", "classic",
] as const;
export type WindowStyle = (typeof windowStyles)[number];

export const windowStyleLabels: Record<WindowStyle, string> = {
  windows: "Windows",
  macos: "macOS",
  gnome: "GNOME",
  plasma: "KDE Plasma",
  minimal: "Minimal",
  capsule: "Capsule",
  outline: "Outline",
  classic: "Classic",
};

export function resolveWindowStyle(value: unknown): WindowStyle {
  return windowStyles.find(style => style === value) ?? "windows";
}

export type WindowAction = "minimize" | "toggleMaximize" | "close";
const standard: readonly WindowAction[] = ["minimize", "toggleMaximize", "close"];
const trafficLights: readonly WindowAction[] = ["close", "minimize", "toggleMaximize"];

export function windowActionOrder(style: WindowStyle) {
  return style === "macos" ? trafficLights : standard;
}

export function windowActionLabel(action: WindowAction, maximized: boolean) {
  if (action === "toggleMaximize") return maximized ? "Restore window" : "Maximize window";
  return action === "minimize" ? "Minimize window" : "Close window";
}
