import assert from "node:assert/strict";

export async function exerciseProjects({page,expect,nav}) {
  await nav("Hosts").click();
  const actions = () => page.evaluate(() => fixture.calls.map(call => call.args?.action));
  await page.evaluate(() => {
    const ipc=window.__TAURI_INTERNALS__, original=ipc.invoke.bind(ipc);
    ipc.invoke=async (command,args={})=>{
      if(command!=="request" || !["db_prepare_connect","db_connect","db_objects","db_disconnect","local_shell_open","local_shell_resize","local_shell_close"].includes(args.action))
        return original(command,args);
      window.fixture.calls.push({command,args:structuredClone(args)});
      if(args.action==="db_prepare_connect") return {id:"project-prepare"};
      if(args.action==="db_connect") return {id:"project-db",readOnly:true};
      if(args.action==="db_objects") return [];
      return null;
    };
  });
  await page.getByRole("button",{name:"View options",exact:true}).click();
  await page.getByRole("button",{name:"Machines",exact:true}).click();
  const machines=page.getByLabel("Saved machines");
  await expect(machines.getByRole("heading",{name:"key.example.invalid"})).toBeVisible();
  await expect(machines.getByRole("heading",{name:"This computer"})).toBeVisible();
  await expect(machines.getByText("Other console")).toHaveCount(0);
  const search=page.getByRole("textbox",{name:"Search hosts"});
  for (const [term, count] of [["SFTP",2],["PowerShell",1],["not-a-host",0]]) {
    await search.fill(term);
    await expect(machines.locator(".machine-card")).toHaveCount(count);
    await expect(page.locator(".hosts-page .host-count")).toHaveText(String(count));
  }
  await machines.getByRole("button",{name:"Reset search and filters"}).click();
  await machines.getByRole("button",{name:"Server notes for Lab desktop"}).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Demo RDP notes");
  await page.getByRole("button",{name:"Save notes"}).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await nav("Favorites").click();
  await nav("Hosts").click();
  await expect(machines).toBeVisible();
  await machines.getByRole("button",{name:"Server notes for Lab desktop"}).click();
  await expect(page.getByRole("dialog").getByRole("textbox")).toHaveValue("Demo RDP notes");
  await page.getByRole("dialog").getByRole("button",{name:"Cancel"}).click();
  const workspace=page.getByRole("combobox",{name:"Workspace",exact:true});
  await workspace.selectOption("fixture-other-profiles");
  await expect(page.locator(".hosts-page .connections-grid")).toBeVisible();
  await workspace.selectOption("fixture-workspace");
  await expect(machines).toBeVisible();
  await page.getByRole("button",{name:"More host actions",exact:true}).click();
  await page.getByRole("button",{name:"Projects",exact:true}).click();
  await page.getByRole("button",{name:"New launch set"}).click();
  const editor=page.getByRole("dialog",{name:"Edit launch set"});
  await editor.getByLabel("Project name").fill("Lab tools");
  for (const name of [/Fixture key host SSH/,/Lab desktop RDP/,/File database Database/,/Rack console Serial/,/PowerShell Local shell/])
    await editor.getByRole("checkbox",{name}).check();
  await editor.getByRole("button",{name:"Save launch set"}).click();
  await page.getByRole("button",{name:"Launch Lab tools"}).click();
  const ordered = ["ssh_connect","rdp_open","db_connect","serial_open","local_shell_open"];
  await expect.poll(async()=>[...new Set((await actions()).filter(a=>ordered.includes(a)))]).toEqual(ordered);
  await expect(page.getByRole("button",{name:/Lab tools.*Stop/})).toHaveCount(0);
  const strip = page.getByRole("tablist", {name:"Terminal sessions"});
  await expect(strip.getByRole("tab")).toHaveCount(5);
  await expect(strip.getByRole("tab",{selected:true})).toHaveAccessibleName("PowerShell");
  const tabNames = () => strip.getByRole("tab").evaluateAll(tabs => tabs.map(tab => tab.getAttribute("aria-label")));
  await expect.poll(tabNames).toEqual(["Fixture key host","Lab desktop","File database","Rack console","PowerShell"]);
  await strip.getByRole("tab",{name:"Rack console",exact:true}).click();
  await expect(strip.getByRole("tab",{selected:true})).toHaveAccessibleName("Rack console");
  await expect(page.getByRole("region",{name:/^Serial terminal /})).toBeVisible();
  await strip.getByRole("tab",{name:"File database",exact:true}).click();
  await expect(strip.getByRole("tab",{selected:true})).toHaveAccessibleName("File database");
  await expect(page.getByRole("region",{name:"Database session File database"})).toBeVisible();
  const openMachines = async () => {
    const trigger = page.getByRole("button",{name:"Sidebar", exact:true});
    if (await trigger.isVisible()) await trigger.click();
    await nav("Hosts").click();
    await expect(machines.locator(".machine-session")).toHaveCount(5);
  };
  for (const name of ["PowerShell","Lab desktop","Rack console","File database","Fixture key host"]) {
    await openMachines();
    await machines.locator(".machine-session").filter({hasText:name}).click();
    await expect(strip.getByRole("tab",{selected:true})).toHaveAccessibleName(name);
  }
  await openMachines();
  await machines.getByRole("button",{name:"Open SFTP for Fixture key host",exact:true}).click();
  await expect(page.locator('[data-file-side="remote"]:visible')).toBeVisible();
  await expect(strip.getByRole("tab")).toHaveCount(5);
  await expect.poll(async()=> (await actions()).filter(a=>ordered.includes(a))).toEqual(ordered);
  assert.equal((await actions()).filter(a=>a==="ssh_write").length,0);
  return { machineCatalog:true, exactWorkspace:true, savedMultiProtocolLaunch:ordered };
}
