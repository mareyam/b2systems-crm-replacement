import "./globals.css";
import { Shell } from "@/components/shell";
import { backend } from "@/lib/server/env";
export const metadata = { title: "Underwriting · Bank Statement Analysis" };
export const dynamic = "force-dynamic";
export default function Layout({ children }: { children: React.ReactNode }) {
  const notice = backend() === "local" ? <div className="overall mid" style={{ marginTop: 14 }}>Local test mode: data is stored on this computer, not in Google Sheets or Drive.</div> : null;
  return <html lang="en"><body><Shell notice={notice}>{children}</Shell></body></html>;
}
