import { useEffect, useState } from "react";
import { Activity } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { request } from "./api";
import { Modal, Button, ErrorBox } from "./ui";
import { message } from "./types";

export interface DiagnosticHost {id:string; name:string; hostname:string; port:number; kind:"ssh"|"rdp"}
interface Result {addresses:string[]; lookupMs:number; tcpMs?:number; connected:boolean; error?:string}

export function DiagnosticAction({onSelect}: {onSelect:()=>void}) {
  return <DropdownMenu.Item onSelect={onSelect}><Activity size={14}/>Test connection</DropdownMenu.Item>;
}
export function HostDiagnostics({host,onClose}:{host:DiagnosticHost; onClose:()=>void}) {
  const [attempt,retry] = useState(0);
  const [result,setResult] = useState<Result>();
  const [error,setError] = useState("");
  useEffect(() => {
    let current = true;
    setResult(undefined); setError("");
    void request<Result>("host_check",{id:host.id,kind:host.kind}).then(r => {
      if (current) setResult(r);
    }).catch(e => { if(current) setError(message(e)); });
    return () => { current = false; };
  },[host.id,host.kind,attempt]);
  return <Modal open title={"Test connection · "+host.name} description={"From this computer to "+host.hostname+" on TCP port "+host.port}
    onOpenChange={open => {if(!open) onClose();}}>
    <div className="modal-body" role="status">
      {!error && !result && <p>Checking address and port…</p>}
      {result && <><p>Address resolution · {result.lookupMs} ms</p><code>{result.addresses.join(", ")}</code>
        <h3>{result.connected ? "TCP connection succeeded" : "TCP connection failed"}</h3>
        {result.connected && <p>Connected in {result.tcpMs} ms.</p>}</>}
      <ErrorBox error={error || result?.error || ""}/>
    </div><footer className="modal-footer"><Button disabled={!error && !result} onClick={() => retry(n => n+1)}>Test again</Button>
      <Button variant="primary" onClick={onClose}>Done</Button></footer>
  </Modal>;
}
