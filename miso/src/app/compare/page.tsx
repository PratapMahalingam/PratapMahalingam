"use client";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { Empty, PageTitle } from "@/components/ui";
import { placeText, salaryText } from "@/lib/format";
import { formatDeadline } from "@/lib/geo";

export default function ComparePage() {
  const s = useStore(); const list = s.opps.filter((o) => o.compare);
  if (!s.ready) return null;
  const rows: [string, (i: number) => string][] = list.length ? [
    ["Company", (i) => list[i].company], ["Location", (i) => placeText(list[i])], ["Fit score", (i) => `${s.matches.get(list[i].id)?.score ?? "—"} (not a hiring probability)`],
    ["Eligibility", (i) => s.matches.get(list[i].id)?.eligibility ?? "—"], ["Classification", (i) => s.matches.get(list[i].id)?.classification ?? "—"],
    ["Salary", (i) => salaryText(list[i].salary)], ["Sponsorship", (i) => list[i].sponsorship.status], ["Relocation", (i) => list[i].relocation.status], ["Accommodation", (i) => list[i].accommodation.status], ["Flights", (i) => list[i].flights.status],
    ["Deadline", (i) => (list[i].deadline ? formatDeadline(list[i].deadline!) : "Not stated")], ["Missing skills", (i) => s.matches.get(list[i].id)?.missing.join(", ") || "None detected"],
  ] : [];
  return (
    <div className="grid gap-5">
      <PageTitle eyebrow="Compare" title="Side by side" sub="Add roles with the Compare button on any role." />
      {list.length === 0 ? <Empty icon="Scale" title="Nothing to compare" action={<Link className="btn btn-primary" href="/discover">Browse roles</Link>} /> : (
        <div className="glass p-3 overflow-x-auto"><table className="w-full text-[13.5px] min-w-[520px]"><thead><tr><th className="text-left p-2 muted font-semibold">&nbsp;</th>{list.map((o) => <th key={o.id} className="text-left p-2 align-top"><Link className="underline" href={`/job?id=${encodeURIComponent(o.id)}`}>{o.title}</Link><button className="btn btn-sm block mt-1" onClick={() => void s.toggleCompare(o.id)}>Remove</button></th>)}</tr></thead>
          <tbody>{rows.map(([k, f]) => <tr key={k} className="border-t" style={{ borderColor: "var(--glass-line)" }}><th scope="row" className="text-left p-2 muted font-semibold align-top">{k}</th>{list.map((_, i) => <td key={i} className="p-2 align-top">{f(i)}</td>)}</tr>)}</tbody></table></div>)}
    </div>
  );
}
