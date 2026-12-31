import { useRef, useState } from "react";
import { Activity, ArrowRight, BellPlus, CheckCircle2, Clipboard, Globe2, Search, ShieldCheck, ShieldAlert, Trash2 } from "lucide-react";
import { endpointKey, endpointName, expiryBand, expiryLabel, watchLimit, type CertificateResult, type TlsTarget } from "./certificateWatch";
import type { CertificateWatch } from "./useCertificateWatchlist";
import { request } from "./api";
import { writeClipboardText } from "./clipboard";
import { Button, Empty, ErrorBox, Field, IconButton, PageHeader } from "./ui";
import { message, type Host } from "./types";
import "./network-tools.css";

type NetworkMode = "dns" | "ping" | "trace" | "scan";
type ProbeResult = {
  operation: NetworkMode;
  addresses?: string[];
  lookupMs?: number;
  address?: string;
  output?: string;
  success?: boolean;
  code?: number;
  timedOut?: boolean;
  truncated?: boolean;
  ports?: { port: number; reachable: boolean; elapsedMs: number; detail?: string }[];
};
type ApiResponse = {
  status: number;
  reason: string;
  elapsedMs: number;
  headers: [string, string][];
  body: string;
  encoding: "text" | "base64";
  truncated: boolean;
};
type Mode = "network" | "certificates" | "api";
type CommandResult = ProbeResult | CertificateResult | ApiResponse;

const networkOperations: { id: NetworkMode; label: string }[] = [
  { id:"dns", label:"DNS lookup" },
  { id:"ping", label:"Ping" },
  { id:"trace", label:"Traceroute" },
  { id:"scan", label:"TCP ports" },
];
const methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];
const plainHttp = (url: string) => /^http:\/\//i.test(url.trim());
const mutates = (method: string) => !["GET", "HEAD", "OPTIONS"].includes(method);

function useOperation<T extends CommandResult>() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<T>();
  const [checkedAt, setCheckedAt] = useState(0);
  const inFlight = useRef(false);
  const clear = () => { setError(""); setResult(undefined); };
  const run = async (execute: () => Promise<T | undefined>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    clear();
    try {
      setResult(await execute());
      setCheckedAt(Date.now());
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  };
  return { busy, error, result, run, clear, checkedAt };
}

function SourceField({ hosts, onSelect, disabled }: { hosts: Host[]; onSelect: (host: Host) => void; disabled: boolean }) {
  if (!hosts.length) return null;
  return <Field label="Use a saved SSH host">
    <select value="" disabled={disabled} onChange={event => {
      const host = hosts.find(item => item.id === event.target.value);
      if (host) onSelect(host);
    }}>
      <option value="">Choose host…</option>
      {hosts.map(host => <option key={host.id} value={host.id}>{host.name} · {host.hostname}</option>)}
    </select>
  </Field>;
}

