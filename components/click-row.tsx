"use client";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/** A table row that opens its page when clicked anywhere. Buttons and links inside it still do their own thing. */
export function ClickRow({ href, children }: { href: string; children: ReactNode }) {
  const router = useRouter();
  return <tr className="click-row" tabIndex={0} onClick={(e) => { if (!(e.target as HTMLElement).closest("a,button,input,select")) router.push(href); }} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) router.push(href); }}>{children}</tr>;
}
