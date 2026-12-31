import assert from "node:assert/strict";
import { resolve } from "node:path";

export async function exerciseStartup({page, expect, fixture, directory}) {
  const [saved] = fixture.state_load.hosts;
  const dialog = page.getByRole("dialog");
  const button = (name, scope=dialog) => scope.getByRole("button", {name, exact:true});
  const tab = name => dialog.getByRole("tab", {name, exact:true});
  const input = name => dialog.getByRole("textbox", {name, exact:true});
  const command = input("Startup command");
  const save = button("Save host");
  const freshName = "Analytics lab";
  const custom = "cd /srv/build\npwd\nls -la";
  const host = name => page.evaluate(name => window.fixture.config.hosts.find(h => h.name === name), name);
  const calls = action => page.evaluate(action => window.fixture.calls.filter(c =>
    c.args?.action === action).map(c => c.args.payload), action);
  async function menu(name, action) {
    await button("Actions for " + name, page).click();
    await page.getByRole("menuitem",{name:action, exact:true}).click();
  }
  async function edit(name, choice) {
    await menu(name, "Edit host");
    await tab("Startup").click();
    await expect(button(choice)).toHaveAttribute("aria-pressed", "true");
  }
  async function saveAs(name, value) {
    await save.click();
    await expect(dialog).toBeHidden();
    assert.equal((await host(name)).startupCommand ?? "", value);
  }
  async function paste(text) {
    await command.evaluate((el, text) => {
      el.focus();
      el.select();
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", text);
      const event = new ClipboardEvent("paste",{clipboardData,bubbles:true,cancelable:true});
      // Synthetic paste has no default browser action. Insert the text only
      // if the app allows it, without reading or touching the OS clipboard.
      if (el.dispatchEvent(event)) document.execCommand("insertText", false, text);
    }, text);
  }
  async function checkLayout(label) {
    for (const width of [760,1440]) {
      await page.setViewportSize({width, height:width === 760 ? 560 : 900});
      await page.evaluate(() => document.fonts.ready);
      const overflow = await dialog.evaluate(el => [el,...el.querySelectorAll(".modal-body[data-state=active]")]
        .map(node => node.scrollWidth - node.clientWidth));
      assert(overflow.every(px => px <= 1), JSON.stringify({label,width,overflow}));
      await expect(save).toBeInViewport();
      if (directory) await page.screenshot({path:resolve(directory,"startup-"+label+"-"+width+".png"),animations:"disabled"});
    }
  }

  // Required connection fields must still be reachable from the Startup panel.
  await button("New host",page).click();
  await tab("Startup").click();
  await expect(button("Off")).toHaveAttribute("aria-pressed","true");
  await save.click();
  await expect(tab("Connection")).toHaveAttribute("aria-selected","true");
  await expect(input("Host name")).toBeFocused();
  await input("Host name").fill(freshName);
  await input("Hostname / IP address").fill("analytics.example.invalid");
  await input("Username").fill("tester");
  await tab("Startup").click();
  await button("Linux / macOS").click();
  await expect(button("Linux / macOS")).toHaveAttribute("aria-pressed","true");
  await checkLayout("preset");
  await tab("Connection").click();
  await expect(input("Host name")).toHaveValue(freshName);
  await expect(input("Hostname / IP address")).toHaveValue("analytics.example.invalid");
  await expect(input("Username")).toHaveValue("tester");
  await tab("Startup").click();
  await expect(button("Linux / macOS")).toHaveAttribute("aria-pressed","true");
  await saveAs(freshName,"clear");
  await edit(freshName,"Linux / macOS");
  await button("Windows").click();
  await saveAs(freshName,"cls");
  await page.reload();
  await edit(freshName,"Windows");
  await button("Off").click();
  await saveAs(freshName,"");
  await page.reload();
  await edit(freshName,"Off");
  await button("Custom").click();
  await expect(save).toBeDisabled();
  await command.fill("   ");
  await expect(save).toBeDisabled();
  await command.fill(custom);
  await tab("Connection").click();
  await dialog.getByRole("combobox",{name:/^Environment/}).selectOption("production");
  await expect(save).toBeDisabled();
  await button("Review startup").click();
  const review = dialog.getByRole("checkbox",{name:/I reviewed/});
  await review.check();
  await expect(save).toBeEnabled();
  await command.fill("pwd");
  await expect(review).not.toBeChecked();
  await expect(save).toBeDisabled();
  await review.check();
  await tab("Connection").click();
  await input("Hostname / IP address").fill("another.example.invalid");
  await expect(save).toBeDisabled();
  await tab("Startup").click();
  await expect(review).not.toBeChecked();
  await button("Cancel").click();
  await expect(dialog).toBeHidden();
  assert.equal((await host(freshName)).startupCommand ?? "","");
  assert.equal((await host(freshName)).hostname, "analytics.example.invalid");

  // Preserve a pre-existing command through an unrelated edit and a canceled one.
  await menu(saved.name, "Edit host");
  await input("Notes").fill("Development only");
  await saveAs(saved.name, saved.startupCommand);
  await edit(saved.name,"Custom");
  await expect(command).toHaveValue(saved.startupCommand);
  await command.fill(custom);
  await button("Cancel").click();
  await expect(dialog).toBeHidden();
  await edit(saved.name,"Custom");
  await expect(command).toHaveValue(saved.startupCommand);

  const boundary = "é".repeat(2048);
  await command.fill(boundary);
  await expect(dialog.getByText("4096 / 4096 bytes",{exact:true})).toBeVisible();
  await expect(save).toBeEnabled();
  await command.fill(boundary + "a");
  await expect(command).toHaveAttribute("aria-invalid","true");
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(save).toBeDisabled();
  await paste(custom.replaceAll("\n", "\r\n"));
  await expect(command).toHaveValue(custom);
  await expect(save).toBeEnabled();
  // Send clipboard data before the textarea normalizes lone CR characters to LF.
  for (const control of ["\r","\x1b","\t","\x7f"]) {
    await command.fill("pwd " + control.charCodeAt(0));
    await expect(save).toBeEnabled();
    await paste("pwd" + control + "ls");
    await expect(save).toBeDisabled();
    await expect(dialog.getByRole("alert")).toBeVisible();
  }
  await command.fill(custom);
  await expect(save).toBeEnabled();
  await checkLayout("custom");
  await tab("Connection").click();
  await expect(input("Notes")).toHaveValue("Development only");
  await tab("Startup").click();
  await expect(command).toHaveValue(custom);
  await saveAs(saved.name,custom);
  assert.deepEqual(await calls("ssh_connect"),[]);
  await page.reload();
  await edit(saved.name,"Custom");
  await expect(command).toHaveValue(custom);
  await button("Cancel").click();
  await expect(dialog).toBeHidden();

  // Each route starts on a clean fixture to force a fresh SSH connection.
  await menu(saved.name, "Open SFTP");
  await expect(page.locator('[data-file-side="remote"]:visible')).toBeVisible();
  const connectFlags = async () => (await calls("ssh_connect")).filter(p => !p.verifyOnly)
    .map(p => [p.hostId,p.skipStartup]);
  assert.deepEqual(await connectFlags(),[[saved.id,true]]);
  assert.deepEqual(await calls("ssh_write"),[]);
  await page.reload();
  await button(saved.name,page.locator(".hosts-page")).click();
  await expect(page.locator(".terminal-pane.focused .xterm-helper-textarea")).toBeFocused();
  assert.deepEqual(await connectFlags(),[[saved.id,false]]);
  assert.deepEqual(await calls("ssh_write"),[]);
  return {startupPresets:3, customMultiline:true, invalidControlCharacters:true,
    byteLimit:4096, savedOnReload:true, productionReview:true, sftpSkipsStartup:true};
}
