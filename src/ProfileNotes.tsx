import { useState } from "react";
import { Button, ErrorBox, Field, Modal } from "./ui";
import { editLibrary, useLibraryList } from "./configLibraries";
import { message } from "./types";

export type ProfileDetails = {id:string; favorite:boolean; notes:string};
const key = (workspace:string) => "hosts.details.v1." + workspace;
export const useProfileDetails = (workspace:string) => useLibraryList<ProfileDetails>(key(workspace));

// Keep SSH's original notes/favorite fields. Other protocols use one shared
// local settings library and never add annotations to network requests.
export function editProfileDetails(workspace:string, id:string, patch:Partial<Omit<ProfileDetails,"id">>) {
  return editLibrary<ProfileDetails[]>(key(workspace), previous => {
    const entries = previous || [];
    const next = {id, notes:"", favorite:false, ...entries.find(entry => entry.id === id), ...patch};
    const rest = entries.filter(entry => entry.id !== id);
    return next.notes || next.favorite ? [...rest, next] : rest;
  });
}

export type NoteEditor = {
  name:string;
  address:string;
  notes:string;
  save:(value:string) => Promise<void>;
};

export function ProfileNotes({editor, close}:{editor:NoteEditor; close:()=>void}) {
  const [draft,setDraft] = useState(editor.notes);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [discard,setDiscard] = useState(false);
  const changed = editor.notes !== draft;
  const cancel = () => {
    if (busy) return;
    if (!changed) close();
    else setDiscard(true);
  };
  return <Modal open wide title={"Server notes · " + editor.name} description={editor.address} onOpenChange={open => { if (!open) cancel(); }}>
    <form className="profile-notes" onSubmit={async event => {
      event.preventDefault();
      if (!changed || busy) return;
      setBusy(true); setError("");
      try { await editor.save(draft); close(); }
      catch (cause) { setError(message(cause)); setBusy(false); }
    }}>
      <div className="modal-body">
        <Field label="Notes" hint="Saved with the local configuration. Keep passwords, tokens and private keys out of notes.">
          <textarea autoFocus value={draft} readOnly={busy} rows={10} maxLength={Math.max(16384,editor.notes.length)}
            placeholder="Maintenance instructions, runbook links or troubleshooting steps…"
            onChange={event => {setDraft(event.target.value); setDiscard(false);}}/>
        </Field>
        <ErrorBox error={error}/>
      </div>
      <footer className="modal-footer">
        {discard ? <><Button variant="danger" onClick={close}>Discard changes</Button>
          <Button onClick={() => setDiscard(false)}>Keep editing</Button></> :
          <Button disabled={busy} onClick={cancel}>Cancel</Button>}
        <Button type="submit" variant="primary" busy={busy} disabled={!changed}>Save notes</Button>
      </footer>
    </form>
  </Modal>;
}
