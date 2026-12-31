import assert from "node:assert/strict";

// A real noVNC RFB handshake against a deterministic, 2x2 raw framebuffer.
// Only the IPC transport and encrypted SSH host are substituted in this fixture.
export async function exerciseSessionTools({page, expect, nav}) {
  await page.evaluate(() => {
    const native = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__);
    const streams = new Map();
    window.fixture.vncOpens = [];
    const text = (s) => [...new TextEncoder().encode(s)];
    const b64 = (arr) => btoa(String.fromCharCode(...arr));
    const screen = [0,2,0,2,32,24,0,1,0,255,0,255,0,255,16,8,0,0,0,0,0,0,0,3,...text("Lab")];
    window.__TAURI_INTERNALS__.invoke = async (command,args={}) => {
      if (command !== "request") return native(command,args);
      const {action,payload} = args;
      const id = payload?.id;
      if(action === "vnc_open") {
        window.fixture.vncOpens.push(payload.sessionId);
        streams.set(id,{step:0,queue:[text("RFB 003.008\n")]});return;
      }
      if(action === "vnc_close") {streams.delete(id);return;}
      const s=streams.get(id);
      if(action === "vnc_read") {
        await new Promise(r=>setTimeout(r,12));
        if(!s)return {closed:true};
        return s.queue.length?{data:b64(s.queue.shift())}:null;
      }
      if(action === "vnc_write") {
        const bytes=Uint8Array.from(atob(payload.data),c=>c.charCodeAt(0));
        if(s.step===0) s.queue.push([1,1]);
        if(s.step===1) s.queue.push([0,0,0,0]);
        if(s.step===2) s.queue.push(screen);
        if(s.step>=3 && !s.pixel && bytes[0]===3){
          // noVNC negotiates little-endian BGRX. All components nonzero to
          // distinguish the real remote framebuffer from the blank canvas.
          s.pixel=true;s.queue.push([0,0,0,1,0,0,0,0,0,2,0,2,0,0,0,0,...Array.from({length:4},()=>[45,80,190,0]).flat()]);
        }
        s.step++;return;
      }
      if(action==="local_shell_open" || action==="local_shell_close" || action==="local_shell_resize"){
        window.fixture.localActions ??= [];
        window.fixture.localActions.push(action);
        return;
      }
      if(action==="local_shell_write"){window.fixture.lastLocalWrite=payload.text;return;}
      return native(command,args);
    };
  });
  const restore=page.getByRole("button",{name:"Restore layout",exact:true});
  if(await restore.isVisible()) await restore.click();
  const strip = page.getByRole("tablist", {name:"Terminal sessions"});
  const ssh = strip.getByRole("tab", {selected:true});
  const sshName = await ssh.getAttribute("aria-label");
  await page.getByRole("button", {name:"Open another session type", exact:true}).click();
  await page.getByRole("menuitem", {name:"Local shell", exact:true}).click();
  await page.getByLabel("Local shell type").selectOption("cmd");
  await page.getByRole("button",{name:"Open shell"}).click();
  const term=page.getByRole("region",{name:"Terminal Command Prompt"});
  const local=strip.getByRole("tab",{name:"Command Prompt",exact:true});
  await expect(strip.getByRole("tab")).toHaveCount(2);
  await expect(local).toHaveAttribute("aria-selected","true");
  await expect(term.getByRole("status")).toHaveText("Connected");
  await expect(term.locator("textarea")).toBeFocused();
  await page.keyboard.press("x");
  await expect.poll(()=>page.evaluate(()=>window.fixture.lastLocalWrite)).toBe("x");
  const names=()=>strip.getByRole("tab").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("aria-label")));
  await expect.poll(names).toEqual([sshName,"Command Prompt"]);
  // Grab far to the right of the local tab. Moving its visual center a few
  // pixels past the SSH midpoint should swap with no tab-edge travel.
  const sshBox=await strip.locator(".session-tab").first().boundingBox();
  const localBox=await local.boundingBox();
  const wrapper=await strip.locator(".session-tab").last().boundingBox();
  const startX=localBox.x+localBox.width-7;
  const grabOffset=startX-wrapper.x-wrapper.width/2;
  const midpoint=sshBox.x+sshBox.width/2;
  const y=localBox.y+localBox.height/2;
  await page.mouse.move(startX,y);
  await page.mouse.down();
  await page.mouse.move(midpoint+grabOffset+8,y,{steps:12});
  await expect(page.locator(".terminal-tab-gap")).toBeVisible();
  await expect.poll(()=>strip.locator(".session-tab").first().evaluate(tab=>parseFloat(tab.style.getPropertyValue("--tab-preview-x")))).toBe(0);
  await page.mouse.move(midpoint+grabOffset-5,y,{steps:5});
  await expect.poll(()=>strip.locator(".session-tab").first().evaluate(tab=>parseFloat(tab.style.getPropertyValue("--tab-preview-x")))).toBeGreaterThan(0);
  await page.mouse.up();
  await expect.poll(names).toEqual(["Command Prompt",sshName]);
  await expect(local).toHaveAttribute("aria-selected","true");
  await strip.getByRole("tab",{name:sshName,exact:true}).click();
  await expect(page.locator(".terminal-pane.focused .xterm-helper-textarea")).toBeFocused();
  await local.click();
  await expect(term.locator("textarea")).toBeFocused();
  await page.keyboard.press("y");
  await expect.poll(()=>page.evaluate(()=>window.fixture.lastLocalWrite)).toBe("y");
  await page.keyboard.press("Control+Tab");
  await expect(strip.getByRole("tab",{name:sshName,exact:true})).toHaveAttribute("aria-selected","true");
  await page.keyboard.press("Control+Shift+Tab");
  await expect(term.locator("textarea")).toBeFocused();
  await expect.poll(()=>page.evaluate(()=>window.fixture.localActions.filter(action=>action==="local_shell_open").length)).toBe(1);
  await nav("VNC").click();
  await page.getByRole("button",{name:"Connect",exact:true}).click();
  const desktop=page.getByRole("region",{name:/^VNC /}).filter({has:page.locator("canvas")}).last();
  await expect(desktop.getByRole("status")).toHaveText("Connected");
  await expect.poll(()=>desktop.locator("canvas").evaluate(canvas=>[...canvas.getContext("2d").getImageData(0,0,1,1).data].slice(0,3).sort((a,b)=>a-b))).toEqual([45,80,190]);
  await desktop.getByRole("button",{name:"Toggle full screen"}).click();
  await expect.poll(()=>page.evaluate(()=>window.fixture.windowFullscreen)).toBe(true);
  await desktop.getByRole("button",{name:"Toggle full screen"}).click();
  await local.click();
  await expect(term.getByRole("status")).toHaveText("Connected");
  assert.equal(await term.locator("textarea").count(),1);
  await expect(page.getByRole("tablist",{name:"Terminal sessions"})).toHaveCount(1);
  await expect(strip.locator('[data-session-tool="VNC"] [role="tab"]')).toHaveAttribute("aria-selected","false");
  await strip.getByRole("button",{name:"Close Command Prompt",exact:true}).click();
  await expect(local).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>window.fixture.localActions.filter(action=>action==="local_shell_close").length)).toBe(1);
  await expect.poll(()=>page.evaluate(()=>window.fixture.sessions.size)).toBe(1);
  const vncTab = strip.locator('[data-session-tool="VNC"] [role="tab"]');
  const vncPane = page.locator(".vnc-session");
  const reconnect = vncPane.getByRole("button", {name:"Reconnect",exact:true});
  const opens = () => page.evaluate(() => window.fixture.vncOpens);
  const sessionId = () => page.evaluate(() => [...window.fixture.sessions.keys()][0]);
  const first = await sessionId();
  assert.deepEqual(await opens(), [first]);
  async function replaceParent(routeRevision) {
    await vncTab.click();
    await page.evaluate(revision => {
      const fixture = window.fixture;
      const [sessionId] = fixture.sessions.keys();
      fixture.sessions.delete(sessionId);
      fixture.routeRevision = revision;
      fixture.emit("terminal-status", {sessionId,status:"disconnected"});
    },routeRevision);
    await expect(reconnect).toBeDisabled();
    await strip.locator(".session-tab:not([data-session-tool])").getByRole("tab",{name:sshName,exact:true}).click();
    await page.locator(".terminal-pane.focused").getByRole("button",{name:"Reconnect",exact:true}).click();
    await expect.poll(()=>page.evaluate(()=>window.fixture.sessions.size)).toBe(1);
    await vncTab.click();
  }
  await replaceParent(1);
  const second = await sessionId();
  assert.notEqual(second, first);
  await expect(reconnect).toBeEnabled();
  assert.deepEqual(await opens(), [first]);
  await reconnect.click();
  await expect(vncPane.getByRole("status")).toHaveText("Connected");
  assert.deepEqual(await opens(), [first, second]);
  await replaceParent(2);
  await expect(reconnect).toBeDisabled();
  await expect(vncPane.getByRole("alert")).toContainText("host or route changed");
  assert.deepEqual(await opens(), [first, second]);
}
