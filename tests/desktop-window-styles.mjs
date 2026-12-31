import assert from "node:assert/strict";
import { join } from "node:path";

export async function exerciseWindowStyles({ page, expect, nav, fixture }) {
  const bar = page.getByRole("banner", { name: "Application title bar" });
  const controls = bar.getByRole("group", { name: "Window controls" });
  const choices = page.getByRole("group", { name: "Window style" });
  const sample = page.locator(".workspace-color-preview .window-controls-sample");
  const button = (name, root = page) => root.getByRole("button", { name, exact: true });
  const presets = ["windows", "macos", "gnome", "plasma", "minimal", "capsule", "outline", "classic"];
  const capture = process.env.VEXSSH_WINDOW_CAPTURE;
  const viewport = page.viewportSize();
  const geometry = async (style, width) => {
    await page.setViewportSize({ width, height: width < 900 ? 560 : 900 });
    await expect(bar).toHaveAttribute("data-window-style", style);
    const result = await bar.evaluate(el => {
      const group = el.querySelector(".titlebar-window-controls");
      const boxes = [...el.querySelectorAll("button")].map(b => b.getBoundingClientRect());
      const width = el.getBoundingClientRect().width;
      return {
        height: el.getBoundingClientRect().height,
        onLeft: !!group.closest(".titlebar-start"),
        inside: boxes.every(r => r.left >= 0 && r.right <= width && r.width >= 24 && r.height >= 24),
        collision: boxes.some((left, i) => boxes.slice(i + 1).some(right => left.left < right.right && left.right > right.left)),
        clipped: [...document.querySelectorAll(".window-style-options, .theme-options, .settings-page, .workspace-color-preview, [data-window-option]")]
          .some(n => n.scrollWidth > n.clientWidth + 1),
      };
    });
    assert.deepEqual(result, { height: 40, onLeft: style === "macos", inside: true, collision: false, clipped: false },
      style + " at " + width + "px " + JSON.stringify(result));
    await expect(button("Updates", page.locator(".settings-nav"))).toBeInViewport({ ratio: .98 });
  };
  await expect(bar).toHaveAttribute("data-window-style", "windows");
  await page.locator(".connection-card").getByRole("button", { name: fixture.state_load.hosts[0].name, exact: true }).click();
  await button("Sidebar").click();
  await nav("Settings").click();
  await expect(choices.getByRole("button")).toHaveCount(presets.length);
  let current = "windows";
  for (const [index, look] of presets.entries()) {
    const option = choices.locator('[data-window-option="' + look + '"]');
    await option.click();
    await expect(option).toHaveAttribute("aria-pressed", "true");
    await expect(sample).toHaveAttribute("data-window-look", look);
    await expect(bar).toHaveAttribute("data-window-style", current);
    const density = ["comfortable", "compact", "spacious"][index % 3];
    await page.getByLabel("Interface density").selectOption(density);
    await button("Save changes").click();
    await expect(page.locator("html")).toHaveAttribute("data-density", density);
    await expect(controls).toHaveAttribute("data-window-look", look);
    await expect(controls.getByRole("button")).toHaveCount(3);
    assert.equal(await bar.locator("button[data-tauri-drag-region]").count(), 0);
    const order = await controls.getByRole("button").evaluateAll(bs => bs.map(b => b.dataset.action));
    assert.deepEqual(order, look === "macos" ? ["close", "minimize", "toggleMaximize"] : ["minimize", "toggleMaximize", "close"]);
    for (const width of [760, 1024, 1380]) {
      await geometry(look, width);
      if (capture && width === 760 && look === "macos") {
        await page.locator(".settings-layout").evaluate(n => { n.scrollTop = 0; });
        await page.screenshot({ path: join(capture, "appearance-small.png") });
      }
    }
    if (capture) await bar.screenshot({ path: join(capture, look + ".png") });
    if (look === "macos") {
      await controls.hover();
      await expect(controls.locator("svg").first()).toHaveCSS("opacity", "0.85");
      if (capture) {
        await page.locator(".settings-layout").evaluate(n => {n.scrollTop = 0;});
        await page.screenshot({ path: join(capture, "appearance.png") });
      }
    }
    await button("Restore window", controls).click();
    await button("Maximize window", controls).click();
    await expect(button("Restore window", controls)).toBeVisible();
    await page.evaluate(() => {window.fixture.windowMinimized = false;});
    await button("Minimize window", controls).click();
    await expect.poll(() => page.evaluate(() => window.fixture.windowMinimized)).toBe(true);
    await button("Close window", controls).click();
    const confirm = page.getByRole("alertdialog", { name: "Close VEXSSH?" }).or(page.getByRole("dialog", { name: "Close VEXSSH?" }));
    await button("Cancel", confirm).click();
    await expect(confirm).toBeHidden();
    assert.equal(await page.evaluate(() => !!window.fixture.windowDestroyed), false);
    current = look;
  }
  await page.setViewportSize(viewport);
  await page.keyboard.press("F11");
  await expect(controls).toHaveCount(0);
  await page.keyboard.press("F11");
  await expect(controls).toHaveAttribute("data-window-look", current);
  assert.equal(await page.evaluate(() => window.fixture.calls.some(c => c.args?.action === "ssh_disconnect")), false);
  await page.reload();
  await expect(controls).toHaveAttribute("data-window-look", current);
  await nav("Settings").click();
  await expect(choices.locator('[aria-pressed="true"]')).toHaveAttribute("data-window-option", current);
  await choices.locator('[data-window-option="macos"]').click();
  await button("Light", page.getByRole("group", {name:"Application theme"})).click();
  await button("Save changes").click();
  await expect(bar).toHaveAttribute("data-window-style", "macos");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.locator(".settings-layout").evaluate(n => {n.scrollTop = n.scrollHeight;});
  await expect(button("Save changes")).toBeInViewport();
  await expect(button("Terminal colors and fonts")).toBeInViewport();
  if (capture) {
    await page.screenshot({ path: join(capture, "appearance-light.png") });
  }
  await button("Minimize window", controls).focus();
  await expect(controls.locator("svg").first()).toHaveCSS("opacity", "0.85");
  await page.keyboard.press("Tab");
  await expect(button("Restore window", controls)).toBeFocused();
  return { windowStyles: presets.length, widths: [760, 1024, 1380], persisted: current, activeSessionPreserved: true };
}
