import "./interface-preferences.css";

export function applyInterfacePreferences(root: HTMLElement, density?: string, accent?: string) {
  root.dataset.density = density === "compact" || density === "spacious" ? density : "comfortable";
  const style = root.style;
  if (!accent || !/^#[0-9a-f]{6}$/i.test(accent)) {
    for (const token of ["--accent", "--accent-text", "--on-accent", "--selection"]) style.removeProperty(token);
    return;
  }
  const [r, g, b] = [1, 3, 5].map(i => {
    const s = parseInt(accent.slice(i, i + 2), 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const luminance = .2126 * r + .7152 * g + .0722 * b;
  style.setProperty("--accent", accent);
  style.setProperty("--on-accent", luminance > .179 ? "#000" : "#fff");
  style.setProperty("--accent-text", "color-mix(in srgb, var(--accent) 42%, var(--text))");
  style.setProperty("--selection", "color-mix(in srgb, var(--accent) 20%, var(--card))");
}
