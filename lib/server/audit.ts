import type { Repository } from "@/lib/google-sheets/repository";
import { randomId } from "@/lib/ids";
export interface AuditEntry { entity_type: string; entity_id: string; action: string; old_value?: string; new_value?: string }
export const audit = (r: Repository, actor: string, entries: AuditEntry[]) =>
  r.create("Audit_Log", entries.map((e) => ({ audit_id: randomId("AUD"), ...e, old_value: e.old_value ?? "", new_value: e.new_value ?? "", actor, timestamp: new Date().toISOString() })));
