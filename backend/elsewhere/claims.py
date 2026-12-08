"""Fabrication guard: generated text may only contain numbers, proper nouns and skills present in the user's evidence."""
from __future__ import annotations
import re

LEXICON = {"python","sql","r","excel","tableau","power bi","powerbi","machine learning","deep learning","nlp","llm","aws","azure","gcp","docker","kubernetes",
 "react","javascript","typescript","java","c++","c#","spark","hadoop","sap","bloomberg","vba","tensorflow","pytorch","scikit-learn","pandas","numpy","forecasting",
 "financial modelling","financial modeling","dcf","valuation","derivatives","risk management","statistics","regression","git","linux","looker","snowflake","dbt",
 "airflow","fastapi","django","flask","node.js","next.js","mongodb","postgresql","mysql","rag","prompt engineering","computer vision","time series","a/b testing"}
_NUM = re.compile(r"\d[\d,]*(?:\.\d+)?%?")
_CAP = re.compile(r"(?<![.!?]\s)(?<!^)\b([A-Z][A-Za-z0-9&+#.-]{1,}|[A-Z]{2,})\b")
COMMON = {"I","My","The","This","In","At","To","As","And","With","For","Of","A","An","On","Dear","Thank","Please","Best","Regards","Sincerely","Hiring","Team"}

def _norm(s): return re.sub(r"\s+", " ", s.lower())

def unsupported_claims(candidate_text: str, source_text: str, allow: tuple[str, ...] = ()) -> list[str]:
    """Return terms in `candidate_text` not supported by `source_text` (or explicitly allowed, e.g. company/job-title words)."""
    src = _norm(source_text); allowed = _norm(" ".join(allow)); bad: list[str] = []
    src_nums = {n.rstrip(".,") for n in _NUM.findall(source_text)}; allow_nums = {n.rstrip(".,") for n in _NUM.findall(" ".join(allow))}
    for n in _NUM.findall(candidate_text):
        n = n.rstrip(".,")
        if n not in src_nums and n not in allow_nums: bad.append(f"number:{n}")
    low = _norm(candidate_text)
    for t in LEXICON:
        if re.search(r"(?<![a-z0-9+#.])" + re.escape(t) + r"(?![a-z0-9+#])", low) and not re.search(r"(?<![a-z0-9+#.])" + re.escape(t) + r"(?![a-z0-9+#])", src + " " + allowed):
            bad.append(f"skill:{t}")
    for line in candidate_text.splitlines():
        line = re.sub(r"^\s*(?:#+|[-*•])\s*", "", line)
        toks = line.split(None, 1)                      # the first word of a line is sentence-initial: not treated as a proper noun
        if len(toks) < 2: continue
        for m in re.finditer(r"(?<![.!?]\s)\b([A-Z][A-Za-z0-9&+#.-]{1,}|[A-Z]{2,})\b", toks[1]):
            w = m.group(1).rstrip(".")
            if w in COMMON or not w: continue
            if w.lower() not in src and w.lower() not in allowed: bad.append(f"term:{w}")
    return sorted(set(bad))
