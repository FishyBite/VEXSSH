import assert from "node:assert/strict";

// A real noVNC RFB handshake against a deterministic, 2x2 raw framebuffer.
// Only the IPC transport and encrypted SSH host are substituted in this fixture.
export async function exerciseSessionTools({page, expect, nav}) {
  await page.evaluate(() => {
    const native = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__);
    const streams = new Map();
    const text = (s) => [...new TextEncoder().encode(s)];
    const b64 = (arr) => btoa(String.fromCharCode(...arr));
    const screen = [0,2,0,2,32,24,0,1,0,255,0,255,0,255,16,8,0,0,0,0,0,0,0,3,...text("Lab")];
    window.__TAURI_INTERNALS__.invoke = async (command,args={}) => {
      if (command !== "request") return native(command,args);
      const {action,payload} = args;
      const id = payload?.id;
      if(action === "vnc_open") {streams.set(id,{step:0,queue:[text("RFB 003.008\n")]});return;}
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
      if(action==="local_shell_open" || action==="local_shell_close" || action==="local_shell_resize")return;
      if(action==="local_shell_write"){window.fixture.lastLocalWrite=payload.text;return;}
      return native(command,args);
    };
  });
  const restore=page.getByRole("button",{name:"Restore layout",exact:true});
  if(await restore.isVisible()) await restore.click();
  await nav("Local shell").click();
  await page.getByLabel("Local shell type").selectOption("cmd");
  await page.getByRole("button",{name:"Open shell"}).click();
  const term=page.getByRole("region",{name:"Terminal Command Prompt"});
  await expect(term.getByRole("status")).toHaveText("Connected");
  await term.locator("textarea").press("x");
  await expect.poll(()=>page.evaluate(()=>window.fixture.lastLocalWrite)).toBe("x");
  await nav("VNC").click();
  await page.getByRole("button",{name:"Connect",exact:true}).click();
  const desktop=page.getByRole("region",{name:/^VNC /}).filter({has:page.locator("canvas")}).last();
  await expect(desktop.getByRole("status")).toHaveText("Connected");
  await expect.poll(()=>desktop.locator("canvas").evaluate(canvas=>[...canvas.getContext("2d").getImageData(0,0,1,1).data].slice(0,3).sort((a,b)=>a-b))).toEqual([45,80,190]);
  await desktop.getByRole("button",{name:"Toggle full screen"}).click();
  await expect.poll(()=>page.evaluate(()=>window.fixture.windowFullscreen)).toBe(true);
  await desktop.getByRole("button",{name:"Toggle full screen"}).click();
  await nav("Local shell").click();
  await expect(term.getByRole("status")).toHaveText("Connected");
  assert.equal(await term.locator("textarea").count(),1);
}
