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
  await status.getByRole("button",{name:/Cancelled\s*1/}).click();
  await expect(history.getByRole("button",{name:"Resume",exact:true})).toHaveCount(1);
  await status.getByRole("button",{name:/All\s*6/}).click();
  const options = history.getByRole("button",{name:/^Transfer filters and actions/});
  await options.focus();
  await options.press("Enter");
  const menu = page.getByRole("menu");
  await menu.getByRole("menuitem",{name:"Retry all failed"}).click();
  await expect.poll(() => page.evaluate(() => fixture.calls.filter(c =>
    ["transfer_retry", "transfer_resume"].includes(c.action) && ["failed","partial","relay-failed"].includes(c.payload.id)
  ).map(c => [c.action, c.payload.id]).sort())).toEqual([
    ["transfer_retry","failed"], ["transfer_retry","relay-failed"],
  ]);
  await status.getByRole("button",{name:/Failed\s*2/}).click();

  // Constrain the panel as when the desktop sidebar is expanded; the viewport stays wide.
  await page.setViewportSize({width:1366,height:768});
  await history.evaluate(el => { el.style.width = "710px"; });
  await expect(options).toBeVisible();
  await expect(direction).toBeHidden();
  assert((await history.locator(".transfer-filters").boundingBox()).height < 105, "Compact filters must fit in two rows");
  await options.click();
  await menu.getByRole("menuitemradio",{name:"Host to host"}).click();
  await expect(options).toContainText("Host to host");
  await expect(history.getByRole("article")).toHaveCount(1);
  await options.click();
  await expect(menu.getByRole("menuitemradio",{name:"Host to host"})).toHaveAttribute("aria-checked","true");
  await menu.press("Escape");
  await expect(options).toBeFocused();
  await options.press("Enter");
  await menu.getByRole("menuitemradio",{name:"All directions"}).click();
  await page.evaluate(() => {
    fixture.setTransfers(items => Array.from({length:500}, (_, i) => ({
      ...items.find(item => item.id === "download"), id:"history-" + i, source:"/history/package-" + i + ".log",
      finishedAt:1795000000-i*7200,
    })));
  });
  await status.getByRole("button",{name:/All\s*500/}).click();
  const top = history.getByRole("navigation",{name:"Transfer history pages"});
  const bottom = history.getByRole("navigation",{name:"End of transfer history page"});
  await expect(top).toContainText("1–24 of 500");
  await expect(history.getByRole("article")).toHaveCount(24);
  await expect(row("Download package-0.log")).toBeVisible();
  await button(bottom,"Next transfers").click();
  await expect(top).toBeFocused();
  await expect(top).toBeInViewport();
  await expect(top).toContainText("25–48 of 500");
  await expect(row("Download package-24.log")).toBeVisible();
  await button(top,"Previous transfers").click();
  await expect(row("Download package-0.log")).toBeVisible();
  await options.click();
  await menu.getByRole("menuitem",{name:"Clear completed"}).click();
  await expect(dialog).toContainText("Remove 500 completed transfers");
  await button(dialog,"Cancel").click();
  await expect(options).toBeFocused();
  await search.fill("package-499.log");
  await expect(history.getByRole("article")).toHaveCount(1);
  await expect(row("Download package-499.log")).toBeVisible();
  await expect(top).toHaveCount(0);
  await search.fill("");
  await expect(top).toContainText("1–24 of 500");
  await expect(history.getByRole("article")).toHaveCount(24);
}
