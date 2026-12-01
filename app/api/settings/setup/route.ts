import { handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { audit } from "@/lib/server/audit";
export const POST = handle(async (req) => {
  const changes = await repo().setupSchema();
  if (changes.length) await audit(repo(), actorOf(req), [{ entity_type: "spreadsheet", entity_id: "schema", action: "setup", new_value: changes.join("; ") }]);
  return { changes };
});
