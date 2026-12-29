import "./globals.css";
import Link from "next/link";
import SW from "./components/sw";
export const metadata = { title: "Elsewhere AI", description: "Job discovery and application agent", manifest: "/manifest.webmanifest" };
export const viewport = { themeColor: "#1f5f4a" };
export default function Root({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body>
    <nav aria-label="Main"><b>Elsewhere AI</b>
      {[["/","Overview"],["/jobs","Match Feed"],["/jobs?all=1","All scanned jobs"],["/companies","Company Explorer"],["/applications","Application Tracker"],["/profile","CV & Profile"],["/assistant","Assistant"],["/insights","Insights"],["/costs","Costs"]].map(([h,l])=><Link key={h} href={h}>{l}</Link>)}
    </nav><main>{children}</main><SW /></body></html>);
}
