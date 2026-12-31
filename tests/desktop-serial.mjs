export async function exerciseSerial({page, expect}) {
  const nav = page.getByRole("navigation",{name:"Main navigation"});
  const button = (name,root=page) => root.getByRole("button",{name,exact:true});
  await button("Serial",nav).click();
  await button("New serial session").click();
  const form=page.getByRole("dialog");
  await form.getByLabel("Profile name").fill("Console A");
  const port = form.getByLabel("Serial port",{exact:true});
  const speed = form.getByLabel("Speed (bps)",{exact:true});
  await expect(port.locator("option")).toHaveText(["Choose at connect", "COM7", "COM9", "Enter manually…"]);
  await expect(port).toHaveValue("");
  const updatePorts = async (names) => page.evaluate(items => {
    window.fixture.detectedPorts = [
      {name:"COM7",kind:"Serial"}, {name:"COM9",kind:"Serial"},
      ...items.map(name => ({name,kind:"USB",manufacturer:"Adapter maker",product:"Lab UART ("+name+")",usbId:"0403:6001"})),
    ];
  }, names);
  await updatePorts(["COM12"]);
  await expect(port).toHaveValue("port:COM12", {timeout:8000});
  await expect(port.locator("option:checked")).toHaveText("COM12 · Lab UART · Adapter maker · 0403:6001 (just connected)");
  await updatePorts(["COM12","COM13"]);
  await expect(port).toHaveValue("", {timeout:8000});
  await expect(form.getByRole("status")).toContainText("Multiple ports");
  await port.selectOption("port:COM12");
  await updatePorts([]);
  await expect(port.locator("option:checked")).toHaveText("COM12 (not listed)", {timeout:8000});
  await expect(form.getByRole("status")).toContainText("not currently detected");
  await expect.poll(() => page.evaluate(() => window.fixture.serialOpens ?? 0)).toBe(0);
  await expect(speed).toHaveValue("9600");
  await port.selectOption({label:"Enter manually…"});
  await form.getByLabel("Port name",{exact:true}).fill("com27");
  await speed.selectOption("custom");
  await form.getByLabel("Custom speed (bps)").fill("28800");
  await form.getByText("Terminal settings",{exact:true}).click();
  await form.getByLabel("Enter sends").selectOption("crlf");
  await button("Save profile",form).click();
  await button("Actions for Console A").click();
  await page.getByRole("menuitem",{name:"Edit profile"}).click();
  await expect(port.locator("option:checked")).toHaveText("COM27 (not listed)");
  await expect(speed).toHaveValue("custom");
  await expect(form.getByLabel("Custom speed (bps)")).toHaveValue("28800");
  await port.selectOption({label:"COM7"});
  await speed.selectOption("115200");
  await expect(form.getByLabel("Custom speed (bps)")).toHaveCount(0);
  await button("Save profile",form).click();
  await button("Console A").click();
  const pane=page.getByRole("region",{name:"Serial terminal COM7"});
  await expect(pane.getByRole("status")).toHaveText("Connected");
  const input=pane.locator(".xterm-helper-textarea");
  await expect(input).toBeFocused();
  await button("New serial session").click();
  await expect(form.getByLabel("Serial port",{exact:true}).locator('option[value="port:COM7"]')).toBeDisabled({timeout:8000});
  await button("Cancel", form).click();
  await input.focus();
  await page.keyboard.type("hello");
  await page.keyboard.press("Enter");
  await expect.poll(()=>page.evaluate(()=>window.fixture.serialOutput)).toBe("hello\r\n");
  await page.evaluate(() => {
    const api = window.__TAURI_INTERNALS__;
    const invoke = api.invoke.bind(api);
    api.invoke = (command, args) => args?.action === "clipboard_read_text" ? Promise.resolve("paste") : invoke(command, args);
  });
  const screen = pane.locator(".xterm-screen");
  await screen.click({button:"right", modifiers:["Shift"], position:{x:10,y:8}});
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitem", {name:"Paste",exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.fixture.serialOutput)).toBe("hello\r\npaste");
  await expect(input).toBeFocused();
  await screen.click({button:"right", position:{x:10,y:8}});
  await expect.poll(()=>page.evaluate(()=>window.fixture.serialOutput)).toBe("hello\r\npastepaste");
  await page.evaluate(()=>window.fixture.emit("serial-data",{id:window.fixture.serialPort,data:btoa("Serial fixture ready")}));
  await expect(pane.locator(".xterm-rows")).toContainText("Serial fixture ready");
  await button("Hosts",nav).click();
  await button("Serial",nav).click();
  await expect(input).toBeFocused();
  await expect(pane.locator(".xterm-rows")).toContainText("Serial fixture ready");
  await page.evaluate(()=>window.fixture.emit("serial-closed",{id:window.fixture.serialPort,error:"Device disconnected"}));
  await expect(pane.getByRole("alert")).toContainText("Device disconnected");
  await button("Reconnect",pane).click();
  await expect(pane.getByRole("status")).toHaveText("Connected");
  await expect(pane.locator(".xterm-rows")).toContainText("Serial fixture ready");
  await button("Disconnect",pane).click();
  await expect(pane.getByRole("status")).toHaveText("Disconnected");
  await button("Close Console A").click();
  await expect(pane).toHaveCount(0);
  await expect(button("Console A")).toBeVisible();
  await button("New serial session").click();
  const plug = async name => page.evaluate(name => {
    window.fixture.detectedPorts = name ? [
      {name, kind:"USB", usbId:"0403:6001", usbSerial:"known-adapter"},
      {name:"COM99", kind:"USB", usbId:"0403:6001", usbSerial:"other-adapter"},
    ] : [];
  }, name);
  await plug("COM14");
  await expect(port.locator('option[value="port:COM14"]')).toHaveCount(1, {timeout:8000});
  await port.selectOption("port:COM14");
  await button("Connect",form).click();
  const usb = page.getByRole("region",{name:"Serial terminal COM14"});
  await expect(usb.getByRole("status")).toHaveText("Connected");
  await plug(null);
  await expect(usb.getByText(/Waiting for the USB adapter/)).toBeVisible({timeout:10000});
  await expect(button("Reconnect",usb)).toBeDisabled();
  await plug("COM17");
  await expect(usb.getByLabel("Recovery port")).toHaveValue("COM17",{timeout:8000});
  await expect(usb.getByLabel("Recovery port").locator("option")).toHaveCount(1);
  await expect(usb.getByRole("status")).toHaveText("Disconnected");
  await button("Reconnect",usb).click();
  await expect(page.getByRole("region",{name:"Serial terminal COM17"}).getByRole("status")).toHaveText("Connected");
  await expect.poll(()=>page.evaluate(()=>window.fixture.calls.filter(c=>c.args?.action==="serial_open").at(-1).args.payload.expectedUsbSerial)).toBe("known-adapter");
}
