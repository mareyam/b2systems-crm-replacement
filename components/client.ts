"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export async function api<T = Record<string, unknown>>(url: string, method: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const res = await fetch(url, { method, headers: body && !form ? { "content-type": "application/json" } : undefined, body: form ? body : body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}
/** Runs a write, then re-reads server data so the screen always shows what was persisted. */
export function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [pending, start] = useTransition();
  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await fn(); return true; }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); return false; }
    finally { setBusy(false); start(() => router.refresh()); }
  }
  return { run, busy: busy || pending, error };
}
