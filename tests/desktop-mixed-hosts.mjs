import assert from "node:assert/strict";

export function prepareMixedHosts(fixture) {
  const config = fixture.state_load;
  const workspace = config.workspaces[0].id;
  const other = "fixture-other-profiles";
  config.settings.sidebarCollapsed = false;
  config.workspaces.push({id:other, name:"Other profiles"});
  const serial = {id:"same-profile-id", workspaceId:workspace, name:"Rack console", port:"COM7",
    baud:115200, dataBits:8, stopBits:1, parity:"none", flow:"none", enter:"cr", localEcho:false};
  const rdp = {id:"same-profile-id", workspaceId:workspace, name:"Lab desktop",
    hostname:"desktop.invalid", port:3391, fullscreen:false};
  config.serialProfiles = [serial, {...serial, id:"serial-other", name:"Other console", workspaceId:other}];
  config.rdpProfiles = [rdp, {...rdp, id:"rdp-other", name:"Other desktop", workspaceId:other}];
  const db = {id:"same-profile-id", name:"File database", presetId:"sqlite", path:"C:\\Fixture\\lab.db"};
  fixture.mixedDbProfiles = {[workspace]:[db], [other]:[{...db, name:"Other database"}]};
}

export async function exerciseMixedHosts({page, expect, fixture, nav}) {
  const grid = page.locator(".hosts-page .connections-grid");
  const open = name => grid.getByRole("button",{name,exact:true});
  const search = page.getByRole("textbox",{name:"Search hosts"});
  const workspace = page.getByRole("combobox",{name:"Workspace",exact:true});
  const records = action => page.evaluate(action => window.fixture.calls
    .filter(call => call.args?.action === action).map(call => call.args.payload), action);
  await nav("Hosts").click();
  await expect(grid.locator("article")).toHaveCount(fixture.state_load.hosts.length + 3);
  const profiles = [["Lab desktop","desktop.invalid"],["Rack console","COM7"],["File database","lab.db"]];
  const icons = new Set([await open(fixture.state_load.hosts[0].name).locator(".connection-card-icon svg").getAttribute("class")]);
  for (const [name,query] of profiles) {
    await search.fill(query);
    await expect(grid.locator("article")).toHaveCount(1);
    const card = open("Connect to " + name);
    await expect(card).toBeVisible();
    icons.add(await card.locator(".connection-card-icon svg").getAttribute("class"));
  }
  assert.equal(icons.size,4,"each connection type should have its own icon");
  await search.fill("");
  await workspace.selectOption("fixture-other-profiles");
  await expect(grid.locator("article")).toHaveCount(3);
  for (const name of ["Other desktop","Other console","Other database"]) await expect(open("Connect to " + name)).toBeVisible();
  for (const [name] of profiles) await expect(open("Connect to " + name)).toHaveCount(0);
  await workspace.selectOption(fixture.state_load.workspaces[0].id);
  await open("Connect to Lab desktop").click();
  await expect(page.getByRole("region",{name:"Remote desktop display"})).toBeVisible();
  const [rdp] = await records("rdp_open");
  assert.equal(rdp.hostname,"desktop.invalid");
  assert.equal(rdp.port,3391);
  await nav("Hosts").click();
  await open("Connect to Rack console").click();
  await expect(page.getByRole("region",{name:"Serial terminal COM7"})).toBeVisible();
  assert.equal((await records("serial_open")).length,1);
  await page.evaluate(() => {
    const ipc=window.__TAURI_INTERNALS__, original=ipc.invoke.bind(ipc);
    ipc.invoke=async (command,args={})=>{
      if(command!=="request" || !["db_prepare_connect","db_connect","db_objects","db_disconnect"].includes(args.action))
        return original(command,args);
      window.fixture.calls.push({command,args:structuredClone(args)});
      if(args.action==="db_prepare_connect") return {id:"fixture-prepare-db"};
      if(args.action==="db_connect") return {id:"fixture-local-db", readOnly:true};
      if(args.action==="db_objects") return [];
      return null;
    };
  });
  await nav("Hosts").click();
  await open("Connect to File database").click();
  await expect(page.getByRole("region",{name:"Database session File database"})).toBeVisible();
  const [db] = await records("db_connect");
  assert.equal(db.path,"C:\\Fixture\\lab.db");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  for (const [type,name] of [["Remote Desktop (RDP)","New Windows"],["Serial port","New UART"],["Database","New SQLite"]]) {
    await nav("Hosts").click();
    await page.getByRole("button",{name:"Choose host type",exact:true}).click();
    await page.getByRole("menuitem",{name:type,exact:true}).click();
    const form=page.getByRole("dialog");
    await form.getByLabel(type==="Database" ? "Connection name" : "Profile name",{exact:true}).fill(name);
    if(type==="Remote Desktop (RDP)") {
      await form.getByLabel("Host",{exact:true}).fill("saved.invalid");
    } else if(type==="Serial port") {
      await form.getByLabel("Serial port",{exact:true}).selectOption("port:COM9");
    } else {
      await form.getByLabel("Database type").selectOption("sqlite");
      await form.getByLabel("Database file").fill("C:\\Fixture\\new.db");
    }
    await form.getByRole("button",{name:"Save profile",exact:true}).click();
    await expect(form).toHaveCount(0);
    await nav("Hosts").click();
    await expect(open("Connect to " + name)).toBeVisible();
  }
  await expect(grid.locator("article")).toHaveCount(fixture.state_load.hosts.length + 6);
  assert.equal((await records("rdp_open")).length,1);
  assert.equal((await records("serial_open")).length,1);
  assert.equal((await records("db_connect")).length,1);
  assert.equal((await records("ssh_connect")).length,0);
}
