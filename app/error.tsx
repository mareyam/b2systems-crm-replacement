"use client";
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <div className="panel"><h3>Could not load this page</h3><p className="err">{process.env.NODE_ENV === "development" ? error.message : "Check the Google configuration in Settings, then retry."}</p><button className="btn" onClick={reset}>Retry</button> <a className="link ml-3" href="/settings">Open Settings</a></div>;
}
