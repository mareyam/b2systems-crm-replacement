"use client";
import { useRef, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * A filter form that updates the page as you change it: dropdowns and dates at once, typing after a short pause.
 * `keep` holds values that stay in the address (for example the open tab). A button with data-reset clears every field.
 */
export function LiveForm({ keep = {}, className, children }: { keep?: Record<string, string>; className?: string; children: ReactNode }) {
  const router = useRouter(), path = usePathname(), timer = useRef<ReturnType<typeof setTimeout> | null>(null), form = useRef<HTMLFormElement>(null);
  const go = (clear = false) => {
    const p = new URLSearchParams(Object.entries(keep).filter(([, v]) => v));
    if (!clear && form.current) for (const [k, v] of new FormData(form.current)) if (typeof v === "string" && v.trim()) p.set(k, v.trim());
    router.replace(`${path}${p.size ? `?${p}` : ""}`, { scroll: false });
  };
  return <form ref={form} className={className} onSubmit={(e) => { e.preventDefault(); go(); }}
    onChange={(e) => { const t = e.target as HTMLElement; if (timer.current) clearTimeout(timer.current); if (t instanceof HTMLInputElement && !["date", "checkbox"].includes(t.type)) timer.current = setTimeout(go, 450); else go(); }}
    onClick={(e) => { if ((e.target as HTMLElement).closest("[data-reset]")) { form.current?.querySelectorAll("input:not([type=hidden]),select").forEach((el) => { (el as HTMLInputElement).value = ""; }); go(true); } }}>{children}</form>;
}
