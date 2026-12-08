"use client";
export default function Failed({ error, reset }: { error: Error; reset: () => void }) {
  return <div role="alert" style={{ padding: 24 }}><h2>The spreadsheet could not be read</h2><p>Check that it is shared with the app&apos;s Google account, then try again.</p><p style={{ opacity: 0.6 }}>{error.message}</p><button type="button" onClick={reset}>Try again</button></div>;
}
