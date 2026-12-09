import { useEffect, useState } from "react";
import { Eye, X } from "lucide-react";
import { request } from "./api";
import { formatBytes, message, type FileEntry } from "./types";
import { IconButton, ErrorBox } from "./ui";

type State = { image?: string; text?: string; error?: string; truncated?: boolean };
export function AdjacentFilePreview({entry, sessionId, close}: {entry?: FileEntry; sessionId?: string; close: () => void}) {
  const [result,setResult] = useState<State>();
  const {name, path, size, modified, isDir, isSymlink} = entry || {};
  useEffect(() => {
    setResult(undefined);
    if (!path || isDir || isSymlink || (size ?? 0) > 4 * 1024 * 1024) return;
    let current = true;
    const timer = window.setTimeout(async () => {
      try {
        const payload = {path, sessionId, side: sessionId ? "remote" : "local"};
        if (/\.(?:png|jpe?g|gif|webp|svg)$/i.test(name || "")) {
          const data = await request<{mime: string; base64: string}>("file_preview_image", payload);
          if (current) setResult({image: `data:${data.mime};base64,${data.base64}`});
        } else {
          const data = await request<{content: string}>("file_read", payload);
          if (current) setResult({text: data.content.slice(0,32768), truncated:data.content.length > 32768});
        }
      } catch(error) { if(current) setResult({error: message(error)}); }
    }, 180);
    return () => { current = false; window.clearTimeout(timer); };
  }, [path, name, size, modified, sessionId, isDir, isSymlink]);
  return <aside className="file-adjacent-preview" aria-label="File preview">
    <header><Eye size={15}/><strong>Preview</strong><IconButton label="Close file preview" onClick={close}><X size={15}/></IconButton></header>
    {!entry || isDir || isSymlink ? <p>Select one regular file to preview.</p> : <>
      <p><strong>{name}</strong><small>{formatBytes(size || 0)}</small></p>
      {(size ?? 0) > 4 * 1024 * 1024 ? <p>Preview supports files up to 4 MiB.</p>
        : !result ? <p role="status">Loading preview…</p> : result.error ? <ErrorBox error={result.error}/>
        : result.image ? <img src={result.image} alt={name} onError={()=>setResult({error:"Unable to decode this image."})}/>
        : <><pre tabIndex={0}>{result.text || "(empty file)"}</pre>{result.truncated && <small>Showing the first 32,768 characters.</small>}</>}
    </>}
  </aside>;
}
