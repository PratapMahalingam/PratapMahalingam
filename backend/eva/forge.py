"""EVA Forge: tailored CV / cover letter / academic CV / statement-of-purpose draft, rendered to ATS-safe PDF and DOCX,
then verified (fabrication guard, PDF text extraction, layout limits). Facts come only from the confirmed profile."""
from __future__ import annotations
import hashlib, io, re, pathlib
from elsewhere import tailor as T, profile as PR, documents as D, models as M
from elsewhere.claims import unsupported_claims
from . import config as C

def _slug(x: str) -> str: return re.sub(r"[^A-Za-z0-9]+", "_", x).strip("_")[:60]

def render_pdf(markdown: str, author: str = "") -> bytes:
    """Single-column, standard fonts, real text (no images/tables): parses cleanly in ATS systems."""
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, ListFlowable, ListItem
    from xml.sax.saxutils import escape
    st = {"h0": ParagraphStyle("h0", fontName="Helvetica-Bold", fontSize=17, leading=21, spaceAfter=3),
          "h1": ParagraphStyle("h1", fontName="Helvetica-Bold", fontSize=11.5, leading=14, spaceBefore=8, spaceAfter=3, textColor="#1a3a5c", keepWithNext=1),
          "h2": ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=10, leading=13, spaceBefore=4, keepWithNext=1),
          "p": ParagraphStyle("p", fontName="Helvetica", fontSize=9.6, leading=12.6), "li": ParagraphStyle("li", fontName="Helvetica", fontSize=9.6, leading=12.4)}
    buf = io.BytesIO(); doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=17 * mm, rightMargin=17 * mm, topMargin=14 * mm, bottomMargin=14 * mm,
                                                title="Curriculum Vitae", author=author)
    flow, bullets = [], []
    def flush():
        if bullets: flow.append(ListFlowable([ListItem(Paragraph(escape(b), st["li"]), leftIndent=10) for b in bullets], bulletType="bullet", start="•", leftIndent=10)); bullets.clear()
    for ln in markdown.splitlines():
        s = ln.strip()
        if s.startswith("- "): bullets.append(s[2:]); continue
        flush()
        if not s: flow.append(Spacer(1, 3))
        elif ln.startswith("# "): flow.append(Paragraph(escape(ln[2:]), st["h0"]))
        elif ln.startswith("## "): flow.append(Paragraph(escape(ln[3:]), st["h1"]))
        elif ln.startswith("### "): flow.append(Paragraph(escape(ln[4:]), st["h2"]))
        else: flow.append(Paragraph(escape(s), st["p"]))
    flush(); doc.build(flow); return buf.getvalue()

def pdf_text(data: bytes) -> str:
    from pypdf import PdfReader
    return "\n".join(p.extract_text() or "" for p in PdfReader(io.BytesIO(data)).pages)

def pages(data: bytes) -> int:
    from pypdf import PdfReader
    return len(PdfReader(io.BytesIO(data)).pages)

def verify(markdown: str, pdf: bytes, corpus: str, allow: tuple[str, ...], max_pages: int) -> dict:
    """QA gate: every check must pass or the document is not usable."""
    txt = re.sub(r"\s+", " ", pdf_text(pdf)).lower()
    lines = [re.sub(r"^[#\-\s]+", "", l).strip() for l in markdown.splitlines() if len(l.strip()) > 25]
    missing = [l[:60] for l in lines if re.sub(r"\s+", " ", l.lower())[:40] not in txt]
    bad = unsupported_claims(markdown, corpus, allow=allow)
    n = pages(pdf)
    checks = {"pdf_text_extractable": len(txt) > 200, "all_lines_extracted": not missing, "no_unsupported_claims": not bad, "page_limit": n <= max_pages,
              "no_ai_cliches": not re.search(r"\b(?:passionate|synergy|dynamic self-starter|results-driven|go-getter|leverage my|thrilled)\b", markdown, re.I)}
    return {"ok": all(checks.values()), "checks": checks, "pages": n, "unextracted": missing[:5], "unsupported": bad}

def write(kind: str, name: str, markdown: str, pdf: bytes) -> dict:
    d = C.outdir("documents") / name; d.mkdir(parents=True, exist_ok=True)
    md_p, pdf_p, docx_p = d / f"{kind}.md", d / f"{kind}.pdf", d / f"{kind}.docx"
    md_p.write_text(markdown); pdf_p.write_bytes(pdf); docx_p.write_bytes(T.render_docx(markdown))
    return {"markdown": str(md_p), "pdf": str(pdf_p), "docx": str(docx_p), "pdf_sha256": hashlib.sha256(pdf).hexdigest()}

def job_package(s, cand: M.Candidate, job: M.Job) -> dict:
    """Tailored CV + cover letter for one vacancy, both verified. Raises if any QA check fails (never ships a bad document)."""
    out = D.tailor_for_job(s, cand, job, mode="conservative", with_cover_letter=True)
    prof = PR.require_confirmed(s, cand); corpus = T.profile_corpus(prof)
    name = f"{job.id}_{_slug(job.company.name)}_{_slug(job.title)}"; res = {"job_id": job.id, "dir": name, "documents": {}}
    for kind, md, allow, maxp in (("cv", out["resume"]["markdown"], T.HEADINGS, 2), ("cover_letter", out["cover_letter"]["markdown"], (job.title, job.company.name), 1)):
        pdf = render_pdf(md, prof["personal"].get("name", "")); qa = verify(md, pdf, corpus, allow, maxp)
        if not qa["ok"]: raise AssertionError(f"{kind} failed QA: {qa}")
        res["documents"][kind] = {**write(kind, name, md, pdf), "qa": qa}
    res["changes"] = out["resume"]["changes"]; res["document_ids"] = out["document_ids"]; return res