function CopyValue({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState("");
  const copy = async () => {
    try {
      await writeClipboardText(value);
      setState("Copied");
    } catch (err) { setState(message(err)); }
  };
  return <div className="network-copy">
    <Button variant="ghost" onClick={() => void copy()} aria-label={label}><Clipboard size={14}/>{label}</Button>
    <small role="status">{state}</small>
  </div>;
}

function NetworkWorkspace({ hosts }: { hosts: Host[] }) {
  const [host, setHost] = useState("");
  const [operation, setOperation] = useState<NetworkMode>("dns");
  const [startPort, setStartPort] = useState(22);
  const [endPort, setEndPort] = useState(22);
  const { busy, result, error, run, clear } = useOperation<ProbeResult>();
  const validRange = Number.isInteger(startPort) && Number.isInteger(endPort) &&
    startPort >= 1 && endPort <= 65535 && endPort >= startPort && endPort - startPort < 64;
  return <section className="page network-page">
    <PageHeader title="Network Toolkit" description="Diagnose connectivity from this computer."/>
    <div className="network-workbench">
      <form className="network-panel network-controls" onChangeCapture={clear} onSubmit={event => {
        event.preventDefault();
        if (host.trim() && (operation !== "scan" || validRange))
          void run(() => request("network_probe", { operation, host, startPort, endPort }));
      }}>
        <h2>Probe</h2>
        <div role="group" aria-label="Network operation" className="network-segments">
          {networkOperations.map(item => <Button key={item.id} disabled={busy} aria-pressed={operation === item.id}
            onClick={() => { if (item.id !== operation) clear(); setOperation(item.id); }}>{item.label}</Button>)}
        </div>
        <SourceField hosts={hosts} disabled={busy} onSelect={item => {
          setHost(item.hostname);
          setStartPort(item.port);
          setEndPort(item.port);
        }}/>
        <Field label="Host or IP address">
          <input required value={host} maxLength={255} disabled={busy} placeholder="server.example.com" onChange={event => setHost(event.target.value)}/>
        </Field>
        {operation === "scan" && <>
          <div className="network-fields">
            <Field label="Start port"><input type="number" min={1} max={65535} value={startPort || ""} required disabled={busy} onChange={e => setStartPort(Number(e.target.value))}/></Field>
            <Field label="End port"><input type="number" min={1} max={65535} value={endPort || ""} required disabled={busy} onChange={e => setEndPort(Number(e.target.value))}/></Field>
          </div>
          <small className="network-hint">Up to 64 consecutive TCP ports per scan.</small>
        </>}
        {operation === "trace" && <small className="network-hint">Trace up to 12 hops without reverse DNS lookups.</small>}
        <Button type="submit" variant="primary" busy={busy} disabled={!host.trim() || (operation === "scan" && !validRange)}><Activity size={16}/>Run probe</Button>
      </form>
      <section className="network-panel network-results" aria-label="Probe results">
        <h2>Results</h2>
        <ErrorBox error={error}/>
        {busy && <p role="status" className="network-hint">Running network probe…</p>}
        {!error && !result && !busy && <Empty title="Ready to probe" description="Choose an operation and enter a target." icon={<Globe2 size={28}/>}/>}
        {result && <>
          {!!result.addresses?.length && <div className="network-addresses">
            <span>Resolved addresses {result.lookupMs !== undefined && <small> · {result.lookupMs} ms</small>}</span>
            {result.addresses.map(address => <code key={address}>{address}</code>)}
            <CopyValue value={result.addresses.join("\n")} label="Copy addresses"/>
          </div>}
          {result.output !== undefined && <>
            <div role="status" className="network-output-summary">
              <span className="network-status" data-good={result.success && !result.timedOut}>{result.timedOut ? "Timed out" : result.success ? "Command completed" : "Command failed"}</span>
              <code>{result.address}</code>
              <CopyValue value={result.output} label="Copy output"/>
            </div>
            <pre className="network-output">{result.output}</pre>
            {result.truncated && <p className="network-hint">Output was truncated.</p>}
          </>}
          {result.ports && <>
            <div role="status" className="network-output-summary">
              <span>{result.ports.filter(p => p.reachable).length} reachable of {result.ports.length} ports</span>
              <CopyValue value={result.ports.map(p => `${p.port}\t${p.reachable ? "Reachable" : "Unavailable"}\t${p.elapsedMs} ms`).join("\n")} label="Copy ports"/>
            </div>
            <div className="network-scroll"><table className="network-table"><thead><tr><th>Port</th><th>Status</th><th>Time</th></tr></thead><tbody>
              {result.ports.map(p => <tr key={p.port}><td>{p.port}</td><td><span title={p.detail} className="network-status" data-good={p.reachable}>{p.reachable ? "Reachable" : "Unavailable"}</span></td><td>{p.elapsedMs} ms</td></tr>)}
            </tbody></table></div>
          </>}
        </>}
      </section>
    </div>
  </section>;
}

function CertificatesWorkspace({ hosts, watch }: { hosts: Host[]; watch: CertificateWatch }) {
  const [host, setHost] = useState("");
  const [port, setPort] = useState(443);
  const [serverName, setServerName] = useState("");
  const { busy, result, error, run, clear, checkedAt } = useOperation<CertificateResult>();
  const target = {host, port, serverName};
  const watched = watch.items.some(item => endpointKey(item) === endpointKey(target));
  const openWatch = (item: TlsTarget) => {
    setHost(item.host);
    setPort(item.port);
    setServerName(item.serverName);
    void run(() => watch.inspect(item));
  };
  const inspect = (event: React.FormEvent) => {
    event.preventDefault();
    if (host.trim() && Number.isInteger(port) && port >= 1 && port <= 65535)
      void run(() => watch.inspect(target));
  };
  return <section className="page network-page">
    <PageHeader title="Certificate Manager" description="Inspect a TLS endpoint, its certificate chain and expiry."/>
    <div className="network-workbench">
      <div className="certificate-side">
      <form className="network-panel network-controls" onChangeCapture={clear} onSubmit={inspect}>
        <h2>TLS endpoint</h2>
        <SourceField hosts={hosts} disabled={busy} onSelect={item => { setHost(item.hostname); setServerName(""); }}/>
        <Field label="Host or IP address"><input required disabled={busy} value={host} maxLength={255} placeholder="server.example.com" onChange={event => setHost(event.target.value)}/></Field>
        <Field label="TLS port"><input required type="number" disabled={busy} min={1} max={65535} value={port || ""} onChange={event => setPort(Number(event.target.value))}/></Field>
        <Field label="Server name (SNI)" hint="Optional hostname for virtual hosts and identity verification.">
          <input disabled={busy} value={serverName} maxLength={255} onChange={event => setServerName(event.target.value)} placeholder="Same as host"/>
        </Field>
        <Button type="submit" variant="primary" busy={busy} disabled={!!watch.checking || !host.trim() || !Number.isInteger(port) || port < 1 || port > 65535}><Search size={16}/>Inspect certificate</Button>
        {result && !watched && <Button disabled={watch.items.length >= watchLimit || !!watch.checking}
          onClick={() => watch.add(target, result, checkedAt)}><BellPlus size={15}/>Add to watchlist</Button>}
      </form>
      <section className="network-panel certificate-watch" aria-label="Certificate watchlist">
        <h2>Watchlist · {watch.items.length}</h2>
        <small className="network-hint">Watched endpoints are checked every 6 hours while this workspace is open on this device. Get alerts at 30, 14 and 7 days, on expiry or when the fingerprint changes.</small>
        {!watch.items.length && <small className="network-hint">Inspect a certificate to add it here.</small>}
        {watch.items.length >= watchLimit && <small>Watchlist full. Remove an endpoint to add another.</small>}
        {[...watch.items].sort((a,b) => a.expiresAt - b.expiresAt).map(item => {
          const label = endpointName(item);
          const remaining = item.expiresAt - Date.now();
          return <article key={endpointKey(item)}>
            <div><button type="button" disabled={!!watch.checking} onClick={() => openWatch(item)}
              title="Inspect again" aria-label={"Inspect " + label}>{label}</button>
              <IconButton label={"Remove " + label + " from watchlist"} onClick={() => watch.remove(item)}><Trash2 size={14}/></IconButton>
            </div>
            <small className="network-hint">{watch.checking === endpointKey(item) ? "Checking…" : "Checked " + new Date(item.checkedAt).toLocaleString()}</small>
            {item.unavailable ? <small className="watch-failure">Check failed · Select endpoint to retry</small> : <>
              {!item.verified && <small className="watch-failure">Verification failed</small>}
              <small data-expiry={expiryBand(remaining)}>{expiryLabel(remaining)}</small>
            </>}
            {item.baseline !== item.fingerprint && <details>
              <summary>Fingerprint changed</summary>
              <small>Previous SHA-256</small><code>{item.baseline}</code>
              <small>Last observed SHA-256</small><code>{item.fingerprint}</code>
              <Button variant="ghost" disabled={!!watch.checking || item.unavailable} onClick={() => watch.acknowledge(item)}>Acknowledge change</Button>
            </details>}
          </article>;
        })}
      </section>
      </div>
      <section className="network-panel network-results" aria-label="Certificate details">
        <h2>Certificates</h2>
        <ErrorBox error={error}/>
        {busy && <p role="status" className="network-hint">Checking the TLS handshake…</p>}
        {!error && !busy && !result && <Empty title="Ready to inspect" description="Connect to a TLS endpoint to inspect its certificates." icon={<ShieldCheck size={28}/>}/>}
        {result && <>
          <small className="network-hint certificate-target">{endpointName(target)} · {new Date(checkedAt).toLocaleString()}</small>
          <div className="network-validation" data-good={result.validated} role="status">
            {result.validated ? <CheckCircle2 size={19}/> : <ShieldAlert size={19}/>}
            <div><strong>{result.validated ? "Chain and hostname verified" : "Verification failed"}</strong><p>{result.validated ? result.protocol : result.validation}</p></div>
          </div>
          <small className="network-hint">Verification uses trusted roots, certificate dates and endpoint identity. Revocation is not checked.</small>
          {result.chainSource === "verification" && <small className="network-hint">Showing the available verification chain.</small>}
          <CopyValue label="Copy certificate chain" value={result.certificates.map(cert => cert.pem).join("")}/>
          {result.certificates.map((certificate, index) => <details key={certificate.sha256} className="network-certificate" open={index === 0}>
            <summary><span>{index === 0 ? "Server certificate" : `Chain certificate ${index}`}</span><span className="network-status" data-expiry={expiryBand(certificate.secondsRemaining * 1000)}>{expiryLabel(certificate.secondsRemaining * 1000)}</span></summary>
            <dl className="network-data">
              <dt>Subject</dt><dd>{certificate.subject}</dd>
              <dt>Issuer</dt><dd>{certificate.issuer}</dd>
              <dt>Valid from</dt><dd>{certificate.validFrom}</dd>
              <dt>Valid until</dt><dd>{certificate.validUntil}</dd>
              <dt>Serial number</dt><dd><code>{certificate.serial}</code></dd>
              <dt>SHA-256 fingerprint</dt><dd><code>{certificate.sha256}</code><CopyValue label="Copy fingerprint" value={certificate.sha256}/></dd>
              <dt>Alternative names</dt><dd>{certificate.names.join(", ") || "None"}</dd>
            </dl>
            <CopyValue label="Copy PEM" value={certificate.pem}/>
          </details>)}
        </>}
      </section>
    </div>
  </section>;
}

function responseText(result: ApiResponse, pretty: boolean) {
  if (!pretty || result.encoding === "base64" || result.truncated) return result.body;
  try { return JSON.stringify(JSON.parse(result.body), null, 2); }
  catch { return result.body; }
}

function ApiWorkspace() {
  const [method, setMethod] = useState("GET");
  const [url, setUrl] = useState("");
  const [headers, setHeaders] = useState("");
  const [body, setBody] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [systemProxy, setSystemProxy] = useState(false);
  const [responseTab, setResponseTab] = useState<"body" | "headers">("body");
  const [pretty, setPretty] = useState(true);
  const { busy, result, error, run, clear } = useOperation<ApiResponse>();
  const bodyAllowed = method !== "GET" && method !== "HEAD";
  const needConfirm = mutates(method) || plainHttp(url);
  const updateTarget = (value: string) => { setUrl(value); setConfirmed(false); };
  const requestPayload = { method, url, headers, body: bodyAllowed ? body : "", systemProxy };
  return <section className="page network-page">
    <PageHeader title="API Client" description="Send HTTP requests and inspect status, response headers and payloads."/>
    <div className="network-workbench api-workbench">
      <form className="network-panel network-controls" onChangeCapture={clear} onSubmit={event => {
        event.preventDefault();
        if (url.trim() && (!needConfirm || confirmed)) {
          setConfirmed(false);
          void run(() => request("api_request", requestPayload));
        }
      }}>
        <h2>Request</h2>
        <div className="api-address">
          <Field label="Method"><select value={method} disabled={busy} onChange={event => { setMethod(event.target.value); setConfirmed(false); }}>
            {methods.map(item => <option key={item}>{item}</option>)}
          </select></Field>
          <Field label="Request URL"><input value={url} maxLength={8192} disabled={busy} required spellCheck={false} onChange={event => updateTarget(event.target.value)} placeholder="https://api.example.com/health"/></Field>
        </div>
        <Field label="Headers" hint="One header per line.">
          <textarea rows={5} maxLength={32768} value={headers} disabled={busy} spellCheck={false} placeholder={"Accept: application/json\nAuthorization: Bearer …"} onChange={event => { setHeaders(event.target.value); setConfirmed(false); }}/>
        </Field>
        {bodyAllowed && <Field label="Request body" hint="Set Content-Type in the headers if required.">
          <textarea rows={8} maxLength={1048576} value={body} disabled={busy} spellCheck={false} placeholder={'{"key":"value"}'} onChange={event => { setBody(event.target.value); setConfirmed(false); }}/>
        </Field>}
        <label className="checkbox-field"><input type="checkbox" disabled={busy} checked={systemProxy} onChange={event => {
          setSystemProxy(event.target.checked); setConfirmed(false);
        }}/>Use system proxy</label>
        {needConfirm && <label className="checkbox-field"><input type="checkbox" disabled={busy} checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/>
          {plainHttp(url)
            ? mutates(method) ? "Confirm sending this request over unencrypted HTTP, which may modify the endpoint" : "Confirm sending this request over unencrypted HTTP"
            : "I confirm sending this request, which may modify the endpoint"}
        </label>}
        <Button type="submit" variant="primary" busy={busy} disabled={!url.trim() || (needConfirm && !confirmed)}><ArrowRight size={16}/>Send request</Button>
        <small className="network-hint">Redirects are shown in the response. TLS certificates are verified and request data stays in this view.</small>
      </form>
      <section className="network-panel network-results" aria-label="API response">
        <h2>Response</h2>
        <ErrorBox error={error}/>
        {busy && <p role="status" className="network-hint">Waiting for response…</p>}
        {!error && !busy && !result && <Empty title="No response yet" description="Enter a URL and send a request." icon={<Globe2 size={28}/>}/>}
        {result && <>
          <div className="network-output-summary" role="status">
            <span className="network-status" data-good={result.status >= 200 && result.status < 300}>{result.status} {result.reason}</span>
            <code>{result.elapsedMs} ms</code>
            {result.truncated && <small>Body truncated at 1 MiB</small>}
          </div>
          <div className="network-segments" role="group" aria-label="Response view">
            <Button aria-pressed={responseTab === "body"} onClick={() => setResponseTab("body")}>Body</Button>
            <Button aria-pressed={responseTab === "headers"} onClick={() => setResponseTab("headers")}>Headers ({result.headers.length})</Button>
          </div>
          {responseTab === "body" ? <>
            {result.encoding === "base64" && <p className="network-hint">Binary body shown as Base64.</p>}
            <div className="network-output-summary">
              {result.encoding === "text" && <label className="checkbox-field"><input type="checkbox" checked={pretty} onChange={event => setPretty(event.target.checked)}/>Format JSON</label>}
              <CopyValue label="Copy body" value={responseText(result, pretty)}/>
            </div>
            <pre className="network-output">{responseText(result, pretty) || "Empty response body"}</pre>
          </> : <>
            <CopyValue label="Copy headers" value={result.headers.map(([name,value]) => `${name}: ${value}`).join("\n")}/>
            <div className="network-scroll"><table className="network-table"><thead><tr><th>Name</th><th>Value</th></tr></thead><tbody>
              {result.headers.map(([name,value],index) => <tr key={name + index}><td>{name}</td><td>{value}</td></tr>)}
            </tbody></table></div>
          </>}
        </>}
      </section>
    </div>
  </section>;
}

export default function NetworkTools({mode, hosts = [], watch}: {mode: Mode; hosts?: Host[]; watch: CertificateWatch}) {
  if (mode === "network") return <NetworkWorkspace hosts={hosts}/>;
  if (mode === "certificates") return <CertificatesWorkspace hosts={hosts} watch={watch}/>;
  return <ApiWorkspace/>;
}
