import { Bell, CircleAlert, CheckCircle2, Inbox } from "lucide-react";
import { Button, Empty, IconButton, Modal } from "./ui";
import "./notification-center.css";

export type Destination = "Certificates" | "Operations" | "Transfers" | "Terminal" | "Serial";
export type NotificationEntry = {id:string; text:string; error:boolean; timestamp:number; destination?:Destination; target?:string; workspace?:string};
export function appendNotification(current:NotificationEntry[], entry:NotificationEntry) {
  if (current[0]?.text === entry.text && current[0]?.error === entry.error &&
      current[0].target === entry.target && current[0].destination === entry.destination &&
      current[0].workspace === entry.workspace && entry.timestamp - current[0].timestamp < 1500) return current;
  return [entry,...current].slice(0,100);
}
export function NotificationTrigger({unread, onOpen}:{unread:number; onOpen:()=>void}) {
  return <IconButton label={unread ? `Notifications (${unread} unread)` : "Notifications"} className="notification-trigger" onClick={onOpen}>
    <Bell size={16}/>{!!unread && <i aria-hidden="true"/>}
  </IconButton>;
}
export function NotificationCenter({open, entries, onClose, onClear, onVisit}:{open:boolean; entries:NotificationEntry[]; onClose:()=>void; onClear:()=>void; onVisit:(item:NotificationEntry)=>void}) {
  return <Modal open={open} onOpenChange={v=>{if(!v)onClose();}} title="Notifications" description="Activity from the current application session." wide>
    <div className="modal-body notification-list" aria-label="Recent notifications">
      {!entries.length ? <Empty title="You're all caught up" description="Connection and transfer events will appear here." icon={<Inbox size={26}/>}/> :
      entries.map(item=><article key={item.id} className="notification-entry">
        {item.error ? <CircleAlert size={17} className="notification-error"/> : <CheckCircle2 size={17} className="notification-success"/>}
        <div><span>{item.text}</span><time dateTime={new Date(item.timestamp).toISOString()}>{new Date(item.timestamp).toLocaleTimeString()}</time></div>
        {item.destination && <Button variant="ghost" onClick={()=>{onClose(); onVisit(item);}}>Open {item.destination}</Button>}
      </article>)}
    </div>
    <footer className="modal-footer"><Button disabled={!entries.length} onClick={onClear}>Clear history</Button><Button variant="primary" onClick={onClose}>Done</Button></footer>
  </Modal>;
}
