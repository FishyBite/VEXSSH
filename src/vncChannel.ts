import { request } from "./api";
import { message } from "./types";

/** noVNC's raw-channel contract. The backend carries RFB over a verified SSH session. */
export class VncChannel {
  readonly id = crypto.randomUUID();
  binaryType = "arraybuffer";
  protocol = "";
  readyState: number = WebSocket.CONNECTING;
  onopen: (()=>void)|null = null;
  onclose: ((event:CloseEvent)=>void)|null = null;
  onmessage: ((event:MessageEvent<ArrayBuffer>)=>void)|null = null;
  onerror: (()=>void)|null = null;
  private writes = Promise.resolve();
  constructor(private readonly failed:(error:string)=>void) {}
  async connect(sessionId:string,port:number) {
    try {
      await request("vnc_open",{id:this.id,sessionId,port});
      if(this.readyState===WebSocket.CLOSED) {
        await request("vnc_close",{id:this.id});
        return;
      }
      this.readyState=WebSocket.OPEN; this.onopen?.();
      while(this.readyState===WebSocket.OPEN) {
        const result=await request<{closed?:boolean;data?:string}|null>("vnc_read",{id:this.id});
        if(this.readyState!==WebSocket.OPEN) break;
        if(result?.closed) { this.close(); break; }
        if(result?.data) this.onmessage?.(new MessageEvent("message",{
          data:Uint8Array.from(atob(result.data),c=>c.charCodeAt(0)).buffer,
        }));
      }
    } catch(e) { this.fail(e); }
  }
  send(bytes:Uint8Array) {
    // noVNC reuses its send buffer immediately, so copy before queueing.
    const data = bytes.slice();
    this.writes=this.writes.then(async()=>{
      for(let offset=0; offset<data.length && this.readyState===WebSocket.OPEN; offset+=32768) {
        await request("vnc_write",{id:this.id,data:btoa(String.fromCharCode(...data.subarray(offset,offset+32768)))});
      }
    }).catch(e=>this.fail(e));
  }
  private fail(error:unknown) {
    if(this.readyState===WebSocket.CLOSED) return;
    this.failed(message(error)); this.close();
  }
  close() {
    if(this.readyState===WebSocket.CLOSED) return;
    this.readyState=WebSocket.CLOSED;
    void request("vnc_close",{id:this.id}).catch(()=>{});
    queueMicrotask(()=>this.onclose?.(new CloseEvent("close",{code:1000,wasClean:true})));
  }
}
