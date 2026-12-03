"use client";
import { useEffect, useRef } from "react";

/** Keeps a scrolling box at its newest message when it opens or its conversation changes. */
export function ScrollEnd({ id, className, children }: { id: string; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollTo({ top: ref.current.scrollHeight }); }, [id]);
  return <div ref={ref} className={className}>{children}</div>;
}
