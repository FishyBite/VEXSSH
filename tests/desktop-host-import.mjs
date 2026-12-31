import assert from "node:assert/strict";

export async function exerciseHostImport({page, expect, nav}) {
  await page.evaluate(() => {
    const ipc = window.__TAURI_INTERNALS__, invoke = ipc.invoke.bind(ipc);
    ipc.invoke = (cmd, args) => args?.action === "ssh_config_preview" ? Promise.resolve({
      path:"C:/Test/.ssh/config", home:"C:/Test", user:"tester", text:"Host edge\nHostName edge.test\nHost api\nHostName api.test\nPort 2222\nProxyJump edge"
    }) : invoke(cmd, args);
  });
  await nav("Hosts").click();
  const button = name => page.getByRole("button", {name, exact:true});
  await button("More host actions").click();
  await button("Import SSH config").click();
  const dialog = page.getByRole("dialog", {name:"Import SSH config"});
  await dialog.getByRole("checkbox", {name:/^edge/}).uncheck();
  await expect(dialog).toContainText("2 new profile(s)");
  await dialog.getByRole("button", {name:"Import selected"}).click();
  const api = page.locator(".connection-card").filter({has:page.getByText("api", {exact:true})});
  await expect(api).toBeVisible();
  assert.equal(await page.evaluate(() => {
    const hosts = window.fixture.config.hosts;
    return hosts.find(h => h.name === "api").jumpHostId === hosts.find(h => h.name === "edge").id;
  }), true);
  await button("Filter hosts").click();
  await button("Production").click(); await expect(api).toHaveCount(0);
  await button("Production").click();
  await page.keyboard.press("Escape");
  await page.getByLabel("Sort hosts").selectOption("name");
  await button("View options").click();
  await button("Group sections").click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", {name:/^Ungrouped/}).click(); await expect(api).toHaveCount(0);
  await page.getByRole("button", {name:/^Ungrouped/}).click(); await expect(api).toBeVisible();
  await nav("Settings").click();
  await page.getByLabel("Interface density").selectOption("compact");
  await page.getByLabel("Custom accent color").fill("#a042a1");
  await button("Save changes").click();
  await expect(page.locator("html")).toHaveAttribute("data-density", "compact");
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--accent"))).toBe("#a042a1");
  await button("Connections").click(); await button("Import SSH config").click();
  await expect(dialog.getByRole("button",{name:"Import selected"})).toBeDisabled();
  await expect(dialog.getByText("Already saved", {exact:true})).toHaveCount(2);
  await dialog.getByRole("button",{name:"Cancel"}).click();
  let requests = 0;
  await page.route("https://api.github.com/repos/FishyBite/VEXSSH/releases/latest", route => {
    requests++;
    return route.fulfill({json:{tag_name:"v9.0.0", draft:false, prerelease:false, body:"Test release notes"}});
  });
  await button("Updates").click();
  assert.equal(requests, 0);
  await button("Check for updates").click();
  await expect(page.getByText("Test release notes", {exact:true})).toBeVisible();
  await expect(button("Restart and install")).toBeVisible();
  await expect(page.getByText("VEXSSH 9.0.0 is ready")).toBeVisible();
  await button("Cancel scheduled update").click();
  await expect(button("Restart and install")).toHaveCount(0);
  assert.equal(requests, 1);
}
