import type { DragEventHandler, ReactNode } from "react";
import { DropdownMenu } from "radix-ui";
import { MoreHorizontal } from "lucide-react";
import { IconButton } from "./ui";
import { presetFor, usesMongoSrv, type DatabaseProfile } from "./databaseProfiles";
import "./connection-cards.css";

export function serverAddress(user: string, host: string, port?: number) {
  const address = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  return (user ? user + "@" : "") + address + (port ? ":" + port : "");
}

export function databaseAddress(profile: DatabaseProfile) {
  return presetFor(profile).engine === "sqlite" ? profile.path :
    serverAddress(profile.username, profile.host, usesMongoSrv(profile) ? undefined : profile.port);
}

export interface ConnectionRow { environment?: ReactNode; group?: string; lastConnected: string }
type Props = {
  row?: ConnectionRow;
  quickActions?: ReactNode;
  name: string;
  address: string;
  endpoint?: string;
  username?: string;
  summary?: string;
  icon: ReactNode;
  method: ReactNode;
  label?: string;
  details?: ReactNode;
  status?: string;
  active?: boolean;
  disabled?: boolean;
  color?: string;
  favorite?: ReactNode;
  actions?: ReactNode;
  selectControl?: ReactNode;
  onDragStart?: DragEventHandler<HTMLElement>;
  onDragEnd?: DragEventHandler<HTMLElement>;
  onOpen: () => void;
};

export function ConnectionCard({ name, address, endpoint, username, summary, icon, method, label, details, status,
  active, disabled, color, favorite, actions, selectControl, onOpen, row, quickActions, onDragStart, onDragEnd }: Props) {
  const description = summary ? address + "\n" + summary : address;
  const menu = actions && <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild><IconButton className="connection-card-menu" label={`Actions for ${name}`}><MoreHorizontal size={16} /></IconButton></DropdownMenu.Trigger>
      <DropdownMenu.Portal><DropdownMenu.Content className="ui-menu" align="end" sideOffset={4} collisionPadding={8}>{actions}</DropdownMenu.Content></DropdownMenu.Portal>
    </DropdownMenu.Root>;
  if (row) return <tr className={"connection-row" + (active ? " is-current" : "")}
      draggable={!!onDragStart} onDragStart={onDragStart} onDragEnd={onDragEnd}>
    <td><div className="host-row-name">{selectControl}
      <button type="button" onClick={onOpen} disabled={disabled} aria-label={label || name} title={name}>
        <span className="connection-card-icon" aria-hidden="true">{icon}</span><strong>{name}</strong>{favorite}
        {status && <span className="connection-live" title={status}><i aria-hidden="true"/><span className="sr-only">{status}</span></span>}
      </button></div></td>
    <td className="host-address" title={description}>{endpoint ? <>{endpoint}{username && <span className="host-user">{username}</span>}</> : address}</td>
    <td>{row.environment || "—"}</td><td>{row.group || "—"}</td><td>{row.lastConnected}</td>
    <td><div className="host-list-actions">{quickActions}{menu}</div></td>
  </tr>;
  return <article className={"connection-card" + (active ? " is-current" : "")}
    draggable={!!onDragStart} onDragStart={onDragStart} onDragEnd={onDragEnd}>
    <button type="button" className="connection-card-open" aria-label={label || name}
      title={(label || "Connect to " + name) + "\n" + description} disabled={disabled} onClick={onOpen}>
      <span className="connection-card-top">
        <span className="connection-card-icon" style={{color}} aria-hidden="true">{icon}</span>
        <span className="connection-card-identity">
          <strong>{name}{favorite}</strong>
          <span className="connection-card-address">{endpoint || address}</span>
        </span>
      </span>
      <span className="connection-card-meta">
        {username && <span className="host-user">{username}</span>}
        <span className="connection-method">{method}</span>
        {details}
        {status && <span className="connection-live"><i aria-hidden="true" />{status}</span>}
      </span>
    </button>
    {menu}
    {quickActions && <div className="host-quick-actions">{quickActions}</div>}
    {selectControl}
  </article>;
}
