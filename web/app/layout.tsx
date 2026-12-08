import "./globals.css";
import Link from "next/link";
export const metadata = { title: "Elsewhere AI", description: "Job discovery and application agent" };
export default function Root({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body>
    <nav aria-label="Main"><b>Elsewhere AI</b>
      {[["/","Overview"],["/jobs","Match Feed"],["/jobs?all=1","All scanned jobs"],["/companies","Company Explorer"],["/applications","Application Tracker"]].map(([h,l])=><Link key={h} href={h}>{l}</Link>)}
    </nav><main>{children}</main></body></html>);
}
