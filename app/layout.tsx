import "./globals.css";
import { Nav } from "@/components/nav";
import { backend } from "@/lib/server/env";
export const metadata = { title: "Underwriting · Bank Statement Analysis" };
export const dynamic = "force-dynamic";
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><div className="shell"><Nav /><main className="main"><div className="max-w-6xl mx-auto px-6 pt-6 pb-16">{backend() === "local" && <div className="overall mid">Local test mode: data is stored on this computer, not in Google Sheets or Drive.</div>}{children}</div></main></div></body></html>;
}
