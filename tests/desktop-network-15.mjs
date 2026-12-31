import assert from "node:assert/strict";

export async function exerciseNetwork15({ page, expect, nav, fixture }) {
  await nav("Tools section").click();
  await expect(nav("Network Toolkit")).toBeVisible();
  await page.evaluate(() => {
    const api = window.__TAURI_INTERNALS__;
    const invoke = api.invoke.bind(api);
    window.fixture.probes = [];
    api.invoke = async (command, args) => {
      if (command !== "request") return invoke(command, args);
      const { action, payload } = args;
      if (action === "network_probe") {
        window.fixture.probes.push({action, payload});
        if (payload.host === "bad.example.invalid") throw new Error("DNS lookup failed");
        if (payload.operation === "dns") return {operation:"dns",addresses:["192.0.2.17"],lookupMs:1};
        if (payload.operation === "scan") return {operation:"scan",addresses:["192.0.2.17"],ports:[
          {port:80,reachable:true,elapsedMs:2},{port:81,reachable:false,elapsedMs:7,detail:"refused"}
        ]};
        return {operation:payload.operation,address:"192.0.2.17",success:true,output:payload.operation+" output",code:0};
      }
      if (action === "certificate_inspect") {
        window.fixture.probes.push({action,payload});
        return {validated:false,validation:"self-signed certificate",certificates:[{
          subject:"CN=host.example.invalid",issuer:"CN=Test CA",serial:"01",
          validFrom:"Jan 1 00:00:00 2026 GMT",validUntil:"Jan 1 00:00:00 2027 GMT",
          secondsRemaining:432000,sha256:window.fixture.fingerprint || "AA:BB:CC:DD",names:["host.example.invalid"],pem:"certificate-data"
        }],chainSource:"presented"};
      }
      if (action === "api_request") {
        window.fixture.probes.push({action,payload});
        return {status:201,reason:"Created",elapsedMs:12,body:'{"created":true}',
          encoding:"text",headers:[["content-type","application/json"]],truncated:false};
      }
      return invoke(command, args);
    };
  });
  const button = (name) => page.getByRole("button", {name,exact:true});
  const probe = () => button("Run probe").click();
  const hostInput = page.getByLabel("Host or IP address", {exact:true});
  await nav("Network Toolkit").click();
  await expect(page.getByRole("heading",{name:"Network Toolkit",exact:true})).toBeVisible();
  await page.getByRole("combobox",{name:/Use a saved SSH host/}).selectOption(fixture.state_load.hosts[0].id);
  await expect(hostInput).toHaveValue(fixture.state_load.hosts[0].hostname);
  await probe();
  await expect(page.getByText("192.0.2.17",{exact:true})).toBeVisible();
  await hostInput.fill("other.example.invalid");
  await expect(page.getByText("192.0.2.17",{exact:true})).toHaveCount(0);
  for (const [label,output] of [["Ping","ping output"],["Traceroute","trace output"]]) {
    await button(label).click();
    await probe();
    await expect(page.getByText(output,{exact:true})).toBeVisible();
  }
  await button("TCP ports").click();
  await page.getByLabel("Start port",{exact:true}).fill("80");
  await page.getByLabel("End port",{exact:true}).fill("180");
  await expect(button("Run probe")).toBeDisabled();
  await page.getByLabel("End port",{exact:true}).fill("81");
  await probe();
  await expect(page.getByText("1 reachable of 2 ports",{exact:true})).toBeVisible();
  await expect(page.getByText("Unavailable",{exact:true})).toBeVisible();
  await button("DNS lookup").click();
  await hostInput.fill("bad.example.invalid");
  await probe();
  await expect(page.getByRole("alert")).toContainText("DNS lookup failed");
  await nav("Certificates").click();
  await expect(page.getByRole("heading",{name:"Certificate Manager",exact:true})).toBeVisible();
  await hostInput.fill("host.example.invalid");
  await page.getByLabel("TLS port",{exact:true}).fill("8443");
  await page.getByLabel("Server name (SNI)",{exact:false}).fill("virtual.example.invalid");
  await button("Inspect certificate").click();
  await expect(page.getByText("Verification failed",{exact:true})).toBeVisible();
  await expect(page.getByText("AA:BB:CC:DD",{exact:true})).toBeVisible();
  await expect(page.getByText("5 days left",{exact:true})).toBeVisible();
  await button("Add to watchlist").click();
  const watchlist = page.getByRole("region",{name:"Certificate watchlist"});
  await expect(watchlist).toContainText("host.example.invalid:8443");
  await hostInput.fill("new.example.invalid");
  await expect(page.getByText("AA:BB:CC:DD",{exact:true})).toHaveCount(0);
  await expect(page.getByText("Ready to inspect",{exact:true})).toBeVisible();
  await page.evaluate(() => { window.fixture.fingerprint="11:22:33:44"; });
  await watchlist.getByRole("button",{name:/^Inspect host/}).click();
  await expect(watchlist).toContainText("Fingerprint changed");
  await watchlist.getByText("Fingerprint changed").click();
  await expect(watchlist).toContainText("AA:BB:CC:DD");
  await expect(watchlist).toContainText("11:22:33:44");
  await button("Acknowledge change").click();
  await expect(watchlist).not.toContainText("Fingerprint changed");
  await page.getByLabel("TLS port",{exact:true}).fill("443");
  await expect(page.getByText("Ready to inspect",{exact:true})).toBeVisible();
  await watchlist.getByRole("button",{name:/^Remove host/}).click();
  await expect(watchlist).toContainText("Watchlist · 0");
  await nav("API Client").click();
  await expect(page.getByRole("heading",{name:"API Client",exact:true})).toBeVisible();
  await page.getByRole("combobox",{name:/Method/}).selectOption("POST");
  await page.getByLabel("Request URL",{exact:true}).fill("http://127.0.0.1:8080/test");
  await page.getByRole("textbox",{name:/^Headers/}).fill("Content-Type: application/json");
  await page.getByLabel("Request body",{exact:false}).fill('{"x":1}');
  await expect(button("Send request")).toBeDisabled();
  await page.getByRole("checkbox",{name:/confirm sending this request/i}).check();
  await button("Send request").click();
  await expect(page.getByText("201 Created",{exact:true})).toBeVisible();
  await expect(page.locator(".network-output")).toContainText('"created": true');
  await button("Headers (1)").click();
  await expect(page.getByText("application/json",{exact:true})).toBeVisible();
  await button("Body").click();
  await page.getByLabel("Request URL",{exact:true}).fill("https://example.invalid/new");
  await expect(page.getByText("201 Created",{exact:true})).toHaveCount(0);
  const calls = await page.evaluate(() => window.fixture.probes);
  assert.equal(calls.filter(call => call.action === "network_probe").length,5);
  assert.deepEqual(calls.at(-2),{action:"certificate_inspect",payload:{
    host:"host.example.invalid",port:8443,serverName:"virtual.example.invalid"
  }});
  assert.deepEqual(calls.at(-1),{action:"api_request",payload:{
    method:"POST",url:"http://127.0.0.1:8080/test",headers:"Content-Type: application/json",body:'{"x":1}',systemProxy:false
  }});
  return {networkDiagnostics:true,tlsDetailsAndErrors:true,httpRequestAndResponse:true,watchlist:true,staleResultsCleared:true};
}
