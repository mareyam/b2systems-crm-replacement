import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { googleFetch } from "@/lib/server/google-auth";
import { AppError } from "@/lib/server/errors";

export interface StoredFile { id: string; link: string }
export interface FileStore { put(name: string, sha: string, data: Buffer): Promise<StoredFile>; get(id: string): Promise<Buffer> }

/** Idempotent on content hash: re-uploading the same PDF returns the existing file. */
export function driveStore(folderId: string): FileStore {
  return {
    async put(name, sha, data) {
      const q = `'${folderId.replace(/'/g, "\\'")}' in parents and trashed=false and appProperties has { key='sha256' and value='${sha}' }`;
      const found = await (await googleFetch(`https://www.googleapis.com/drive/v3/files?${new URLSearchParams({ q, fields: "files(id,webViewLink)", supportsAllDrives: "true", includeItemsFromAllDrives: "true" })}`)).json();
      if (found.files?.[0]) return { id: found.files[0].id, link: found.files[0].webViewLink };
      const boundary = "b" + sha.slice(0, 32);
      const meta = { name, parents: [folderId], appProperties: { sha256: sha } };
      const body = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`), data, Buffer.from(`\r\n--${boundary}--`)]);
      const r = await (await googleFetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,webViewLink", { method: "POST", headers: { "content-type": `multipart/related; boundary=${boundary}` }, body: new Uint8Array(body) }, false)).json();
      return { id: r.id, link: r.webViewLink };
    },
    async get(id) { return Buffer.from(await (await googleFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`)).arrayBuffer()); },
  };
}
export function localStore(dir: string): FileStore {
  const file = (id: string) => { if (!/^local-[a-f0-9]{64}$/.test(id)) throw new AppError("Unknown file", 404); return path.join(dir, id + ".pdf"); };
  return {
    async put(_n, sha, data) { const id = `local-${sha}`; await mkdir(dir, { recursive: true }); await writeFile(file(id), data); return { id, link: "" }; },
    get: (id) => readFile(file(id)),
  };
}
