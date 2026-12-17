"use client";
import { useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { Confirm, Empty, PageTitle, Sheet } from "@/components/ui";
import { Icon } from "@/components/icons";
import { fileToDoc, MAX_UPLOAD } from "@/lib/cv";
import { PROFILE } from "@/lib/profile";
import type { CvKind, VaultDoc } from "@/lib/types";

const KINDS: CvKind[] = ["Europass CV", "Green CV", "UAE Master CV", "Role-specific CV", "Cover letter", "Certificate", "Academic transcript", "Portfolio link", "Other"];
const clip = (t: string, n = 140) => (t.length > n ? t.slice(0, n) + "…" : t);

export default function VaultPage() {
  const s = useStore(); const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false); const [errs, setErrs] = useState<string[]>([]);
  const [del, setDel] = useState<VaultDoc | null>(null); const [view, setView] = useState<VaultDoc | null>(null);
  const [link, setLink] = useState({ name: "", url: "" });
  const upload = async (files: FileList | null) => {
    if (!files?.length) return; setBusy(true); setErrs([]); const ok: VaultDoc[] = []; const bad: string[] = [];
    for (const f of Array.from(files)) { try { ok.push(await fileToDoc(f)); } catch (e) { bad.push(`${f.name}: ${e instanceof Error ? e.message : "could not be read"}`); } }
    if (ok.length) await s.addDocs(ok); setErrs(bad); setBusy(false);
    if (ok.length) s.toast(`Added ${ok.length} file${ok.length > 1 ? "s" : ""}. Text was read on this device.`);
  };
  const download = (d: VaultDoc) => { if (!d.blob) return; const u = URL.createObjectURL(d.blob); const a = document.createElement("a"); a.href = u; a.download = d.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); };
  const evidence = new Map<string, { doc: string; snippet: string }[]>();
  for (const d of s.docs) for (const k of d.skills) evidence.set(k.skill, [...(evidence.get(k.skill) ?? []), { doc: d.name, snippet: k.snippet }]);
  const gaps = PROFILE.skills.filter((k) => !evidence.has(k.toLowerCase()) && ![...evidence.keys()].some((e) => e.toLowerCase() === k.toLowerCase()));
  return (
    <div className="grid gap-5">
      <PageTitle eyebrow="Section 23" title="CV vault" sub="Files stay in this browser. They're read as untrusted text and never sent anywhere by MISO." right={<button className="btn btn-primary" onClick={() => input.current?.click()} disabled={busy}><Icon name="Upload" size={16} />{busy ? "Reading…" : "Upload"}</button>} />
      <input ref={input} type="file" hidden multiple accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
      <p className="muted text-[12.5px]">PDF and DOCX up to {MAX_UPLOAD / 1048576} MB. Scanned PDFs without a text layer can't be read.</p>
      {errs.length > 0 && <div role="alert" className="glass p-4 text-[13.5px]" style={{ color: "var(--warn)" }}>{errs.map((e) => <div key={e}>{e}</div>)}</div>}
      {s.docs.length === 0 ? <Empty icon="FolderLock" title="No documents yet" body="Upload your CVs so MISO can attach quoted evidence to each skill and recommend the right CV per role. Until then, skills shown elsewhere are marked “from brief”." action={<button className="btn btn-primary" onClick={() => input.current?.click()}>Upload a CV</button>} /> : (
        <ul className="grid gap-3">{s.docs.map((d) => (
          <li key={d.id} className="glass p-4 grid gap-2">
            <div className="flex items-start gap-3"><Icon name="FileText" /><div className="min-w-0 flex-1"><div className="font-semibold break-words">{d.name}</div><div className="muted text-[12.5px]">{d.kind} · {(d.size / 1024).toFixed(0)} KB · {d.skills.length} skills with evidence · added {new Date(d.addedAt).toLocaleDateString("en-GB")}</div></div></div>
            <div className="flex flex-wrap gap-2">
              <select className="field !w-auto !min-h-9 !py-0 !text-[13px]" aria-label={`Kind of ${d.name}`} value={d.kind} onChange={(e) => void s.patchDoc(d.id, { kind: e.target.value as CvKind })}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select>
              <button className="btn btn-sm" onClick={() => setView(d)}><Icon name="Eye" size={14} />Evidence</button>
              {d.blob && <button className="btn btn-sm" onClick={() => download(d)}><Icon name="Download" size={14} />Download</button>}
              <button className="btn btn-sm" style={{ color: "var(--danger)" }} onClick={() => setDel(d)}><Icon name="Trash2" size={14} />Delete</button>
            </div>
          </li>))}</ul>)}
      {s.docs.length > 0 && <section className="glass p-5"><h2 className="text-[18px] font-bold mb-2">Skill evidence</h2>
        <ul className="grid gap-2">{[...evidence.entries()].sort().map(([k, v]) => <li key={k} className="text-[14px]"><b>{k}</b><span className="muted text-[12.5px] block">“{clip(v[0].snippet)}” — {v[0].doc}{v.length > 1 ? ` (+${v.length - 1} more)` : ""}</span></li>)}</ul>
        {gaps.length > 0 && <p className="muted text-[13px] mt-3"><b>Listed in your brief but not found in any uploaded file:</b> {gaps.join(", ")}. Don't claim these on a CV unless you can evidence them.</p>}
      </section>}
      <section className="glass p-5 grid gap-3"><h2 className="text-[18px] font-bold">Link a portfolio or document</h2>
        <form className="grid sm:grid-cols-[1fr_2fr_auto] gap-2" onSubmit={(e) => { e.preventDefault(); let u: URL; try { u = new URL(link.url); } catch { s.toast("That isn't a valid URL", { tone: "warn" }); return; } if (u.protocol !== "https:") { s.toast("Only https links are accepted", { tone: "warn" }); return; } void s.addDocs([{ id: `link_${Date.now().toString(36)}`, name: link.name.trim() || u.hostname, kind: "Portfolio link", mime: "text/uri-list", size: 0, addedAt: new Date().toISOString(), text: "", skills: [], qualifications: [], link: u.href, tags: [] }]); setLink({ name: "", url: "" }); }}>
          <input className="field" aria-label="Link name" placeholder="Name" value={link.name} onChange={(e) => setLink({ ...link, name: e.target.value })} />
          <input className="field" aria-label="Link URL" placeholder="https://…" value={link.url} onChange={(e) => setLink({ ...link, url: e.target.value })} required />
          <button className="btn">Add link</button></form>
      </section>
      <Sheet open={!!view} onClose={() => setView(null)} title={view?.name ?? ""} wide>{view && <div className="grid gap-3"><h3 className="font-bold">Qualifications found</h3>{view.qualifications.length ? <ul className="grid gap-1.5 text-[14px]">{view.qualifications.map((q, i) => <li key={i}><b>{q.label}</b><span className="muted block text-[12.5px]">“{clip(q.snippet, 200)}”</span></li>)}</ul> : <p className="muted text-sm">None recognised.</p>}<h3 className="font-bold mt-2">Skills found</h3>{view.skills.length ? <ul className="grid gap-1.5 text-[14px]">{view.skills.map((k) => <li key={k.skill}><b>{k.skill}</b><span className="muted block text-[12.5px]">“{clip(k.snippet, 200)}”</span></li>)}</ul> : <p className="muted text-sm">None recognised.</p>}</div>}</Sheet>
      <Confirm open={!!del} onClose={() => setDel(null)} title="Delete this document?" body={<>“{del?.name}” will be removed from this device.</>} onConfirm={() => { if (del) void s.removeDoc(del.id); }} />
    </div>
  );
}
