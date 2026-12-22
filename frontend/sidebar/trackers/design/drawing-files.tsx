"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Download, Upload, X } from "lucide-react";

type Revision = { id: string; name: string; revision: string; extension: string; size: number; uploadedAt: string };
type Drawing = { id: string; title: string };

export async function drawingFileApi<T>(projectId: string, drawingId: string, action = "", fileId = "", values?: object, signal?: AbortSignal): Promise<T> {
  const query = new URLSearchParams({ project: projectId, drawing: drawingId, action, file: fileId });
  const response = await fetch("/dash-api/drawing-files?" + query, {
    cache: "no-store", signal,
    ...(values ? { method: "POST", headers: { "Content-Type": "application/json", "X-Dash-Request": "1" }, body: JSON.stringify(values) } : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not access drawing files.");
  return data as T;
}

export default function DrawingFiles({ projectId, drawing, onClose }: { projectId: string; drawing: Drawing; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [files, setFiles] = useState<Revision[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [revision, setRevision] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const dialogElement = dialog.current;
    if (dialogElement && !dialogElement.open) dialogElement.showModal();
    drawingFileApi<{ files: Revision[] }>(projectId, drawing.id, "", "", undefined, controller.signal)
      .then(result => setFiles(result.files))
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [drawing.id, projectId]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !selectedFile) return;
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      let id = pending;
      if (!id) {
        const grant = await drawingFileApi<{ id: string; uploadUrl: string; contentType: string }>(projectId, drawing.id, "prepare", "", {
          name: selectedFile.name, revision, size: selectedFile.size,
        });
        const uploaded = await fetch(grant.uploadUrl, { method: "PUT", headers: { "Content-Type": grant.contentType }, body: selectedFile, credentials: "omit" });
        if (!uploaded.ok) throw new Error(`Storage upload failed (HTTP ${uploaded.status}).`);
        id = grant.id;
        setPending(id);
      }
      const result = await drawingFileApi<{ file: Revision }>(projectId, drawing.id, "finish", id, {});
      setFiles(current => [result.file, ...(current ?? []).filter(file => file.id !== result.file.id)]);
      setPending(null);
      setSelectedFile(null);
      setRevision("");
      form.reset();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function download(file: Revision) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await drawingFileApi<{ url: string }>(projectId, drawing.id, "download", file.id);
      const link = document.createElement("a");
      link.href = result.url;
      link.rel = "noreferrer";
      link.click();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not download the file.");
    } finally {
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="drawing-files-dialog" aria-label="Drawing revisions" onClose={onClose}
    onCancel={event => { if (busy) event.preventDefault(); }}>
    <header><div><h2>Drawing revisions</h2><p>{drawing.title}</p></div>
      <button type="button" className="btn" aria-label="Close drawing revisions" disabled={busy} onClick={() => dialog.current?.close()}><X size={17}/></button>
    </header>
    <form onSubmit={upload} className="drawing-files-upload">
      <label>Revision <input value={revision} onChange={event => setRevision(event.target.value)} required placeholder="R0" maxLength={30} disabled={busy || !!pending}/></label>
      <label>File · DWG, DXF, RVT or PDF · up to 50 MB
        <input type="file" accept=".dwg,.dxf,.rvt,.pdf" required disabled={busy || !!pending} onChange={event => setSelectedFile(event.target.files?.[0] ?? null)}/>
      </label>
      <button type="submit" className="btn primary" disabled={busy || !selectedFile}><Upload size={15}/>{busy ? "Working…" : pending ? "Retry saving revision" : "Upload revision"}</button>
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
    {files?.length ? <ul className="drawing-file-list">{files.map(file => <li key={file.id}>
      <div><strong>{file.revision} · {file.name}</strong><small>{new Date(file.uploadedAt).toLocaleString("en-IN", {timeZone:"Asia/Kolkata"})} · {Math.ceil(file.size / 1024).toLocaleString()} KB</small></div>
      <div className="drawing-file-actions">
        <button type="button" className="btn" disabled={busy} onClick={() => void download(file)}><Download size={14}/> Download original</button>
      </div>
    </li>)}</ul> : <p>{files ? "No uploaded revisions yet." : error ? "" : "Loading revisions…"}</p>}
  </dialog>;
}
