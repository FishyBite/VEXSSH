import assert from "node:assert/strict";

export async function exerciseOperations({page, expect, fixture, nav}) {
  // Only simulated SSH endpoints receive commands.
  await page.evaluate(() => {
    const api = window.__TAURI_INTERNALS__, original = api.invoke.bind(api);
    window.fixture.operations = [];
    api.invoke = async (command, args = {}) => {
      if (command !== "request" || !args.action?.startsWith("ops_")) return original(command, args);
      const {action,payload} = args;
      if (!window.fixture.sessions.has(payload.sessionId)) throw new Error("Session ended");
      window.fixture.operations.push({action,payload});
      if (action === "ops_inventory") return [{id:"a".repeat(64),name:payload.kind === "docker" ? "web-container" : "web",namespace:payload.kind === "docker" ? "" : "demo",context:payload.kind === "docker" ? "" : "test-cluster",status:"Running",detail:"alpine"}];
      return {output:action === "ops_backup" ? "/backups/vexssh-backup-fixture.tar.gz" : action === "ops_resource" ? "hello resource" : "hello command",exitCode:0};
    };
  });
  const [first, second] = fixture.state_load.hosts;
  async function openHost(host) {
    const trigger = page.getByRole("button",{name:"Sidebar",exact:true});
    if (await trigger.isVisible()) await trigger.click();
    await nav("Hosts").click();
    await page.locator(".connection-card").getByRole("button",{name:host.name,exact:true}).click();
    await expect(page.getByRole("tab",{name:host.name,exact:true})).toHaveAttribute("aria-selected","true");
  }
  await openHost(first);
  await openHost(second);
  const trigger = page.getByRole("button",{name:"Sidebar",exact:true});
  if (await trigger.isVisible()) await trigger.click();
  await nav("Tools section").click();
  await nav("Operations").click();
  const operations = page.locator(".operations-page");
  await expect(operations.getByRole("heading",{name:"Operations",exact:true})).toBeVisible();
  const button = name => operations.getByRole("button",{name,exact:true});
  const requests = () => page.evaluate(() => window.fixture.operations);
  await button("Refresh resources").click();
  await expect(operations.getByText("web-container",{exact:true})).toBeVisible();
  await button("Logs").click();
  await expect(operations.locator("pre")).toContainText("hello resource");
  await button("Stop").click();
  await page.getByRole("dialog",{name:"Confirm resource action"}).getByRole("button",{name:"Cancel",exact:true}).click();
  assert.equal((await requests()).filter(call => call.payload.operation === "stop").length,0);
  await button("Restart").click();
  await page.getByRole("dialog",{name:"Confirm resource action"}).getByRole("button",{name:"Confirm",exact:true}).click();
  await expect.poll(async()=> (await requests()).filter(call => call.payload.operation === "restart").length).toBe(1);
  await operations.getByRole("combobox",{name:/^Resources/}).selectOption("pods");
  await button("Refresh resources").click();
  await expect(operations.getByText("demo",{exact:true})).toBeVisible();
  await button("Describe").click();
  await expect(operations.locator("pre")).toContainText("hello resource");

  await button("Multi-execution").click();
  await operations.getByRole("checkbox").first().check();
  await operations.getByRole("checkbox").nth(1).check();
  await operations.getByLabel("Command",{exact:false}).fill("printf hello");
  await button("Review and run").click();
  await page.getByRole("dialog").getByRole("button",{name:"Confirm",exact:true}).click();
  await expect(operations.locator(".ops-result")).toHaveCount(2);
  const multi = (await requests()).filter(call => call.action === "ops_command");
  assert.equal(new Set(multi.map(call => call.payload.sessionId)).size,2);
  assert.ok(multi.every(call => call.payload.command === "printf hello"));

  await button("Scheduled tasks").click();
  await operations.getByLabel("Task name").fill("Smoke task");
  await operations.getByLabel("Command",{exact:true}).fill("echo scheduled");
  await operations.getByLabel("Delay (minutes)").fill("0");
  await button("Review task").click();
  await page.getByRole("dialog",{name:"Arm scheduled task?"}).getByRole("button",{name:"Confirm",exact:true}).click();
  await expect(operations.locator(".ops-task").filter({hasText:"Smoke task"})).toContainText("completed");
  await operations.getByLabel("Task name").fill("Smoke backup");
  await operations.getByLabel("Task type").selectOption("backup");
  await operations.getByLabel("Source absolute path").fill("/srv/data");
  await operations.getByLabel("Destination folder",{exact:false}).fill("/backups");
  await button("Review task").click();
  await page.getByRole("dialog",{name:"Arm scheduled task?"}).getByRole("button",{name:"Confirm",exact:true}).click();
  await expect(operations.locator(".ops-task").filter({hasText:"Smoke backup"})).toContainText("vexssh-backup-fixture.tar.gz");
  await operations.getByLabel("Task name").fill("Cancelled backup");
  await operations.getByLabel("Delay (minutes)").fill("3");
  await button("Review task").click();
  await page.getByRole("dialog",{name:"Arm scheduled task?"}).getByRole("button",{name:"Confirm",exact:true}).click();
  const cancelled = operations.locator(".ops-task").filter({hasText:"Cancelled backup"});
  await cancelled.getByRole("button",{name:"Stop schedule"}).click();
  await expect(cancelled).toContainText("stopped");
  assert.equal((await requests()).filter(call => call.action === "ops_backup").length,1);

  await button("Jump hosts").click();
  await expect(operations.getByText("Available hosts",{exact:true})).toBeVisible();
  await operations.getByRole("button",{name:"Configure jump host"}).first().click();
  await expect(page.getByRole("dialog",{name:"Edit host",exact:true})).toBeVisible();
  await page.keyboard.press("Escape");
  return { resourceActions:true, multiExecution:true, scheduler:true, backup:true, jumpHostEditor:true };
}
