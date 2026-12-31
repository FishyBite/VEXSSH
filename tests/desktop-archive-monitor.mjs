import assert from "node:assert/strict";

export async function exerciseArchiveAndMonitor({page, expect, nav, paletteAction}) {
  const button = (name, scope = page) => scope.getByRole("button", {name, exact:true});
  const calls = action => page.evaluate(name => window.fixture.calls.filter(call => call.args?.action === name)
    .map(call => call.args.payload), action);
  await paletteAction("Open SFTP file manager");
  const remote = page.locator('[data-file-side="remote"]');
  await remote.locator('[data-file-path$="/.profile"]').click({button:"right"});
  await page.getByRole("menuitem", {name:"Compress…"}).click();
  const compress = page.getByRole("dialog", {name:"Compress selection"});
  await compress.getByLabel("Archive format").selectOption("zip");
  await compress.getByLabel("Archive name").fill("Documents.zip");
  await button("Compress", compress).click();
  const [job] = await calls("file_archive");
  assert.ok(job.sessionId);
  assert.deepEqual({...job, sessionId:undefined}, {sessionId:undefined, mode:"zip", entries:[".profile"], folder:"/var/home/test-user", output:"Documents.zip"});
  await remote.locator('[data-file-path$="/Documents.zip"]').click({button:"right"});
  await page.getByRole("menuitem", {name:"Extract…"}).click();
  const extract = page.getByRole("dialog", {name:"Extract archive"});
  await extract.getByLabel("New destination folder").fill("Unpacked");
  await button("Extract", extract).click();
  await expect.poll(async () => (await calls("file_archive")).at(-1)).toEqual({...job, mode:"extract", entries:["Documents.zip"], output:"Unpacked"});
  if (!await nav("Tools section").isVisible()) await button("Sidebar").click();
  await nav("Tools section").click();
  await nav("Monitoring").click();
  await expect(page.getByRole("cell", {name:"job",exact:true})).toBeVisible();
  await button("Refresh metrics").click();
  await expect(page.locator(".network-strip")).toContainText("KB/s");
  const mounts = page.getByRole("region", {name:"Mounted filesystems"});
  await expect(mounts.getByRole("row", {name:/shared files/})).toContainText("/dev/data");
  await expect(mounts.getByRole("meter", {name:"Disk usage on /mnt/shared files"})).toHaveAttribute("value", "20");
  for (const [metric, percentage] of [["CPU usage", "1.0"], ["Memory", "10.0"], ["Disk usage", "1.0"]]) {
    await page.getByRole("img", {name:metric + " recent readings"}).focus();
    await expect(page.getByRole("tooltip")).toHaveText(`Min ${percentage}% · Avg ${percentage}% · Latest ${percentage}%`);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  }
  const search = page.getByRole("textbox", {name:"Search processes"});
  await search.fill("missing");
  await expect(page.getByText("No matching processes.")).toBeVisible();
  await search.fill("51");
  await button("Terminate process 51").click();
  const dialog = page.getByRole("dialog", {name:"Terminate process?"});
  await button("Cancel", dialog).click();
  assert.deepEqual(await calls("monitor_terminate"), []);
  await button("Terminate process 51").click();
  await button("Send SIGTERM", dialog).click();
  await expect.poll(async () => await calls("monitor_terminate")).toEqual([{sessionId:job.sessionId, pid:51, started:"719"}]);
  await nav("Terminal").click();
  await page.locator(".session-tab [role=tab]").first().click({button:"right"});
  await page.getByRole("menuitem",{name:"Duplicate connection",exact:true}).click();
  await expect(page.locator(".session-tab [role=tab]")).toHaveCount(2);
  if (!await nav("Tools section").isVisible()) await button("Sidebar").click();
  if (!await nav("Monitoring").isVisible()) await nav("Tools section").click();
  await nav("Monitoring").click();
  await button("Monitor all servers (2)").click();
  await expect(page.locator(".monitor-summaries progress")).toHaveCount(6);
  const chooser = page.getByLabel("Server details",{exact:true});
  const ids = await chooser.locator("option").evaluateAll(items=>items.map(item=>item.value));
  const nextId = ids.find(id => id !== job.sessionId);
  assert.ok(nextId);
  await chooser.selectOption(job.sessionId);
  await expect(page.locator(".monitor-summaries button").first()).toHaveAttribute("aria-pressed","true");
  await button("Pause").click();
  await button("Refresh metrics").click();
  await expect.poll(async () => new Set((await calls("monitor")).slice(-2).map(item=>item.sessionId))).toEqual(new Set(ids));
  await expect(page.locator(".monitor-summaries")).toContainText("KB/s");
  await page.evaluate(sessionId => {
    const api = window.__TAURI_INTERNALS__;
    const invoke = api.invoke.bind(api);
    api.invoke = (command, args) => {
      if (args?.action === "tunnels_list") {
        const rule = {id:"example", type:"local", sessionId, bindHost:"127.0.0.1", bindPort:8443, targetHost:"service.invalid",targetPort:443,status:"error",error:"Forward unavailable"};
        return Promise.resolve([rule, {...rule, id:"foreign", sessionId:"other-workspace", error:"Hidden forward"}]);
      }
      return invoke(command,args);
    };
  },job.sessionId);
  await nav("Tunnels").click();
  await expect(page.getByText("Forward unavailable")).toBeVisible();
  await expect(page.getByText("Hidden forward")).toHaveCount(0);
}
