import assert from "node:assert/strict";
import { resolve } from "node:path";

export async function exerciseHostCards({page, expect, fixture, nav, directory}) {
  const [first, second] = fixture.state_load.hosts;
  const sidebar = page.locator(".sidebar");
  const hostGrid = page.locator(".hosts-page .connections-grid");
  const open = name => hostGrid.getByRole("button", {name, exact:true});
  const menu = name => open("Actions for " + name);
  const attempts = () => page.evaluate(() => window.fixture.calls.filter(call => call.args?.action === "ssh_connect").length);
  const start = await attempts();
  await page.setViewportSize({width:1380,height:900});
  if (await sidebar.isHidden()) await page.getByRole("button", {name:"Sidebar", exact:true}).click();
  await nav("Hosts").click();
  await expect(nav("Hosts")).toHaveAttribute("aria-current","page");
  await expect(hostGrid.locator("article")).toHaveCount(fixture.state_load.hosts.length);
  await expect(hostGrid.locator(".connection-card-address").first()).toHaveCSS("font-size", "12px");
  await expect(hostGrid.locator(".env-production").first()).toHaveCSS("font-size", "11px");
  const checkFit = () => page.evaluate(() => {
    const main = document.querySelector(".hosts-page");
    const sidebar = document.querySelector(".sidebar");
    const hostGrid = main.querySelector(".connections-grid").getBoundingClientRect();
    const rectangles = [...main.querySelectorAll(".connection-card")].map(card => card.getBoundingClientRect());
    return {body:document.documentElement.scrollWidth, viewport:innerWidth, content:main.scrollWidth,
      main:main.clientWidth, columns:new Set(rectangles.map(r => Math.round(r.left))).size,
      fits:rectangles.every(r => r.left >= sidebar.getBoundingClientRect().right && r.right <= innerWidth && r.right <= hostGrid.right + 1)};
  });
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
  let fit = await checkFit();
  assert(fit.fits && fit.body === fit.viewport && fit.content <= fit.main && fit.columns >= 2, JSON.stringify(fit));
  if (directory) await page.screenshot({path:resolve(directory,"vexssh-hosts-dark.png"),animations:"disabled"});

  const initialWorkspace = fixture.state_load.workspaces[0].name;
  const status = page.locator(".workspace-indicator");
  await expect(status).toContainText(initialWorkspace);
  await sidebar.getByRole("button", {name:"Create workspace", exact:true}).click();
  let dialog = page.getByRole("dialog", {name:"Create workspace"});
  await dialog.getByLabel("Workspace name").fill("Support");
  await dialog.getByRole("button", {name:"Create workspace"}).click();
  await expect(status).toContainText("Support");
  const actions = sidebar.getByRole("button", {name:"Workspace actions"});
  await actions.click();
  await page.getByRole("menuitem", {name:"Rename workspace"}).click();
  dialog = page.getByRole("dialog", {name:"Rename workspace"});
  await dialog.getByLabel("Workspace name").fill("Support West");
  await dialog.getByRole("button", {name:"Save name"}).click();
  await expect(status).toContainText("Support West");
  await actions.click();
  await page.getByRole("menuitem", {name:"Delete workspace"}).click();
  dialog = page.getByRole("dialog", {name:"Delete workspace?"});
  await dialog.getByRole("button", {name:"Cancel"}).click();
  await expect(status).toContainText("Support West");
  await actions.click();
  await page.getByRole("menuitem", {name:"Delete workspace"}).click();
  await dialog.getByRole("button", {name:"Delete workspace"}).click();
  await expect(status).toContainText(initialWorkspace);

  await page.getByRole("button", {name:"View options", exact:true}).click();
  await page.getByRole("button", {name:"List", exact:true}).click();
  const table = page.getByRole("table", {name:"Saved hosts"});
  await expect(table.getByRole("columnheader", {name:"Last connected"})).toBeVisible();
  await expect(table.locator(".host-address").first()).toHaveCSS("font-size", "12px");
  await expect(table.locator(".env-production").first()).toHaveCSS("font-size", "11px");
  for (const width of [760, 1024, 1536]) {
    await page.setViewportSize({width,height:width === 760 ? 560 : 850});
    const geometry = await table.evaluate(element => ({
      overflow: element.scrollWidth - element.clientWidth,
      tallest: Math.max(...[...element.querySelectorAll(".connection-row")].map(row => row.offsetHeight)),
      names: [...element.querySelectorAll(".host-row-name strong")].every(el => el.offsetHeight <= 23),
    }));
    assert(geometry.overflow <= 1 && geometry.tallest <= 64 && geometry.names, JSON.stringify({width,geometry}));
  }
  await table.getByRole("button",{name:first.name, exact:true}).click({button:"right"});
  await page.getByRole("menuitem",{name:"Server notes"}).click();
  const notes = page.getByRole("dialog",{name:"Server notes · " + first.name});
  await notes.getByRole("textbox").fill("Check service logs before restart.");
  await notes.getByRole("button",{name:"Save notes"}).click();
  await expect(notes).toBeHidden();
  await expect.poll(() => page.evaluate(() => fixture.config.hosts[0].notes)).toBe("Check service logs before restart.");
  await expect(table.locator('[aria-label="Has notes"]')).toHaveCount(1);
  await page.setViewportSize({width:1380,height:900});
  await table.getByRole("button", {name:"Edit " + first.name}).focus();
  await page.keyboard.press("Enter");
  const editDialog = page.getByRole("dialog", {name:"Edit host"});
  await expect(editDialog).toBeVisible();
  await editDialog.getByRole("button", {name:"Cancel"}).click();
  await expect(editDialog).toBeHidden();
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem("vexssh.host-layout.v1.fixture-workspace.Hosts")).mode)).toBe("list");
  assert.equal(await page.evaluate(() => fixture.config.settings.hostView), "cards", "An individual layout must not change another workspace's default");
  await nav("Favorites").click();
  await nav("Hosts").click();
  await expect(table).toBeVisible();
  await page.getByRole("button", {name:"View options", exact:true}).click();
  await page.getByRole("button", {name:"Cards", exact:true}).click();

  await open(second.name).focus();
  await page.keyboard.press("Tab");
  await expect(menu(second.name)).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem",{name:"Add favorite"}).press("Enter");
  await expect.poll(() => page.evaluate(id => window.fixture.config.hosts.find(host => host.id === id).favorite, second.id)).toBe(true);
  await expect(menu(second.name)).toBeFocused();
  await nav("Favorites").press("Enter");
  await expect(open(second.name)).toBeVisible();
  await nav("Hosts").press("Enter");
  await menu(second.name).press("Enter");
  await page.getByRole("menuitem",{name:"Select host"}).press("Enter");
  const checkbox = name => hostGrid.getByRole("checkbox",{name:"Select " + name, exact:true});
  await expect(checkbox(second.name)).toBeChecked();
  await checkbox(first.name).press("Space");
  await expect(page.locator(".selection-bar")).toContainText("2 selected");
  await page.getByRole("button",{name:"Add tag",exact:true}).click();
  dialog = page.getByRole("dialog", {name:"Add tag"});
  await dialog.getByLabel("Tag", {exact:true}).fill("ops");
  await dialog.getByRole("button", {name:"Apply"}).click();
  await expect.poll(() => page.evaluate(() => fixture.config.hosts.filter(h => h.tags.includes("ops")).length)).toBeGreaterThanOrEqual(2);
  await menu(second.name).press("Enter");
  await page.getByRole("menuitem",{name:"Select host"}).press("Enter");
  await page.getByRole("button",{name:"Clear",exact:true}).press("Enter");
  await expect(page.locator(".selection-bar")).toHaveCount(0);
  await menu(second.name).press("Enter");
  await page.keyboard.press("Escape");
  await expect(menu(second.name)).toBeFocused();
  assert.equal(await attempts(), start, "Favorite, select and dismiss must not start an SSH connection");

  await nav("Switch to light mode").click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe("light");
  await page.setViewportSize({width:760,height:650});
  fit = await checkFit();
  assert(fit.fits && fit.body === fit.viewport && fit.content <= fit.main, JSON.stringify(fit));
  await nav("Collapse sidebar").click();
  await expect(nav("Expand sidebar")).toBeVisible();
  await page.getByRole("button",{name:"Switch workspace",exact:true}).press("Enter");
  await expect(page.getByRole("menuitemradio",{name:fixture.state_load.workspaces[0].name})).toHaveAttribute("aria-checked","true");
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"Quick connect",exact:true}).press("Enter");
  await expect(page.getByRole("dialog",{name:"Quick connect"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await open(second.name).focus();
  await page.mouse.move(755,640);
  await page.evaluate(() => {document.querySelector(".sidebar").scrollTop=0; document.activeElement?.blur();});
  fit = await checkFit();
  assert(fit.fits && fit.body === fit.viewport && fit.content <= fit.main, JSON.stringify(fit));
  if (directory) await page.screenshot({path:resolve(directory,"vexssh-hosts-light-narrow.png"),animations:"disabled"});
  assert.equal(await attempts(), start);
  await open(second.name).press("Enter");
  await expect.poll(attempts).toBe(start + 1);
  await expect(page.getByRole("tab",{name:second.name,exact:true})).toHaveAttribute("aria-selected","true");
  return {darkDesktop:true, lightMinWidth:true, keyboardConnectsOnce:true, menuAndSelectionNoSSH:true};
}
