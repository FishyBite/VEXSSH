import assert from "node:assert/strict";

export async function exerciseUi161({page, expect, nav}) {
  const button = (name, scope=page) => scope.getByRole("button",{name,exact:true});
  const workspace = page.getByRole("combobox",{name:"Workspace",exact:true});
  const sessions = () => page.evaluate(() => [...window.fixture.sessions.values()]);
  const writes = () => page.evaluate(() => window.fixture.calls.filter(c => c.args?.action === "ssh_write").length);
  const search = page.getByRole("textbox",{name:"Search commands"});
  await expect(page.locator(".hosts-page .connection-row")).toHaveCount(17);
  await nav("Settings").click();
  const mac = page.locator('[data-window-option="macos"]');
  await mac.click();
  await nav("Hosts").click();
  await nav("Settings").click();
  await expect(mac).toHaveAttribute("aria-pressed","true");
  await button("General").click();
  await button("Export configuration").click();
  const backup = page.getByRole("dialog");
  await backup.locator('input[type="password"]').fill("temporary fixture");
  await button("Cancel",backup).click();
  await button("Restore configuration").click();
  await expect(backup.locator('input[type="password"]')).toHaveValue("");
  await button("Cancel",backup).click();
  await button("Appearance").click();
  await page.locator(".workspace-personalization summary").click();
  await page.getByRole("checkbox",{name:"VNC",exact:true}).uncheck();
  await page.getByLabel("Workspace accent",{exact:true}).fill("#18ad8f");
  await button("Save changes").click();
  await expect(nav("VNC")).toHaveCount(0);
  await workspace.selectOption("workshop");
  await expect(nav("VNC")).toBeVisible();
  await workspace.selectOption("fixture-workspace");
  await expect(nav("VNC")).toHaveCount(0);
  await nav("Hosts").click();
  await button("Quick connect").click();
  await search.fill("East");
  await expect(page.getByText("Choose a match first")).toBeVisible();
  await search.press("Enter");
  await expect(search).toBeVisible();
  assert.deepEqual(await sessions(),[]);
  await search.fill("East 201");
  await search.press("Enter");
  const terminal = page.locator(".terminal-pane.focused .xterm-helper-textarea");
  await expect(terminal).toBeFocused();
  assert.deepEqual(await sessions(),["east-201"]);
  await page.evaluate(() => {
    const ipc=window.__TAURI_INTERNALS__;
    const invoke=ipc.invoke.bind(ipc);
    ipc.invoke=(cmd,args={})=>args.action==="clipboard_read_text" ? Promise.resolve("echo first\necho second") : invoke(cmd,args);
  });
  const before = await writes();
  await page.keyboard.press("Control+v");
  const review = page.getByRole("dialog",{name:"Paste multiple lines into production?"});
  await button("Cancel",review).click();
  await expect(terminal).toBeFocused();
  assert.equal(await writes(),before);
  await page.keyboard.press("Control+v");
  await button("Paste on production",review).click();
  await expect.poll(writes).toBe(before+1);
  await expect(terminal).toBeFocused();
  await page.keyboard.press("Control+Shift+j");
  const command = page.getByRole("combobox",{name:"Command",exact:true});
  await command.fill("echo reviewed");
  await button("Send").click();
  const commandReview = page.getByRole("dialog",{name:"Send command to production?"});
  await button("Cancel",commandReview).click();
  await expect(command).toHaveValue("echo reviewed");
  assert.equal(await writes(),before+1);
  await button("Send").click();
  await button("Send to production",commandReview).click();
  await expect.poll(writes).toBe(before+2);
  await expect(command).toHaveValue("");
  await button("Sidebar").click();
  await nav("Hosts").click();
  await workspace.selectOption("workshop");
  await expect(page.getByRole("tab",{name:"East 201"})).toHaveCount(0);
  await page.keyboard.press("Control+Shift+p");
  await page.getByLabel("Include sessions from other workspaces").check();
  await search.fill("East 201");
  await search.press("Enter");
  await expect(terminal).toBeFocused();
  assert.deepEqual(await sessions(),["east-201"]);
  await page.evaluate(()=>window.fixture.emit("transfer-progress", {
    id:"done-161",sessionId:[...window.fixture.sessions.keys()][0],status:"completed",direction:"download",
    source:"/demo/finished.txt",destination:"C:\\demo\\finished.txt",protocol:"sftp",
    totalBytes:1,transferredBytes:1,startedAt:1000,finishedAt:1001
  }));
  await page.getByRole("button",{name:/^Notifications/}).click();
  await button("Open Transfers").click();
  await expect(page.getByText("finished.txt",{exact:true}).first()).toBeVisible();
  await button("Show all transfers").click();
  await expect(button("Show all transfers")).toHaveCount(0);
  // Group the first and last tab. The middle tab must now be on the right.
  for (const name of ["East 204","East 206"]) {
    await page.keyboard.press("Control+Shift+t");
    await search.fill(name);
    await search.press("Enter");
    await expect(page.getByRole("tab",{name,exact:true})).toHaveAttribute("aria-selected","true");
  }
  for (const name of ["East 201","East 206"]) {
    await button("Session menu for "+name).click();
    await page.getByRole("menuitem",{name:/^Tab group/}).click();
    const edit = page.getByRole("dialog",{name:"Tab group"});
    if (name==="East 201") await edit.getByLabel("Group name").fill("Paired");
    else await edit.getByRole("combobox").selectOption({label:"Paired"});
    await button("Save group",edit).click();
  }
  await button("Session menu for East 206").click();
  await page.getByRole("menuitem",{name:"Close tabs to the right"}).click();
  const close = page.getByRole("dialog",{name:/Close 1 tab/});
  await expect(close).toContainText("East 204");
  await button("Close tabs",close).click();
  await expect.poll(sessions).toEqual(["east-201","east-206"]);
  await expect.poll(()=>page.evaluate(()=>Object.keys(window.fixture.config.libraries["terminal.layout.v1"].byWorkspace).sort()))
    .toEqual(["fixture-workspace","workshop"]);
  await page.reload();
  await expect(nav("Hosts")).toHaveAttribute("aria-current","page");
  await expect(nav("VNC")).toHaveCount(0);
  assert.deepEqual(await sessions(),[]);
  await nav("Terminal").click();
  await expect(page.getByRole("tab",{name:"East 201",exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Ready to reconnect"})).toBeVisible();
  await expect(button("Collapse tab group Paired")).toBeVisible();
  assert.deepEqual(await sessions(),[]);
  return {groupedClose:true,settings:true,ambiguity:true,production:true,resume:true,notification:true,dashboard:true};
}
