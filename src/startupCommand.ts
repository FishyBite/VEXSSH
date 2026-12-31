export type StartupMode = "off" | "unix" | "windows" | "custom";
export const startupByteLimit = 4096;

export function startupMode(command = ""): StartupMode {
  if (!command.trim()) return "off";
  if (command === "clear") return "unix";
  if (command === "cls") return "windows";
  return "custom";
}

export function startupValue(mode: StartupMode, custom: string) {
  switch (mode) {
    case "off": return "";
    case "unix": return "clear";
    case "windows": return "cls";
    case "custom": return custom.replaceAll("\r\n", "\n");
  }
}

export function startupBytes(text: string) {
  return new TextEncoder().encode(text).length;
}

export function startupControlError(command: string) {
  return /[\x00-\x09\x0b-\x1f\x7f-\x9f]/u.test(command)
    ? "Remove tabs and control characters. Use Enter between commands." : "";
}

export function startupError(mode: StartupMode, command: string) {
  if (mode !== "custom") return "";
  const control = startupControlError(command);
  if (control) return control;
  if (!command.trim()) return "Enter a command or choose Off.";
  if (startupBytes(command) > startupByteLimit) return "Shorten the commands to 4,096 bytes or fewer.";
  return "";
}
