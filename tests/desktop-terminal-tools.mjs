import assert from "node:assert/strict";

export async function exerciseTerminalTools({page, expect, fixture}) {
  const button = (name, scope = page) => scope.getByRole("button", {name, exact:true});
  const row = page.locator("#terminal-tools-row");
  const tools = button("Terminal tools");
  const shell = page.locator(".terminal-pane.focused .xterm-helper-textarea");
  const pane = page.locator(".terminal-pane.focused");
  const drawer = page.locator("#terminal-file-drawer");
  const chord = "Control+Shift+k";
  const calls = action => page.evaluate(type => window.fixture.calls.filter(c => c.args?.action === type).map(c => c.args.payload),action);
  await button(fixture.state_load.hosts[0].name, page.locator(".connection-card")).click();
  await expect(shell).toBeFocused();
  await expect(row).toBeHidden();
  await expect(tools).toHaveAttribute("aria-expanded","false");
  const session = await pane.getAttribute("data-session-id");
  await expect(drawer).toBeVisible();
  const bounds = async () => [await pane.boundingBox(),await drawer.boundingBox()];
  const original = await bounds();
  const writes = await calls("ssh_write");
  await tools.click();
  await expect(row).toHaveAttribute("data-pinned","false");
  await expect(shell).toBeFocused();
  assert.deepEqual(await bounds(), original);
  await expect(row).toBeHidden({timeout:5500});
  await expect(shell).toBeFocused();
  assert.deepEqual(await bounds(), original);

  await page.keyboard.press(chord);
  await expect(button("Search", row)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(shell).toBeFocused();
  await expect(row).toBeHidden();
  assert.deepEqual(await calls("ssh_write"),writes);
  await tools.click();
  await page.keyboard.type("t");
  await expect(row).toBeHidden();
  await expect.poll(async () => (await calls("ssh_write")).at(-1)).toEqual({sessionId:session,data:"t"});

  await tools.click();
  await button("More terminal actions").click();
  const item = page.getByRole("menuitem",{name:"Command history…",exact:true});
  await expect(item).toBeVisible();
  // The Radix menu lives outside the toolbar. Using it must suspend auto-hide.
  await page.waitForTimeout(3100);
  await expect(item).toBeVisible();
  await page.keyboard.press("Escape");
  await button("Search",row).click();
  const input = page.getByRole("textbox",{name:"Search terminal output"});
  await expect(input).toBeFocused();
  await expect(row).toBeHidden();
  await page.keyboard.press(chord);
  await expect(input).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(shell).toBeFocused();

  await tools.click();
  await button("Pin terminal tools").click();
  await expect(row).toHaveAttribute("data-pinned","true");
  await page.keyboard.press(chord);
  await expect(button("Search",row)).toBeFocused();
  await page.keyboard.press(chord);
  await expect(shell).toBeFocused();
  await expect(row).toBeVisible();
  const modes = page.getByRole("group",{name:"Session view"});
  await button("SFTP",modes).click();
  await expect(row).toBeHidden();
  await button("Terminal",modes).click();
  await expect(shell).toBeFocused();
  await expect(row).toBeVisible();
  await button("Restore layout").click();
  await button("Unpin terminal tools").click();
  await expect(row).toBeHidden();
  await button("Expand terminal").click();
  await expect(row).toBeVisible();
  await button("Unpin terminal tools").click();
  await expect(row).toBeHidden();
  await button("Restore layout").click();
  await expect(row).toBeHidden();
  for (const width of [960,820,761,760]) {
    await page.setViewportSize({width,height:560});
    await expect.poll(() => page.locator(".terminal-topline").evaluate(el =>
      el.clientWidth >= el.scrollWidth && el.querySelector(".terminal-tabs").clientWidth >= 144,
    )).toBe(true);
    await expect(button("SFTP",modes)).toBeInViewport();
    await expect(button("Expand terminal")).toBeInViewport();
  }
  await page.emulateMedia({reducedMotion:"reduce"});
  await tools.click();
  await expect(row).toHaveCSS("animation-name","none");
  await expect(button("Pin terminal tools")).toBeInViewport();
  assert(await row.evaluate(node => node.scrollWidth <= node.clientWidth));
  await tools.click();
  await expect(row).toBeHidden();
  await expect(shell).toBeFocused();
  assert.deepEqual(await page.evaluate(() => [...window.fixture.sessions.keys()]),[session]);
  assert.deepEqual(await calls("ssh_write"), [...writes,{sessionId:session,data:"t"}]);
  return {idleHide:true, noPaneJump:true, menuSafe:true, keyboardFocus:true, independentPinning:true, reducedMotion:true, narrowTabs:true};
}
