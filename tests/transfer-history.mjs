import assert from "node:assert/strict";

export async function exerciseTransferHistory(page, expect) {
  await page.evaluate(() => {
    const now = Math.floor(Date.now() / 1000);
    const base = {direction:"download", protocol:"sftp", status:"completed", source:"/source/shared.txt",
      destination:"C:/out/shared.txt", totalBytes:1000, transferredBytes:1000, startedAt:now, finishedAt:now};
    const active = {...base, id:"active", direction:"upload", status:"running", finishedAt:null, source:"C:/in/log.txt",
      destination:"/logs/log.txt", transferredBytes:250, speedBytesPerSecond:15, etaSeconds:50};
    fixture.setTransfers([
      {...base, id:"relay", direction:"relay", sourceHostName:"First", destinationHostName:"Second",
        renamedPaths:{[base.destination]:"/moved/shared copy.txt"}},
      {...base, id:"download", durationSeconds:1.25},
      {...base, id:"failed", status:"failed", source:"/dir/error.txt", finishedAt:now-86400*3, error:"Permission denied"},
      active,
    ]);
    fixture.showQueue(true);
  });
  const history = page.locator(".transfers-page");
  const status = history.getByRole("group",{name:"Status", exact:true});
  const direction = history.getByRole("group",{name:"Direction",exact:true});
  const search = history.getByRole("searchbox");
  const button = (scope, name) => scope.getByRole("button", {name,exact:true});
  const row = name => history.getByRole("article", {name,exact:true});
  const relay = row("Host to host shared.txt");
  const downloaded = row("Download shared.txt");
  await expect(history.getByRole("article")).toHaveCount(4);
  await expect(history.locator(".transfer-day > h2")).toHaveCount(2);
  await expect(history.locator(".transfer-day > h2").first()).toHaveText("Today");
  await expect(history.getByRole("progressbar")).toHaveCount(1);
  const upload = row("Upload log.txt");
  await expect(upload.getByRole("progressbar")).toHaveJSProperty("value",25);
  await expect(upload).toContainText("50s left");
  await expect(downloaded).toContainText("1s");
  await expect(status.getByRole("button",{name:/Active\s*1/})).toBeVisible();
  await status.getByRole("button",{name:/Failed\s*1/}).click();
  await expect(history.getByRole("article")).toHaveCount(1);
  await expect(history.getByRole("article")).toContainText("Permission denied");
  await status.getByRole("button",{name:/All\s*4/}).click();
  await button(direction,"Host to host").click();
  await search.fill("moved/SHARED COPY");
  await expect(history.getByRole("article")).toHaveCount(1);
  await expect(relay.getByRole("button",{name:"Open local folder"})).toHaveCount(0);
  await relay.hover();
  await button(relay,"Copy remote path").click();
  assert.equal(await page.evaluate(()=>fixture.clip),"/moved/shared copy.txt");
  await button(relay,"Re-transfer").click();
  await button(history,"Clear completed").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("1 completed transfer");
  await button(dialog,"Clear completed").click();
  const actual = await page.evaluate(()=>fixture.calls.filter(c=>["transfer_retransfer","transfer_clear_completed"].includes(c.action)));
  assert.deepEqual(actual, [{action:"transfer_retransfer",payload:{id:"relay"}},{action:"transfer_clear_completed",payload:{ids:["relay"]}}]);
  await search.fill("missing-filename");
  await expect(history.getByRole("heading",{name:"No matching transfers"})).toBeVisible();
  await button(history,"Reset filters").click();
  await expect(history.getByRole("article")).toHaveCount(4);
  const local = button(downloaded, "Open local folder");
  await page.mouse.move(2,2);
  await local.focus();
  await expect(downloaded.locator(".transfer-row-actions")).toHaveCSS("opacity","1");
  await local.press("Enter");
  await button(downloaded, "Remove from list").click();
  const last = await page.evaluate(()=>fixture.calls.filter(c=>["transfer_open_folder","transfer_remove"].includes(c.action)));
  assert.deepEqual(last, [{action:"transfer_open_folder",payload:{id:"download"}},{action:"transfer_remove",payload:{id:"download"}}]);
  await page.setViewportSize({width:375,height:760});
  const overflow = await history.evaluate(element=>element.scrollWidth-element.clientWidth);
  assert(overflow <= 1, `Transfer history overflows horizontally by ${overflow}px`);
  await expect(downloaded.locator(".transfer-row-actions")).toHaveCSS("opacity","1");
  await page.emulateMedia({reducedMotion:"reduce"});
  await button(history,"Refresh").click();
  await expect(button(history,"Refresh").locator("svg")).toHaveCSS("animation-name", "none");
  await page.evaluate(() => fixture.setTransfers(items => [
    ...items,
    {...items.find(item => item.id === "failed"), id:"partial", resumable:true, status:"cancelled"},
    {...items.find(item => item.id === "relay"), id:"relay-failed", status:"failed"},
  ]));
  await status.getByRole("button",{name:/Failed\s*3/}).click();
  await button(history,"Retry all failed").click();
  await expect.poll(() => page.evaluate(() => fixture.calls.filter(c =>
    ["transfer_retry", "transfer_resume"].includes(c.action) && ["failed","partial","relay-failed"].includes(c.payload.id)
  ).map(c => [c.action, c.payload.id]).sort())).toEqual([
    ["transfer_resume","partial"], ["transfer_retry","failed"], ["transfer_retry","relay-failed"],
  ]);
}
