import { useState } from "react";
import { Button, Field, Modal } from "./ui";
import { tabColors, type TabColor, type TabGroup } from "./terminalPreferences";

export function TerminalTabGroupDialog({ tab, groups, current, onSave, onRemove, onClose }:{
  tab: string; groups: TabGroup[]; current?: TabGroup;
  onSave: (id: string, name: string, color: TabColor) => void;
  onRemove: () => void; onClose: () => void;
}) {
  const [target, setTarget] = useState(current?.id ?? "");
  const [name, setName] = useState(current?.name ?? "");
  const [color, setColor] = useState<TabColor>(current?.color ?? "Blue");
  return <Modal open title="Tab group" description={tab} onOpenChange={open => { if (!open) onClose(); }}>
    <form onSubmit={e => { e.preventDefault(); if (name.trim()) onSave(target, name.trim(), color); }}>
      <div className="modal-body terminal-group-editor">
        <Field label="Group"><select value={target} onChange={e => {
          const group = groups.find(g => g.id === e.target.value);
          setTarget(e.target.value); setName(group?.name ?? ""); setColor(group?.color ?? "Blue");
        }}><option value="">New group</option>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
        <Field label="Group name"><input autoFocus required maxLength={45} value={name} onChange={e => setName(e.target.value)} /></Field>
        <fieldset className="group-swatches"><legend>Group color</legend>{(Object.keys(tabColors) as TabColor[]).map(key =>
          <label key={key}><input type="radio" name="tab-color" value={key} checked={color === key} onChange={() => setColor(key)} />
            <i style={{background:tabColors[key]}}/>{key}</label>)}</fieldset>
      </div>
      <footer className="modal-footer">{current && <Button type="button" variant="ghost" onClick={onRemove}>Remove tab from group</Button>}
        <Button type="submit" variant="primary" disabled={!name.trim()}>Save group</Button></footer>
    </form>
  </Modal>;
}
