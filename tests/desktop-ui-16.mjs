import assert from "node:assert/strict";
import { join } from "node:path";

export function prepareUi16(fixture) {
  const config = fixture.state_load;
  const workspaceId = config.workspaces[0].id;
  config.workspaces[0].name = "Personal";
  config.workspaces.push({id:"workshop", name:"Workshop"});
  config.groups = [{id:"east", name:"East", workspaceId}];
  const address = n => "192.0.2." + n;
  const servers = [204, 206, 202, 203, 205, 201];
  config.hosts = [
    ...servers.map(n => ({...config.hosts[0], id:"east-" + n, name:"East " + n,
      username:"ops-deployment-user", hostname:address(n), groupId:"east", favorite:n === 202})),
    ...["Build","Proxy","Storage","Mail","Gateway","Search","Cache","QA","Backup","Metrics"].map((name,i) =>
      ({...config.hosts[1], id:"lab-" + i, name, username:"team", hostname:address(10+i),
        lastConnected:i<2 ? "2026-12-25T05:00:0" + i + "Z" : undefined})),
    {...config.hosts[0], id:"demo", name:"Workshop SSH", workspaceId:"workshop"},
  ];
  config.rdpProfiles = [{id:"demo-desktop", name:"Studio", workspaceId, hostname:address(50), port:3389, fullscreen:false}];
}

