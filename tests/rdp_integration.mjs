// Pair with run_rdp_integration.py. The real Windows WebView and ActiveX control
// must agree about which native window owns the remote desktop rectangle.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
import {fileURLToPath} from "node:url";
import {chromium, expect} from "@playwright/test";

const [python, pid, cdpPort, rdpPort] = process.argv.slice(2);
const probe = fileURLToPath(new URL("./run_rdp_integration.py", import.meta.url));
let browser;
try {
  let page;
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      browser ??= await chromium.connectOverCDP("http://127.0.0.1:" + cdpPort, {timeout:1000});
      page = browser.contexts()[0].pages().find(p => new URL(p.url()).hostname === "tauri.localhost");
      if (page && await page.evaluate(() => Boolean(window.__TAURI_INTERNALS__?.invoke))) break;
    } catch { /* Wait for the disposable WebView2 instance. */ }
    await delay(150);
  }
  assert.ok(page, "The packaged frontend must open");
  const button = (name, scope = page) => scope.getByRole("button", {name, exact:true});
  await button("Remote Desktop", page.locator(".sidebar")).click();
  await button("New connection").click();
  const form = page.getByRole("dialog", {name:"New Remote Desktop connection"});
  await form.getByLabel("Host", {exact:true}).fill("127.0.0.1");
  await form.getByLabel("Port", {exact:true}).fill(rdpPort);
  await form.getByLabel("Full screen", {exact:true}).uncheck();
  await form.getByRole("combobox", {name:"Clipboard redirection"}).selectOption("false");
  await button("Connect", form).click();
  const surface = page.getByRole("region", {name:"Remote desktop display"});
  await expect(surface).toBeVisible();
  await expect(button("Clipboard off")).toBeVisible();
  await expect(button("Send Ctrl+Alt+Del")).toBeDisabled();
  const probePoint = () => surface.evaluate(el => {
    const bounds = el.getBoundingClientRect();
    return [Math.round((bounds.x + bounds.width / 2) * devicePixelRatio),
            Math.round((bounds.y + bounds.height / 2) * devicePixelRatio)];
  });
  function read(point) {
    return JSON.parse(execFileSync(python, [probe, "--surface", pid, ...point.map(String)],
                                   {encoding:"utf8", windowsHide:true}));
  }
  let point = await probePoint();
  await expect.poll(() => read(point)).toMatchObject({visible:true, webCoversPoint:false});
  const handle = read(point).surface;
  assert.ok(handle);
  await button("New connection").click();
  await expect.poll(() => read(point)).toMatchObject({surface:handle, visible:false, webCoversPoint:true});
  await button("Cancel", form).click();
  await expect.poll(() => read(point)).toMatchObject({surface:handle, visible:true, webCoversPoint:false});
  await button("Enter full screen").click();
  await expect(button("Exit full screen")).toBeVisible();
  await expect.poll(() => surface.evaluate(el => {
    const box = el.getBoundingClientRect();
    return Math.max(Math.abs(box.x), Math.abs(box.y), Math.abs(box.right - innerWidth), Math.abs(box.bottom - innerHeight));
  })).toBeLessThanOrEqual(1);
  point = await probePoint();
  await expect.poll(() => read(point)).toMatchObject({surface:handle, visible:true, webCoversPoint:false});
  await button("Controls").click();
  const clipboardPoint = await button("Clipboard off").evaluate(el => {
    const box = el.getBoundingClientRect();
    return [Math.round((box.x + box.width / 2) * devicePixelRatio),
            Math.round((box.y + box.height / 2) * devicePixelRatio)];
  });
  await expect.poll(() => read(clipboardPoint)).toMatchObject({surface:handle, visible:true, webCoversPoint:true});
  await button("Controls").click();
  const exitPoint = await button("Exit full screen").evaluate(el => {
    const box = el.getBoundingClientRect();
    return [Math.round((box.x + box.width / 2) * devicePixelRatio),
            Math.round((box.y + box.height / 2) * devicePixelRatio)];
  });
  await expect.poll(() => read(exitPoint)).toMatchObject({surface:handle, visible:true, webCoversPoint:true});
  await button("Exit full screen").click();
  await expect(button("Enter full screen")).toBeVisible();
  point = await probePoint();
  await expect.poll(() => read(point)).toMatchObject({surface:handle, visible:true, webCoversPoint:false});
  // A wedged Remote Desktop control must never hold the app's event loop or an open child process.
  const worker = read(point).worker;
  assert.ok(worker && worker !== Number(pid));
  execFileSync(python, [probe, "--suspend-worker", pid, String(worker)], {windowsHide:true});
  await button("Disconnect 127.0.0.1").click();
  await button("Command palette (Ctrl+Shift+P)").click({timeout:3500});
  await expect(page.getByRole("dialog", {name:"Command palette"})).toBeVisible({timeout:2000});
  await expect.poll(() => read(point), {timeout:8000}).toMatchObject({surface:null, webCoversPoint:true});
  execFileSync(python, [probe, "--wait-worker-exit", String(worker)], {windowsHide:true, timeout:10000});
  console.log("Native RDP fits its viewport, and disconnecting a stalled control reaps its worker while the shell remains responsive.");
} finally {
  await browser?.close();
}
