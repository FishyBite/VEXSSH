import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium, expect } from "@playwright/test";

const project = fileURLToPath(new URL("../", import.meta.url));
const built = await build({
  stdin: {
    resolveDir: project,
    loader: "tsx",
    contents: `
    import React, {useState} from 'react';
    import {createRoot} from 'react-dom/client';
    import {TerminalWorkspace} from './src/TerminalWorkspace';
    import {useOpenSessionTabs} from './src/openSessionTabs';
    import {defaultTerminalLayout} from './src/terminalLayout';
    import {numberSessionTabs} from './src/terminalCommands';
    import {emptyConfig} from './src/types';
    import '@xterm/xterm/css/xterm.css';
    const host={id:'openshift',name:'OpenShift',username:'core',hostname:'server.invalid',workspaceId:'lab',port:22,environmentLabel:'production'};
    const config={...emptyConfig,hosts:[host,{...host,id:'report',name:'Report',hostname:'reports.invalid'}],snippets:[
      {id:'p',name:'Pods',command:'oc get pods',scope:'host',hostId:host.id,favorite:true},
      {id:'ns',name:'Namespace',command:'oc get pods -n {{namespace}}',scope:'workspace',workspaceId:'lab'},
      {id:'m',name:'Two lines',command:'pwd\\nid',scope:'global'},
      {id:'wrong',name:'Wrong',command:'oc get inaccessible',scope:'host',hostId:'wrong'},
      {id:'other',name:'Other',command:'oc get elsewhere',scope:'workspace',workspaceId:'foreign'}]};
    const initial=numberSessionTabs(['a','b'].map(id=>({id,hostId:host.id,name:host.name,status:'connected',latencyMs:1})),config.hosts);
    const fixture=window.fixture={writes:[],tools:[],notices:[],listeners:new Set()};
    fixture.output=(id,bytes)=>fixture.listeners.forEach(fn=>fn({sessionId:id,data:btoa(bytes)}));
    function Harness(){
      const [layout,setLayout]=useState(defaultTerminalLayout);
      const [sessions,setSessions]=useState(initial.map(s=>({...s,tabId:s.id}))),[active,setActive]=useState('a'),
      [action,setAction]=useState(),[visible,setVisible]=useState(true),[mount,setMount]=useState(0);
      fixture.addHost=()=>{setSessions(items=>[...items,{id:'c',tabId:'c',hostId:'report',name:'Report',status:'connected',latencyMs:2}]);setActive('c');};
      fixture.reconnect=id=>{setSessions(items=>items.map(s=>s.id===id?{...s,id:id+"-next"}:s));setActive(id+"-next");};
      fixture.mountWrite=(id, options={})=>{
        setMount(n=>n+1); setActive(options.active || id); setVisible(!options.hidden);
        if(!options.replay) fixture.lastWrite={kind:'write',sessionId:id,id:Date.now(),data:'check'};
        setAction(fixture.lastWrite);
      };
      fixture.act=(id,path)=>{setActive(id);setVisible(true);setAction({kind:'insertPath',sessionId:id,id:Date.now(),data:path});};
      fixture.useFolder=(id,path)=>{setActive(id);setVisible(true);setAction({kind:'useFolder',sessionId:id,id:Date.now(),data:path});};
      fixture.drawerFolder=(id,path)=>{setAction({kind:'useFolder',sessionId:id,id:Date.now(),data:path,drawerSignal:new AbortController().signal});};
      fixture.sendInactive=(id,path)=>setAction({kind:'insertPath',sessionId:id,id:Date.now(),data:path});
      const {tabs,move}=useOpenSessionTabs(sessions);
      return <TerminalWorkspace key={mount} sessions={sessions} active={active} setActive={setActive} config={config} layout={layout} setLayout={setLayout}
        tabs={tabs} activeTab={active} onSelectTab={setActive} allSessions={sessions} showSessionStrip={visible} onReorder={move}
        transfers={[]} openPaneView={()=>{}} onPreviewDirtyChange={()=>{}} onUpdateSession={(id,patch)=>setSessions(items=>items.map(s=>s.id===id?{...s,...patch}:s))}
        visible={visible} action={action} onTerminalActionConsumed={a=>setAction(v=>v===a?undefined:v)}
        notify={text=>fixture.notices.push(text)} rename={(id,name)=>setSessions(items=>items.map(s=>s.id===id?{...s,name}:s))}/>;
    }
    createRoot(document.getElementById('root')).render(<React.StrictMode><Harness/></React.StrictMode>);
  `,
  },
  write: false,
  bundle: true,
  outdir: "out",
  jsx: "automatic",
  format: "iife",
  plugins: [
    {
      name: "fake-transport",
      setup(builder) {
        builder.onResolve({ filter: /^\.\/api$/ }, () => ({
          path: "native",
          namespace: "fixture",
        }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          contents: `
      export const desktop=true;
      export async function subscribe(name,fn){
        if(name==='terminal-data')window.fixture.listeners.add(fn);
        return ()=>window.fixture.listeners.delete(fn);
      }
      export async function request(action,payload) {
        if(action==='file_list')return {path:'/home/core',entries:[]};
        if(['ssh_record_start','ssh_record_stop','ssh_scrollback_export'].includes(action))window.fixture.tools.push({action,payload});
        if(action==='ssh_write')window.fixture.writes.push(payload);
        if(action==='clipboard_write_text')window.fixture.clipboard=payload.text;
        if(action==='ssh_check_path_target' && window.fixture.holdCheck)
          await new Promise(resolve=>{window.fixture.finishCheck=resolve;});
        return {};
      }`,
        }));
      },
    },
  ],
});
const server = createServer((_req, res) =>
  res.end('<!DOCTYPE html><html><body><div id="root"></div></body></html>'),
);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 750 },
  });
  const errors = [];
  page.on("pageerror", (e) => { errors.push(e.message); console.error(e.message); });
  await page.addInitScript(()=>{
    window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:"main"},currentWebview:{label:"main"}},invoke:async action=>action === "plugin:dialog|save" ? "test-session.log" : null, transformCallback:()=>1, unregisterCallback:()=>{}};
    window.__TAURI_EVENT_PLUGIN_INTERNALS__={unregisterListener:()=>{}};
  });
  await page.goto("http://127.0.0.1:" + server.address().port);
  const css = await readFile(
    new URL("../src/styles.css", import.meta.url),
    "utf8",
  );
  await page.addStyleTag({ content: css.replace(/^@import .*;$/gm, "") });
  for (const file of built.outputFiles.filter((f) => f.path.endsWith(".css")))
    await page.addStyleTag({ content: file.text });
  await page.addScriptTag({
    content: built.outputFiles.find((f) => f.path.endsWith(".js")).text,
  });
  const second = page.getByRole("tab", { name: "OpenShift · 2", exact: true });
  await second.hover();
  await expect(page.locator(".session-tab-preview")).toContainText("core@server.invalid");
  const firstPane = page.locator('.terminal-pane[data-session-id="a"]');
  await expect(firstPane.locator(".xterm-screen")).toBeVisible();
  const lostGpu = await firstPane.evaluate(pane => {
    for (const canvas of pane.querySelectorAll(".xterm-screen canvas")) {
      const gl = canvas.getContext("webgl2");
      const loss = gl?.getExtension("WEBGL_lose_context");
      if (loss) { loss.loseContext(); return true; }
    }
    return false;
  });
  await expect(firstPane.locator(".xterm-rows")).toBeAttached({timeout:8000});
  console.log(lostGpu ? "PASS: context loss restored the default terminal renderer." : "PASS: terminal rendered with the default renderer when WebGL was unavailable.");
  await second.dblclick();
  await page.getByRole("textbox", { name: "Terminal name" }).fill("Deploy");
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(
    page.getByRole("tab", { name: "Deploy", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Command", exact: true }).click();
  const command = page.getByRole("combobox", { name: "Command", exact: true });
  await command.fill("oc get");
  await expect(page.getByRole("option")).toHaveCount(2);
  await command.press("Tab");
  await expect(command).toHaveValue("oc get pods");
  const writes = () => page.evaluate(() => window.fixture.writes);
  const production = page.getByRole("dialog", { name: "Send command to production?" });
  const approve = () => production.getByRole("button", { name: "Send to production", exact: true }).click();
  assert.deepEqual(await writes(), []);
  await command.press("Enter");
  await expect(production).toContainText("oc get pods");
  assert.deepEqual(await writes(), []);
  await production.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(command).toBeFocused();
  await expect(command).toHaveValue("oc get pods");
  assert.deepEqual(await writes(), []);
  await command.press("Enter");
  await approve();
  await expect
    .poll(writes)
    .toEqual([{ sessionId: "b", data: "oc get pods\r" }]);
  await command.fill("Namespace");
  await command.press("Tab");
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
  await command.press("Enter");
  if (await production.isVisible()) await approve();
  await expect(command).toHaveValue("oc get pods -n {{namespace}}");
  await expect(
    page.getByText("Fill in the snippet variables before sending."),
  ).toBeVisible();
  assert.equal((await writes()).length, 1);
  await command.fill("Two lines");
  await command.press("Tab");
  await expect(command).toHaveValue("pwd\nid");
  await command.press("Enter");
  await approve();
  await expect
    .poll(async () => (await writes()).at(-1)?.data)
    .toBe("pwd\nid\r");
  await page.evaluate(() =>
    window.fixture.act("a", "/srv/Alice's folder/test; 1"),
  );
  const pathWrite = {
    sessionId: "a",
    data: "'/srv/Alice'\\''s folder/test; 1'",
  };
  await expect.poll(async () => (await writes()).at(-1)).toEqual(pathWrite);
  await expect(
    page.locator('.terminal-pane[data-session-id="a"] .xterm-helper-textarea'),
  ).toBeFocused();
  await page.keyboard.type("x");
  await expect
    .poll(async () => (await writes()).at(-1))
    .toEqual({ sessionId: "a", data: "x" });
  await page.evaluate(() => window.fixture.sendInactive("b", "/srv/skip"));
  await page.getByRole("tab", { name: "Deploy", exact: true }).click();
  await page.evaluate(() => window.fixture.act("b", "/srv/bad\nname"));
  await expect
    .poll(() => page.evaluate(() => window.fixture.notices.at(-1)))
    .toContain("control characters");
  assert.equal((await writes()).length, 4);
  const bInput = page.locator('.terminal-pane[data-session-id="b"] .xterm-helper-textarea');
  const review = page.getByRole("dialog",{name:"Use folder in terminal"});
  await bInput.focus();
  await page.keyboard.type("draft");
  const beforeReview = await writes();
  await page.evaluate(() => window.fixture.useFolder("b","/Team's files"));
  await expect(review).toBeVisible();
  await review.getByRole("button",{name:"Keep current input"}).click();
  await expect(bInput).toBeFocused();
  assert.deepEqual(await writes(), beforeReview);
  await page.evaluate(() => window.fixture.useFolder("b","/Team's files"));
  await review.getByRole("button",{name:"Insert at cursor"}).click();
  await expect(bInput).toBeFocused();
  await expect.poll(async () => (await writes()).at(-1)).toEqual({sessionId:"b",data:"cd -- '/Team'\\''s files'"});
  await page.keyboard.type("!");
  await expect.poll(async () => (await writes()).at(-1)).toEqual({sessionId:"b",data:"!"});
  const beforeRace = await writes();
  await page.evaluate(async () => {
    window.fixture.output("b","\x1b]133;B\x07");
    await new Promise(resolve=>setTimeout(resolve,60));
    window.fixture.holdCheck=true;
    window.fixture.drawerFolder("b","/safe");
  });
  await expect.poll(()=>page.evaluate(()=>typeof window.fixture.finishCheck)).toBe("function");
  await expect(review).toHaveCount(0);
  await expect(bInput).toBeFocused();
  await page.keyboard.type("x");
  await page.evaluate(()=>window.fixture.finishCheck());
  await expect.poll(writes).toEqual([...beforeRace,{sessionId:"b",data:"x"}]);
  await expect.poll(()=>page.evaluate(()=>window.fixture.notices.at(-1))).toContain("prompt changed");
  const priorWrites = await writes();
  const deliberateWrite = { sessionId: "b", data: "check" };
  await page.evaluate(()=>window.fixture.mountWrite("b"));
  await expect.poll(writes).toEqual([...priorWrites,deliberateWrite]);
  for (const options of [{ replay:true }, { active:"a" }, { hidden:true }]) {
    await page.evaluate(async options=>{
      window.fixture.mountWrite("b",options);
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    },options);
    assert.deepEqual(await writes(),[...priorWrites,deliberateWrite]);
  }
  await page.evaluate(()=>window.fixture.mountWrite("b"));
  await expect.poll(writes).toEqual([...priorWrites,deliberateWrite,deliberateWrite]);
  await page.getByRole("button",{name:"More terminal actions",exact:true}).click();
  await page.getByRole("menuitem",{name:"Broadcast input…"}).click();
  const broadcast = page.getByRole("dialog",{name:"Broadcast input"});
  for (const box of (await broadcast.getByRole("checkbox").all()).slice(0,2)) await box.check();
  const start = broadcast.getByRole("button",{name:"Start broadcasting"});
  await expect(start).toBeDisabled();
  await broadcast.getByLabel("I confirm that my input will be sent to production.").check();
  await start.click();
  await expect(page.getByRole("button",{name:"Stop broadcast"})).toBeVisible();
  await bInput.focus();
  await page.keyboard.type("z");
  await expect.poll(async()=>(await writes()).slice(-2).map(w=>w.sessionId+":"+w.data).sort()).toEqual(["a:z","b:z"]);
  await page.getByRole("button",{name:"Stop broadcast"}).click();
  await bInput.focus();
  await page.keyboard.type("y");
  await expect.poll(async()=>(await writes()).at(-1)).toEqual({sessionId:"b",data:"y"});
  await page.getByRole("button",{name:"Session menu for Deploy"}).click();
  await page.getByRole("menuitem",{name:"Pin tab",exact:true}).click();
  await expect(page.getByRole("tab",{name:"Deploy",exact:true}).getByLabel("Pinned")).toBeVisible();
  const more = page.getByRole("button",{name:"More terminal actions"});
  await more.click();
  await page.getByRole("menuitem",{name:"Record timestamped log…"}).click();
  await page.getByRole("button",{name:"Stop recording"}).click();
  await page.evaluate(()=>window.fixture.output("b","\r\ntranscript sample\r\n"));
  await more.click();
  await page.getByRole("menuitem",{name:"Export terminal scrollback…"}).click();
  const actions = () => page.evaluate(()=>window.fixture.tools);
  await expect.poll(async()=>(await actions()).map(c=>c.action)).toEqual(["ssh_record_start","ssh_record_stop","ssh_scrollback_export"]);
  const [started, stopped, transcript] = await actions();
  assert.equal(started.payload.sessionId, "b");
  assert.equal(started.payload.recordingId, stopped.payload.recordingId);
  assert.ok(transcript.payload.text.includes("transcript sample"));
  const menuItem = async name => { await more.click(); await page.getByRole("menuitem",{name,exact:true}).click(); };
  await page.evaluate(() => {
    const osc = stage => "\x1b]133;" + stage + "\x07";
    fixture.output("b", "\r\n" + osc("B") + "printf verify" + "\r\n" + osc("C") + "sample result" + "\r\n" + osc("D;7"));
    fixture.output("a", "\r\nunique remote match\r\n");
  });
  await menuItem("Command history…");
  const historyDialog = page.getByRole("dialog",{name:"Command history"});
  await expect(historyDialog).toContainText("printf verify");
  await expect(historyDialog).toContainText("Exit 7");
  await historyDialog.getByRole("button",{name:"Copy command",exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>fixture.clipboard)).toBe("printf verify");
  await historyDialog.getByRole("button",{name:"Copy command output",exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>fixture.clipboard)).toBe("sample result");
  await historyDialog.getByRole("button",{name:"Bookmark command",exact:true}).click();
  await historyDialog.getByLabel("Bookmarks only").check();
  await expect(historyDialog).toContainText("printf verify");
  await historyDialog.getByRole("button",{name:"Close dialog"}).click();
  await expect(bInput).toBeFocused();
  const nativeTabsBefore = (await writes()).length;
  await bInput.press("Tab");
  await expect.poll(async () => (await writes()).slice(nativeTabsBefore)).toEqual([{sessionId:"b",data:"\t"}]);
  if (!(await command.isVisible())) await page.getByRole("button",{name:"Command",exact:true}).click();
  await command.fill("printf");
  await expect(page.getByRole("option")).toContainText("printf verify");
  await menuItem("Search all terminals…");
  const globalSearch = page.getByRole("dialog",{name:"Search all terminals"});
  await globalSearch.getByRole("searchbox").fill("unique remote");
  await globalSearch.getByRole("button",{name:/unique remote match/}).click();
  await expect(firstPane.locator(".xterm-helper-textarea")).toBeFocused();
  await page.getByRole("button",{name:"Session menu for Deploy"}).click();
  await page.getByRole("menuitem",{name:"Tab group…"}).click();
  const groupDialog = page.getByRole("dialog",{name:"Tab group"});
  await groupDialog.getByRole("textbox",{name:"Group name"}).fill("Incident");
  await groupDialog.getByRole("radio",{name:"Mint"}).check();
  await groupDialog.getByRole("button",{name:"Save group"}).click();
  await page.getByRole("button",{name:"Collapse tab group Incident"}).click();
  await expect(page.getByRole("tab",{name:"Deploy",exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"Expand tab group Incident"}).click();
  await page.getByRole("tab",{name:"Deploy",exact:true}).click();
  const beforeReconnect = await writes();
  await page.evaluate(() => fixture.reconnect("b"));
  const newPane = page.locator('.terminal-pane[data-session-id="b-next"]');
  await expect(newPane.locator(".xterm-helper-textarea")).toBeFocused();
  await menuItem("Export terminal scrollback…");
  await expect.poll(async()=>(await actions()).at(-1)?.payload.text).toContain("Reconnected");
  assert((await actions()).at(-1).payload.text.includes("sample result"));
  assert.deepEqual(await writes(),beforeReconnect);
  await page.getByRole("button",{name:"Close remote files panel"}).click();
  await expect(page.locator("#terminal-file-drawer")).toHaveCount(0);
  await page.evaluate(()=>fixture.addHost());
  await expect(page.locator("#terminal-file-drawer")).toBeVisible();
  await expect(command).toHaveCount(0);
  await page.getByRole("tab",{name:"Deploy",exact:true}).click();
  await expect(page.locator("#terminal-file-drawer")).toHaveCount(0);
  await expect(command).toBeVisible();
  assert.deepEqual(errors, []);
  console.log(
    "PASS: pinned tabs, production-confirmed broadcast, tab workflows, quoted paths, retained input and clean prompt verification.",
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