export async function exerciseUi16({page, expect, nav}) {
  const button = (name, scope=page) => scope.getByRole("button", {name, exact:true});
  const cards = page.locator(".hosts-page .connection-card");
  const east = page.locator('[data-host-group-drop="east"] .host-group-heading');
  const search = page.getByRole("textbox",{name:"Search hosts"});
  const quick = page.getByRole("region",{name:"Quick access"});
  const workspace = page.getByRole("combobox",{name:"Workspace",exact:true});
  const waitForLayout = () => page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.querySelector(".sidebar").getAnimations().map(a=>a.finished.catch(()=>{})));
  });
  const noRemoteActivity = async () => assert.equal(await page.evaluate(() =>
    window.fixture.calls.filter(c=>["ssh_connect","rdp_open","ssh_write","ssh_disconnect"].includes(c.args?.action)).length),0);
  await expect(cards).toHaveCount(17);
  await expect(east).toHaveAttribute("aria-expanded","true");
  await expect(page.getByLabel("Sort hosts")).toHaveValue("name");
  await expect(quick).toContainText("East 202");
  await expect(quick).toContainText("Proxy");
  assert.deepEqual((await cards.locator("strong").allTextContents()).slice(0,6),[201,202,203,204,205,206].map(n=>"East "+n));
  await expect(cards.first().locator(".connection-card-address")).toHaveText("192.0.2.201:22");
  await expect(cards.first().locator(".host-user")).toHaveText("ops-deployment-user");
  await expect(cards.first()).not.toContainText("SSH key");
  await page.mouse.move(10,10);
  for (const width of [1536,1024,760]) {
    await page.setViewportSize({width,height:width===760?560:860});
    await waitForLayout();
    const geometry = await page.evaluate(() => {
      const main=document.querySelector(".hosts-page");
      const items=[...main.querySelectorAll(".connection-card-address, .host-user, .connection-card")];
      return {overflow:main.scrollWidth-main.clientWidth, clipped:items.filter(node =>
        node.scrollWidth>node.clientWidth+1 || node.scrollHeight>node.clientHeight+1).map(el=>el.textContent)};
    });
    assert(geometry.overflow<=1 && !geometry.clipped.length,JSON.stringify({width,geometry}));
    if (process.env.VEXSSH_HOST_CAPTURE)
      await page.screenshot({path:join(process.env.VEXSSH_HOST_CAPTURE,"workspace-"+width+".png"),animations:"disabled"});
  }
  await page.setViewportSize({width:1380,height:900});
  await east.click();
  await expect(cards).toHaveCount(11);
  await search.fill("192.0.2.205");
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("East 205");
  await search.clear();
  await expect(cards).toHaveCount(11);
  await page.getByLabel("Sort hosts").selectOption("saved");
  await button("View options").click();
  for (const name of ["Show favorites","Show recent hosts"]) await page.getByLabel(name,{exact:true}).uncheck();
  await page.getByLabel("Show authentication and tags").check();
  await page.keyboard.press("Escape");
  await expect(quick).toHaveCount(0);
  await expect(nav("Tools section")).toHaveAttribute("aria-expanded","false");
  await nav("Tools section").click();
  await nav("Network Toolkit").hover();
  await nav("Pin Network Toolkit").click();
  await expect(nav("Unpin Network Toolkit")).toBeFocused();
  await nav("Tools section").click();
  await expect(nav("Network Toolkit")).toBeVisible();
  await expect(nav("Certificates")).toBeHidden();
  await nav("Workspace section").click();
  await expect(nav("Hosts")).toBeHidden();
  await workspace.selectOption("workshop");
  await expect(cards).toHaveCount(1);
  await expect(nav("Hosts")).toBeVisible();
  await expect(nav("Pinned section")).toHaveCount(0);
  await expect(page.getByLabel("Sort hosts")).toHaveValue("name");
  await workspace.selectOption("fixture-workspace");
  await page.reload();
  await expect(east).toHaveAttribute("aria-expanded","false");
  await expect(page.getByLabel("Sort hosts")).toHaveValue("saved");
  await expect(nav("Workspace section")).toHaveAttribute("aria-expanded","false");
  await expect(nav("Network Toolkit")).toHaveCount(1);
  await nav("Unpin Network Toolkit").focus();
  await page.keyboard.press("Enter");
  await expect(nav("Pin Network Toolkit")).toBeFocused();
  await expect(nav("Tools section")).toHaveAttribute("aria-expanded","true");
  await nav("Workspace section").click();
  await east.click();
  await expect(cards.first()).toContainText("East 204");
  await expect(cards.first()).toContainText("SSH key");
  await expect(quick).toHaveCount(0);
  await button("View options").click();
  await page.getByLabel("Show favorites",{exact:true}).check();
  await page.getByLabel("Show authentication and tags").uncheck();
  await page.keyboard.press("Escape");
  const heights=[];
  for (const density of ["compact","comfortable","spacious"]) {
    await nav("Settings").click();
    await page.getByLabel("Interface density").selectOption(density);
    await page.getByLabel("Reduce interface motion").check();
    await button("Save changes").click();
    await expect(page.locator("html")).toHaveAttribute("data-density",density);
    await nav("Hosts").click();
    await expect(cards).toHaveCount(17);
    await expect(nav("Hosts")).toHaveCSS("transition-duration","0s");
    heights.push((await cards.first().boundingBox()).height);
  }
  assert(heights[0]<heights[1] && heights[1]<heights[2],JSON.stringify(heights));
  await noRemoteActivity();
  await quick.getByRole("button",{name:/^Open favorites host East 202/}).click();
  await expect(page.getByRole("tab",{name:"East 202",exact:true})).toHaveAttribute("aria-selected","true");
  const connects=await page.evaluate(()=>window.fixture.calls.filter(c=>c.args?.action==="ssh_connect").map(c=>c.args.payload.hostId));
  assert.deepEqual(connects,["east-202"]);
  await button("Sidebar").click();
  await nav("Tools section").click();
  await expect(nav("Connections section")).toBeVisible();
  await nav("Pin Transfers").focus();
  await page.keyboard.press("Enter");
  await expect(nav("Unpin Transfers")).toBeVisible();
  await nav("Transfers").click();
  await expect(nav("Transfers")).toHaveAttribute("aria-current","page");
  await nav("Terminal").click();
  await expect(page.locator(".terminal-pane.focused .xterm-helper-textarea")).toBeFocused();
  return {hostCount:17,grouping:true,workspaces:2,pins:true,quickAccess:true,heights,connects};
}
