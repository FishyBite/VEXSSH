import { useEffect, useState } from "react";
import { request } from "./api";
import { message } from "./types";
import { ErrorBox, Modal } from "./ui";

export type ImageTarget = { side: "remote" | "local"; sessionId?: string; path: string; name: string };

export function FileImagePreview({ target, onClose }: { target: ImageTarget; onClose: () => void }) {
  const [source, setSource] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setSource("");
    setError("");
    const { side, sessionId, path } = target;
    void request<{mime: string; base64: string}>("file_preview_image", { side, sessionId, path })
      .then(result => {
        if (current) setSource(`data:${result.mime};base64,${result.base64}`);
      })
      .catch(reason => { if (current) setError(message(reason)); });
    return () => { current = false; };
  }, [target]);
  return <Modal open onOpenChange={open => { if (!open) onClose(); }} wide title="Image preview" description={target.path}>
    <div className="file-image-preview">
      {error ? <><ErrorBox error={error}/><p>{target.side === "remote" ? "Download the original to view it locally." : "Open the original in your image viewer."}</p></>
        : source ? <img src={source} alt={target.name} onError={() => setError("This file could not be decoded as an image.")}/>
          : <p role="status">Loading image…</p>}
    </div>
  </Modal>;
}
