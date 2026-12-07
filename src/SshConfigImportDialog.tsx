import { useMemo, useState } from "react";
import { FileInput } from "lucide-react";
import { request } from "./api";
import { parseSshConfig, planImport, type ConfigSource } from "./sshConfigImport";
import { message, type Config } from "./types";
import { Button, ErrorBox, Modal } from "./ui";

export function SshConfigImport({ config, workspace, save, notify }: {
  config: Config; workspace: string; save: (c: Config) => Promise<void>; notify: (s: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  const [source, setSource] = useState<ConfigSource | null>(null);
  const [parsed, setParsed] = useState<ReturnType<typeof parseSshConfig>>({ entries: [], warnings: [] });
  const [selected, setSelected] = useState(new Set<string>());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const all = useMemo(() => new Set(parsed.entries.map(entry => entry.name)), [parsed]);
  const preview = useMemo(() => planImport(parsed.entries, all, config.hosts, workspace, source?.user ?? ""),
    [parsed, all, config.hosts, workspace, source]);
  const plan = useMemo(() => selected.size === all.size ? preview :
    planImport(parsed.entries, selected, config.hosts, workspace, source?.user ?? ""),
    [parsed, selected, all, preview, config.hosts, workspace, source]);
  const choose = async (browse: boolean) => {
    setBusy(true); setError("");
    try {
      const file = await request<ConfigSource | null>("ssh_config_preview", { browse });
      if (!file) return;
      const next = parseSshConfig(file);
      const all = new Set(next.entries.map(e => e.name));
      const { results } = planImport(next.entries, all, config.hosts, workspace, file.user);
      setParsed(next); setSelected(new Set([...all].filter(name => results.get(name) === "Ready")));
      setSource({ ...file, text: "" });
    } catch (e) {
      setSource(null); setParsed({ entries: [], warnings: [] }); setSelected(new Set());
      setError(message(e));
    }
    finally { setBusy(false); }
  };
  const begin = () => {
    setSource(null); setParsed({entries: [], warnings: []}); setSelected(new Set()); setVisible(true); void choose(false);
  };
  const finish = async () => {
    setBusy(true); setError("");
    try {
      await save({ ...config, hosts: [...config.hosts, ...plan.additions] });
      notify(`Imported ${plan.additions.length} SSH profile(s)`); setVisible(false);
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  };
  return <>
    <Button onClick={begin}><FileInput size={16}/>Import SSH config</Button>
    <Modal open={visible} title="Import SSH config" wide description="Select hosts to add to this workspace. Required jump hosts are included."
      onOpenChange={open => { if (!busy) setVisible(open); }}>
      <div className="modal-body ssh-config-import">
        <div className="toolbar"><Button disabled={busy} onClick={() => void choose(true)}>Choose config file…</Button>
          <span className="import-source" title={source?.path}>{source?.path ?? "~/.ssh/config"}</span></div>
        <ErrorBox error={error}/>
        {parsed.warnings.map(warning => <p key={warning}>{warning}</p>)}
        {source && parsed.entries.length === 0 && <p>No explicit Host entries found.</p>}
        {parsed.entries.map(entry => {
          const status = plan.results.get(entry.name) ?? preview.results.get(entry.name);
          return <label key={entry.name} className="import-host-row">
            <input type="checkbox" checked={selected.has(entry.name)} disabled={busy || (status !== "Ready" && !selected.has(entry.name))}
              onChange={e => { const next = new Set(selected); if (e.target.checked) next.add(entry.name); else next.delete(entry.name); setSelected(next); }}/>
            <span><strong>{entry.name}</strong> <code>{entry.username}@{entry.hostname}:{entry.port}</code>
              {entry.identityFile && <small>Identity file · {entry.identityFile}</small>}
              {entry.proxyJump && <small>Via {entry.proxyJump}</small>}
              {status !== "Ready" && <small>{status}</small>}</span>
          </label>;
        })}
        {plan.additions.length > 0 && <p>{plan.additions.length} new profile(s) · {plan.additions.map(h => h.name).join(", ")}</p>}
      </div>
      <footer className="modal-footer"><Button disabled={busy} onClick={() => setVisible(false)}>Cancel</Button>
        <Button variant="primary" busy={busy} disabled={!plan.additions.length} onClick={() => void finish()}>Import selected</Button></footer>
    </Modal>
  </>;
}
