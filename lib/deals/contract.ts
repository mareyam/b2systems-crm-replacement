/** Contract tracking: the funder sends the contract to the merchant (CC us), the merchant signs, the funder signs. */
export const CONTRACT_EVENTS = ["sent", "merchant_signed", "funder_signed", "funded"] as const;
export type ContractEvent = (typeof CONTRACT_EVENTS)[number];
export type ContractState = Partial<Record<ContractEvent, string>>;

/** Deal status each event moves the deal to, so the board follows. */
export const STATUS_AFTER: Record<ContractEvent, string> = { sent: "request contract", merchant_signed: "contract", funder_signed: "final & stips", funded: "deal won" };

/** Events come from the history log (marked by a person) and from contracts sent by the app through GoHighLevel. */
export function contractState(log: { action: string; timestamp: string }[], subs: Record<string, string>[] = []): ContractState {
  const state: ContractState = {};
  for (const s of subs) {
    if (s.contract_sent_at || s.merchant_contract_sent_at) state.sent ??= s.contract_sent_at || s.merchant_contract_sent_at;
    if (s.merchant_contract_status === "Signed") state.merchant_signed ??= s.merchant_contract_signed_at ?? "";
    if (s.contract_status === "Signed") state.funder_signed ??= s.contract_signed_at ?? "";
  }
  for (const e of [...log].sort((a, b) => a.timestamp.localeCompare(b.timestamp))) {
    const [name, undo] = e.action.split(":") as [ContractEvent, string?];
    if (undo) delete state[name]; else if (CONTRACT_EVENTS.includes(name)) state[name] = e.timestamp;
  }
  return state;
}

/** The next event a person can record, or null when the deal is funded. */
export const nextEvent = (s: ContractState): ContractEvent | null => CONTRACT_EVENTS.find((e) => s[e] === undefined) ?? null;

/** Which of the eight steps is current once contract events exist (0-based), or null to keep the deal's own stage. */
export function contractStep(s: ContractState): number | null {
  if (s.funded !== undefined) return 7;
  if (s.merchant_signed !== undefined && s.funder_signed !== undefined) return 6;
  if (s.merchant_signed !== undefined) return 5;
  if (s.sent !== undefined || s.funder_signed !== undefined) return 4;
  return null;
}
