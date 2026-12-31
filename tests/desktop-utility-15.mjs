import assert from "node:assert/strict";

export async function exerciseUtility15({page,expect,nav,fixture}) {
  await page.evaluate(() => {
    const api=window.__TAURI_INTERNALS__, original=api.invoke.bind(api);
    window.ftpCalls=[];
    api.invoke=(command,args)=>{
      if(args?.action?.startsWith("ftp_")) {
        window.ftpCalls.push({action:args.action,payload:args.payload});
        if(args.action==="ftp_list")return Promise.resolve(args.payload.remotePath==="/" ? ["folder","test.txt"] : ["nested.txt"]);
        return Promise.resolve({id:args.action,status:"queued"});
      }
      if(command==="plugin:dialog|save")return Promise.resolve("C:\\fixture\\new.txt");
      if(command==="plugin:dialog|open")return Promise.resolve("C:\\fixture\\upload.txt");
      return original(command,args);
    };
  });
  await nav("Tools section").click();
  await nav("FTP / FTPS").click();
  await page.getByLabel("Host",{exact:true}).fill("ftp.example.test");
  await page.getByLabel("Username",{exact:true}).fill("fixture");
  await page.getByLabel("Password",{exact:true}).fill("fixture-only");
  await page.locator(".utility-form select").selectOption("ftp");
  const browse=page.getByRole("button",{name:"Browse",exact:true});
  await expect(browse).toBeDisabled();
  await page.getByLabel("Allow unencrypted FTP credentials and data for this connection").check();
  await browse.click();
  await page.getByRole("button",{name:"folder",exact:true}).click();
  await page.getByRole("button",{name:"Open folder",exact:true}).click();
  await expect(page.getByRole("button",{name:"nested.txt",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Parent folder",exact:true}).click();
  await page.getByRole("button",{name:"test.txt",exact:true}).click();
  await page.getByRole("button",{name:"Download file",exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.ftpCalls.some(c=>c.action==="ftp_download"))).toBe(true);
  await page.getByRole("button",{name:"Upload file",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"Upload to FTP server?"})).toBeVisible();
  await page.getByRole("dialog",{name:"Upload to FTP server?"}).getByRole("button",{name:"Upload",exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.ftpCalls.some(c=>c.action==="ftp_upload"&&c.payload.confirmed&&!!c.payload.workspace))).toBe(true);
  await page.getByRole("button",{name:/^Notifications/}).click();
  await expect(page.getByRole("dialog",{name:"Notifications"})).toContainText("FTP upload queued");
  await page.getByRole("button",{name:"Clear history",exact:true}).click();
  await expect(page.getByText("You're all caught up")).toBeVisible();
  await page.getByRole("button",{name:"Done",exact:true}).click();
  await nav("Hosts").click();
  await page.getByRole("button",{name:fixture.state_load.hosts[0].name,exact:true}).click();
  const sidebar=page.getByRole("button",{name:"Sidebar",exact:true});
  await expect(page.getByRole("tab",{name:fixture.state_load.hosts[0].name,exact:true})).toBeVisible();
  await expect(sidebar).toBeVisible();
  await sidebar.click();
  await nav("Hosts").click();
  const widgets=page.getByRole("region",{name:"Server widgets"});
  await expect(widgets).toBeVisible();
  await expect(widgets.getByRole("progressbar",{name:"CPU utilization"})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>window.fixture.calls.some(c=>c.args?.action==="monitor"))).toBe(true);
  await widgets.getByRole("button",{name:"Monitoring",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Server monitoring",exact:true})).toBeVisible();
  assert.ok(await page.evaluate(()=>window.ftpCalls.some(c=>c.action==="ftp_list" && c.payload.remotePath==="/folder")));
  return {ftpBrowse:true,ftpUploadDownload:true,notifications:true,metrics:true};
}