def academic_cv(prof: dict) -> str:
    """Research-first academic CV: education and research before training; metrics only as stated in the CV."""
    per = prof["personal"]; L = [f"# {per['name']}", " | ".join(x for x in [per.get("email"), per.get("phone")] if x), " | ".join(per["links"].values()), "", "## Education"]
    for e in prof["education"]:
        L.append(f"- {e['degree_line']}"); L += [f"  - {d}" for d in e["details"]]
    L += ["", "## Research and Projects"]
    for p in prof["projects"]:
        L.append(f"### {p['title']}"); L += [f"- {b}" for b in p["bullets"]]
    L += ["", "## Research and Professional Experience"]
    for x in prof["experience"]:
        L.append(f"### {x['title']}"); L += [f"- {b}" for b in x["bullets"]]
    if prof["skills"]: L += ["", "## Methods and Tools", ", ".join(prof["skills"])]
    if prof["certifications"]: L += ["", "## Certifications"] + [f"- {c}" for c in prof["certifications"]]
    if prof["languages"]: L += ["", "## Languages"] + [f"- {c}" for c in prof["languages"]]
    return "\n".join(L).replace("\n  - ", "\n- ") + "\n"

def sop_draft(prof: dict, programme: str, organisation: str, focus: str) -> str:
    """Statement-of-purpose SCAFFOLD built only from verified facts. Motivation, goals and research questions are left as
    clearly marked prompts for the owner: EVA never writes personal motivations or research commitments on his behalf."""
    degs = [e["degree_line"] for e in prof["education"] if e["has_degree_keyword"]][:2]
    proj = [p for p in prof["projects"] if re.search(r"fraud|graph|gnn|rag|breach|cyber|flight", p["title"], re.I)][:3]
    L = [f"# Statement of purpose: {programme}", f"{organisation}. Focus area: {focus}", "",
         "## Academic preparation", "My academic background: " + "; ".join(degs) + ".", "",
         "## Research evidence", "Projects in which I set up fair comparisons and reported results whichever way they came out:"]
    for p in proj: L.append(f"- {p['title']}: {p['bullets'][0] if p['bullets'] else ''}")
    L += ["", "## Fit with the focus area", "[YOUR WORDS] Why this focus area, which question you want to study, and how your dissertation and projects lead to it.", "",
          "## Goals", "[YOUR WORDS] What you want to do after the PhD.", "",
          "Status: DRAFT scaffold. Sections marked [YOUR WORDS] must be written by you; EVA does not invent motivations or research commitments."]
    return "\n".join(L) + "\n"

def academic_package(s, cand: M.Candidate, opp, focus: str = "") -> dict:
    prof = PR.require_confirmed(s, cand); corpus = T.profile_corpus(prof)
    name = f"academic_{opp.id}_{_slug(opp.organisation or '')}"; res = {"opportunity_id": opp.id, "dir": name, "documents": {}}
    cv = academic_cv(prof); pdf = render_pdf(cv, prof["personal"].get("name", ""))
    qa = verify(cv, pdf, corpus, T.HEADINGS + ("Research and Projects", "Research and Professional Experience", "Methods and Tools"), 3)
    if not qa["ok"]: raise AssertionError(f"academic CV failed QA: {qa}")
    res["documents"]["academic_cv"] = {**write("academic_cv", name, cv, pdf), "qa": qa}
    sop = sop_draft(prof, opp.title, opp.organisation or "", focus or ", ".join(opp.industries[:2]))
    allow = (opp.title, opp.organisation or "", focus, "Statement", "Fit", "Goals", "Academic", "Research", "Projects", "DRAFT", "YOUR WORDS", "EVA", "PhD", "Status", "Sections", "My", "Why")
    spdf = render_pdf(sop, prof["personal"].get("name", "")); sqa = verify(sop, spdf, corpus + " " + " ".join(opp.industries), allow, 2)
    res["documents"]["sop_draft"] = {**write("sop_draft", name, sop, spdf), "qa": sqa}
    res["checklist"] = checklist(opp)
    return res

def checklist(opp) -> list[dict]:
    t = (opp.description or "").lower()
    items = [("Academic CV", True, "generated"), ("Statement of purpose", False, "draft scaffold: needs your own motivation and research question"),
             ("Degree certificates and transcripts", False, "not in EVA's records: upload originals"),
             ("References / referees", False, "you choose referees; EVA never contacts them without you")]
    if re.search(r"ielts|toefl|english proficiency", t):
        from .kb import settings
        items.append(("English proficiency evidence", False, settings().get("english", {}).get("note") or "check your English test evidence and any exemption"))
    if re.search(r"research proposal|project plan|research plan", t): items.append(("Research proposal", False, "must be your own commitment"))
    if re.search(r"gmat|gre\b", t): items.append(("GMAT/GRE", False, "check whether required"))
    return [{"item": a, "ready": b, "note": c} for a, b, c in items]
