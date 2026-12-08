"""CV import: PDF / DOCX / TXT -> structured evidence profile. Deterministic parser; the user must review and confirm the result."""
from __future__ import annotations
import hashlib, io, pathlib, re

MONTH = r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
DATE = rf"(?:{MONTH}\.?\s*\d{{4}}|\d{{1,2}}/\d{{4}}|\d{{4}})"
RANGE = re.compile(rf"({DATE})\s*(?:–|—|-|to)\s*({DATE}|present|current|ongoing|now)", re.I)
SINGLE_DATE = re.compile(rf"\b{DATE}\b", re.I)
EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
PHONE = re.compile(r"(?<!\d)(\+?\d[\d\s().-]{8,16}\d)(?!\d)")
URL = re.compile(r"(?:https?://)?(?:www\.)?[\w-]+(?:\.[\w-]+)+(?:/[\w\-./%?=&#]*)?", re.I)
BULLET = re.compile(r"^\s*(?:[••●▪\-–—*·▪►]|\d+[.)])\s+")
DEGREE = re.compile(r"\b(MBA|BBA|B\.?\s?Com|M\.?\s?Com|B\.?\s?Sc|M\.?\s?Sc|B\.?\s?A|M\.?\s?A|B\.?\s?Tech|M\.?\s?Tech|B\.?E|M\.?E|Ph\.?D|Bachelor|Master|Diploma|Doctorate|Associate degree|Higher Secondary|HSC|SSC|A-?Levels?)\b", re.I)
SECTIONS = {
    "summary": r"summary|profile|objective|about( me)?|professional summary|career objective",
    "education": r"education|academic(s| background| qualifications?)?|qualifications?",
    "experience": r"(professional |work |relevant |internship )?experience|employment( history)?|work history|internships?|career history",
    "skills": r"(technical |core |key )?skills|competenc(?:y|ies)|core competencies|tools( & technologies| and technologies)?|technologies",
    "projects": r"(academic |personal |selected |key )?projects|portfolio",
    "certifications": r"certifications?|licen[cs]es|courses|training|professional development",
    "languages": r"languages?",
    "achievements": r"achievements?|awards?|honou?rs|accomplishments|extracurricular(s| activities)?|leadership|volunteering",
    "publications": r"publications?|research",
    "interests": r"interests|hobbies",
}

def extract_text(data: bytes, filename: str) -> str:
    ext = pathlib.Path(filename).suffix.lower()
    if ext == ".pdf":
        from pypdf import PdfReader
        return "\n".join((p.extract_text() or "") for p in PdfReader(io.BytesIO(data)).pages)
    if ext == ".docx":
        import docx
        d = docx.Document(io.BytesIO(data)); out = [p.text for p in d.paragraphs]
        for t in d.tables:
            for r in t.rows: out.append(" | ".join(c.text.strip() for c in r.cells))
        return "\n".join(out)
    if ext in (".txt", ".md", ""): return data.decode("utf-8", "replace")
    raise ValueError(f"unsupported CV format: {ext}")

def _heading(line: str) -> str | None:
    t = re.sub(r"[:\-–—_=*#\s]+$", "", line.strip()).strip("#* ").strip()
    if not t or len(t) > 45 or BULLET.match(line): return None
    for name, rx in SECTIONS.items():
        if re.fullmatch(rx, t, re.I): return name
    return None

def _entries(lines: list[str]) -> list[dict]:
    """Group lines into entries: a non-bullet line starts a new entry when bullets/text have already been collected after a header."""
    entries: list[dict] = []; cur: dict | None = None
    for ln in lines:
        s = ln.strip()
        if not s:
            continue
        is_b = bool(BULLET.match(s)); txt = BULLET.sub("", s).strip()
        if not is_b:
            has_date = bool(RANGE.search(s) or SINGLE_DATE.search(s))
            cur_dated = bool(cur and RANGE.search(" ".join(cur["header"])) or cur and SINGLE_DATE.search(" ".join(cur["header"])))
            if cur is None or (cur["bullets"] and (has_date or len(s) < 90)) or (has_date and cur_dated):
                cur = {"header": [s], "bullets": []}; entries.append(cur); continue
            if not cur["bullets"] and len(cur["header"]) < 3: cur["header"].append(s); continue
            cur["bullets"].append(txt)   # continuation prose
        else:
            if cur is None: cur = {"header": [], "bullets": []}; entries.append(cur)
            cur["bullets"].append(txt)
    for e in entries:
        head = " | ".join(e["header"]); m = RANGE.search(head)
        e["dates"] = m.group(0) if m else (SINGLE_DATE.search(head).group(0) if SINGLE_DATE.search(head) else None)
        e["title"] = re.sub(r"\s*\|\s*$", "", RANGE.sub("", head)).strip(" |,-–—") or head
    return entries

