import { createHash, randomBytes } from "node:crypto";
export const stableId = (prefix: string, ...parts: string[]) => `${prefix}-${createHash("sha256").update(parts.join("\u0001")).digest("hex").slice(0, 12)}`;
export const randomId = (prefix: string) => `${prefix}-${randomBytes(6).toString("hex").toUpperCase()}`;
export const sha256 = (b: Buffer | Uint8Array) => createHash("sha256").update(b).digest("hex");
