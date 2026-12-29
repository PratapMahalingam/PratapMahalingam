"""Durable state across ephemeral containers.

The daily run starts in a fresh container with an empty EVA_HOME. `dump` writes the private bundle as JSON files (each under the
artifact database's 256 KiB document limit) that the Claude runner stores in the Command Centre's owner-only database with
db_write_files; `restore` rebuilds EVA_HOME and the ledger from those files before the cycle starts.

Bundle documents (collection `vault`):
  vault/kb, vault/cv                 private knowledge base and CV text
  vault/history_<n>                  past applications (chunks), for duplicate prevention only
  vault/ledger                       EVA's own applications, notification keys, applied commands, emergency stop
  vault/academic                     non-job opportunities (funded PhDs, programmes) with deadlines and scores
The public list of verified employer boards is committed in eva/boards_seed.json (public data)."""
from __future__ import annotations
import json, pathlib, re, datetime as dt
from sqlalchemy import select
from elsewhere import models as M, services as S, policy as P
from . import config as C, models as E

CHUNK = 200_000
SEED = pathlib.Path(__file__).with_name("boards_seed.json")
LOCKED = ("submitted", "applying", "submission_uncertain", "interviewing", "offer", "rejected")

def _w(d: pathlib.Path, name: str, obj) -> None: (d / f"{name}.json").write_text(json.dumps(obj, default=str))

def dump(s, out: pathlib.Path) -> list[str]:
    out.mkdir(parents=True, exist_ok=True); names = []
    for name, f in (("kb", "kb.json"), ("cv", "cv.md")):
        p = C.private(f)
        if p.exists(): _w(out, name, {"text": p.read_text()}); names.append(name)
    hp = C.private("tsenta_applications.json")
    if hp.exists():
        rows = json.loads(hp.read_text()); chunk, n, size = [], 0, 0
        for r in rows + [None]:
            if r is None or size > CHUNK:
                _w(out, f"history_{n}", {"rows": chunk}); names.append(f"history_{n}"); chunk, size, n = [], 0, n + 1
                if r is None: break
            chunk.append(r); size += len(json.dumps(r))
    apps = [{"dedupe_key": a.dedupe_key, "company": a.job.company.name, "title": a.job.title, "url": a.job.job_url, "state": a.state,
             "updated_at": a.updated_at} for a in s.scalars(select(M.Application))]
    notes = [n.key for n in s.scalars(select(E.Notification))]
    done = C.home() / "commands_done.json"
    ledger = {"apps": apps, "notification_keys": notes, "commands_done": json.loads(done.read_text()) if done.exists() else {},
              "emergency_stop": bool(P.get_setting(s, "emergency_stop", False)), "saved_at": dt.datetime.now(dt.timezone.utc).isoformat()}
    _w(out, "ledger", ledger); names.append("ledger")
    cols = ("key", "fingerprint", "kind", "source", "title", "organisation", "country", "url", "deadline", "funding", "funding_evidence",
            "positions", "classification", "scores", "reasons", "industries", "status", "hidden_gem", "first_seen", "last_seen")
    acad = [{**{c: getattr(o, c) for c in cols}, "description": (o.description or "")[:3000]}
            for o in s.scalars(select(E.Opportunity).where(E.Opportunity.kind != "job"))]
    _w(out, "academic", {"rows": acad}); names.append("academic")
    big = [n for n in names if (out / f"{n}.json").stat().st_size > 250_000]
    if big: raise ValueError(f"bundle documents over the 256 KiB limit: {big}")
    return names

def restore(s, src: pathlib.Path) -> dict:
    """Idempotent. EVA's own submitted applications become history rows, so they block duplicates even before their jobs are rescanned."""
    res = {}
    for name, f in (("kb", "kb.json"), ("cv", "cv.md")):
        p = src / f"{name}.json"
        if p.exists():
            C.private(f).parent.mkdir(parents=True, exist_ok=True); C.private(f).write_text(json.loads(p.read_text())["text"]); res[name] = True
    rows = []
    for p in sorted(src.glob("history_*.json"), key=lambda x: int(x.stem.split("_")[1])): rows += json.loads(p.read_text())["rows"]
    if rows: C.private("tsenta_applications.json").write_text(json.dumps(rows)); res["history_rows"] = len(rows)
    lp = src / "ledger.json"
    if lp.exists():
        L = json.loads(lp.read_text())
        from .history import company_key
        for a in L["apps"]:
            if a["state"] == "withdrawn": continue
            sid = a["dedupe_key"]; when = dt.datetime.fromisoformat(str(a["updated_at"])[:19]) if a.get("updated_at") else None
            x = s.scalar(select(E.ExternalApplication).where(E.ExternalApplication.source == "eva", E.ExternalApplication.source_id == sid))
            if x is None: s.add(E.ExternalApplication(source="eva", source_id=sid, company=a["company"], title=a["title"], url=a.get("url"),
                                                      status=a["state"], outcome="applied" if a["state"] in LOCKED else "prepared",
                                                      fingerprint=sid, company_key=company_key(a["company"]), applied_at=when))
            else: x.status = a["state"]
        for k in L["notification_keys"]:
            if not s.scalar(select(E.Notification.id).where(E.Notification.key == k)):
                s.add(E.Notification(key=k, priority="low", category="restored", title="(restored)", body="", delivered={"claude_push": "restored", "telegram": "restored"}))
        (C.home() / "commands_done.json").write_text(json.dumps(L.get("commands_done", {})))
        if L.get("emergency_stop"): P.set_setting(s, "emergency_stop", True)
        res["ledger_apps"] = len(L["apps"]); res["notification_keys"] = len(L["notification_keys"])
    ap = src / "academic.json"
    if ap.exists():
        n = 0
        for r in json.loads(ap.read_text())["rows"]:
            r = dict(r)
            for c in ("deadline", "first_seen", "last_seen"):
                if r.get(c): r[c] = dt.datetime.fromisoformat(str(r[c])[:19])
            o = s.scalar(select(E.Opportunity).where(E.Opportunity.key == r["key"]))
            if o is None: s.add(E.Opportunity(**r)); n += 1
        res["academic_restored"] = n
    seeded = seed_boards(s); res["boards_seeded"] = seeded; s.commit(); return res

def seed_boards(s) -> int:
    if not SEED.exists(): return 0
    n = 0
    for b in json.loads(SEED.read_text()):
        if not s.scalar(select(M.Company).where(M.Company.ats == b["ats"], M.Company.board_id == b["board"])):
            c = S.add_company(s, b["name"], b["ats"], b["board"], method="eva-seed"); c.verified = True; n += 1
    return n

def write_seed(s) -> int:
    rows = sorted({(c.ats, c.board_id, c.name) for c in s.scalars(select(M.Company).where(M.Company.verified == True))})  # noqa
    SEED.write_text(json.dumps([{"ats": a, "board": b, "name": n} for a, b, n in rows], indent=0)); return len(rows)

def from_db_export(jsonl: pathlib.Path, out: pathlib.Path) -> list[str]:
    """Turn a db_list/db_query `as_file` export of the `vault` collection into the files `restore` reads."""
    out.mkdir(parents=True, exist_ok=True); names = []
    for line in jsonl.read_text().splitlines():
        if not line.strip(): continue
        d = json.loads(line); name = d["id"].split("/")[-1]
        if not re.fullmatch(r"(?:kb|cv|ledger|academic|history_\d+)", name): continue   # only known bundle documents
        _w(out, name, d["data"]); names.append(name)
    return names
