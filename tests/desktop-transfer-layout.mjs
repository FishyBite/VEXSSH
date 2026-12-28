import assert from "node:assert/strict";

export async function exerciseTransferLayout({page,expect,nav,fixture}) {
  const first = fixture.state_load.hosts[0];
  const second = fixture.state_load.hosts[1];
  const queue = page.locator(".transfers-page");
  const rows = queue.locator(".transfer-row");
  const main = page.locator("main.workspace");
  const tabStrip = main.locator("[data-shared-session-strip]");
  const sidebar = page.getByRole("button",{name:"Sidebar",exact:true});
  async function navigate(name) {
    if (await sidebar.isVisible() && (await sidebar.getAttribute("aria-expanded"))==="false") {
      await sidebar.click();
      await expect(sidebar).toHaveAttribute("aria-expanded","true");
    }
    await nav(name).click();
  }
  async function connect(host) {
    await navigate("Hosts");
    await page.locator(".connection-card").getByRole("button",{name:host.name,exact:true}).click();
    await expect(page.getByRole("tab",{name:host.name,exact:true})).toHaveAttribute("aria-selected","true");
    await expect(sidebar).toBeVisible();
    await expect(sidebar).toHaveAttribute("aria-expanded","false");
  }
  async function checkLayout(width,height) {
    await page.setViewportSize({width,height});
    await expect(queue.getByRole("heading",{name:"Transfers",exact:true})).toBeVisible();
    await expect(rows).toHaveCount(24);
    await expect(queue.getByRole("progressbar")).toHaveCount(1);
    const layout = await queue.evaluate(element=>{
      const content=element.getBoundingClientRect();
      const workspace=element.closest("main");
      const card=element.querySelector(".transfer-row").getBoundingClientRect();
      const text=element.querySelector(".transfer-row-heading h3").getBoundingClientRect();
      return {width:content.width, available:workspace.clientWidth, card:card.width, text:text.width,
        workspaceOverflow:workspace.scrollWidth-workspace.clientWidth,
        queueOverflow:element.scrollWidth-element.clientWidth};
    });
    assert.ok(layout.width>=Math.min(1600,layout.available)-2,JSON.stringify(layout));
    assert.ok(layout.card>=layout.width-90 && layout.text>=80,JSON.stringify(layout));
    assert.ok(layout.workspaceOverflow<=1 && layout.queueOverflow<=1,JSON.stringify(layout));
    if (width>=1380) await expect(queue.getByRole("group",{name:"Direction",exact:true})).toBeVisible();
  }
  await navigate("Transfers");
  await checkLayout(1920,1010);
  await expect(tabStrip).toBeHidden();
  await connect(first);
  await connect(second);
  await navigate("Transfers");
  await expect(tabStrip).toBeVisible();
  for(const [width,height] of [[1920,1010],[1380,900],[1024,720],[760,560]]) await checkLayout(width,height);
  await page.setViewportSize({width:1920,height:1010});
  await expect(queue.getByRole("heading",{name:"Transfers",exact:true})).toBeInViewport();
  await main.evaluate(element=>element.scrollTop=element.scrollHeight);
  await expect.poll(()=>main.evaluate(element=>element.scrollTop)).toBeGreaterThan(0);
  await navigate("Hosts");
  await navigate("Transfers");
  await expect(queue.getByRole("heading",{name:"Transfers",exact:true})).toBeInViewport();
  await queue.getByRole("button",{name:/^Active/}).click();
  await expect(rows).toHaveCount(1);
  await expect(queue.getByRole("progressbar")).toHaveJSProperty("value",15);
  assert.deepEqual(await page.evaluate(()=>window.fixture.calls.filter(c=>c.args?.action==="ssh_disconnect")),[]);
  return {transferLayout:"passed",sizes:4,activeSessions:2,transferHistory:36};
}