def _skills(lines: list[str]) -> list[str]:
    out: list[str] = []
    for ln in lines:
        t = BULLET.sub("", ln.strip())
        if ":" in t and len(t.split(":")[0]) < 40: t = t.split(":", 1)[1]
        for p in re.split(r"[,;|••·/]+|\s{3,}", t):
            p = p.strip(" .-")
            if (1 < len(p) <= 40 or p in ("R", "C")) and p.lower() not in {x.lower() for x in out}: out.append(p)
    return out

def parse_cv(text: str, filename: str = "cv") -> dict:
    sha = hashlib.sha256(text.encode()).hexdigest()
    lines = [l.rstrip() for l in text.replace("\r", "").split("\n")]
    nonempty = [l.strip() for l in lines if l.strip()]
    warnings: list[str] = []
    # header block: everything before the first section heading
    first = next((i for i, l in enumerate(lines) if _heading(l)), len(lines))
    head = [l.strip() for l in lines[:first] if l.strip()]
    htext = "\n".join(head)
    name = next((l for l in head if re.fullmatch(r"[A-Za-z][A-Za-z .'\-]{2,60}", l) and len(l.split()) <= 5 and not _heading(l)), None)
    email = (EMAIL.search(text) or [None])[0]; ph = PHONE.search(htext); phone = ph.group(1).strip() if ph else None
    links = {}
    for u in URL.findall(text):
        ul = u.lower()
        if EMAIL.search(u) or "@" in u: continue
        if "linkedin.com" in ul: links["linkedin"] = u
        elif "github.com" in ul: links["github"] = u
        elif re.search(r"\.(com|io|app|dev|me|net|org|ai)(/|$)", ul) and "portfolio" not in links and not re.search(r"\.(docx|pdf)$", ul) and "linkedin" not in ul and "github" not in ul:
            links["portfolio"] = u
    secs: dict[str, list[str]] = {}; cur = None
    for l in lines[first:]:
        h = _heading(l)
        if h: cur = h; secs.setdefault(cur, []); continue
        if cur: secs[cur].append(l)
    ev: list[dict] = []
    def add(kind, text_, **kw):
        if text_ and text_.strip():
            ev.append({"id": f"{kind}-{sum(1 for e in ev if e['kind']==kind)+1}", "kind": kind, "text": text_.strip(), "source": f"cv:{filename}:{sha[:8]}", "verified": True, **kw})
    education, experience, projects = [], [], []
    for e in _entries(secs.get("education", [])):
        deg = DEGREE.search(" ".join(e["header"] + e["bullets"]))
        item = {"degree_line": e["title"], "dates": e["dates"], "details": e["bullets"], "has_degree_keyword": bool(deg)}
        education.append(item); add("education", " — ".join(filter(None, [e["title"], e["dates"]])) + ("; " + "; ".join(e["bullets"]) if e["bullets"] else ""), dates=e["dates"])
    for sec, store, kind in (("experience", experience, "experience"), ("projects", projects, "project")):
        for e in _entries(secs.get(sec, [])):
            ids = []
            for b in e["bullets"]:
                add(kind + "_bullet", b, parent=e["title"], dates=e["dates"]); ids.append(ev[-1]["id"])
            store.append({"title": e["title"], "dates": e["dates"], "bullets": e["bullets"], "bullet_ids": ids})
            if not e["bullets"]: add(kind, e["title"], dates=e["dates"])
    skills = _skills(secs.get("skills", []))
    for s in skills: add("skill", s)
    certs = [BULLET.sub("", l.strip()) for l in secs.get("certifications", []) if l.strip()]
    for c in certs: add("certification", c)
    langs = [BULLET.sub("", l.strip()) for l in secs.get("languages", []) if l.strip()]
    for l_ in langs: add("language", l_)
    ach = [BULLET.sub("", l.strip()) for l in secs.get("achievements", []) if l.strip()]
    for a in ach: add("achievement", a)
    summary = " ".join(l.strip() for l in secs.get("summary", []) if l.strip())
    if summary: add("summary", summary)
    if not name: warnings.append("name not detected")
    if not email: warnings.append("email not detected")
    if not education: warnings.append("no education section parsed")
    if not any(e["has_degree_keyword"] for e in education) and education: warnings.append("education entries have no recognised degree keyword")
    if not experience and not projects: warnings.append("no experience or projects parsed")
    if not skills: warnings.append("no skills section parsed")
    return {"personal": {"name": name, "email": email, "phone": phone, "links": links}, "summary": summary, "education": education, "experience": experience,
            "projects": projects, "skills": skills, "certifications": certs, "languages": langs, "achievements": ach, "evidence": ev,
            "sections_found": sorted(secs), "parse_warnings": warnings, "source_sha256": sha}
