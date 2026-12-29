"""Bridge between EVA_HOME and the Command Centre's artifact database.

The daily Claude run calls the artifact db tools (db_query / db_write, max 50 ops per call); this module only builds and reads the
payloads so the bridge is deterministic and testable:
  1. `python -m eva.sync commands <db_query_json_file>`: applies owner commands read from the page (emergency stop).
  2. `python -m eva.sync ops <versions_json_file>`: prints db_write op batches for the latest export, using the versions of
     existing documents (from db_query) so every update carries ifVersion.
The export never contains CV text, contact details, credentials or email bodies."""
from __future__ import annotations
import hashlib, json, sys
from . import config as C

COLLECTIONS = (("opportunities", "opps", "key"), ("applications", "apps", "id"), ("activity", "activity", "id"), ("notifications", "notes", "key"))
PRUNE = ("opps/", "apps/")   # rows that can disappear from the export (became ineligible/dismissed) are deleted on the page too
MAX_OPS = 50

def doc_id(v) -> str: return hashlib.sha1(str(v).encode()).hexdigest()[:20]

def build_docs(snap: dict) -> dict[str, dict]:
    docs = {"meta/state": snap["state"]}
    for name, col, key in COLLECTIONS:
        for i, row in enumerate(snap.get(name, [])):
            k = row.get(key)
            docs[f"{col}/{doc_id(k)}"] = row
    return docs

def ops(snap: dict, versions: dict[str, int], previous: dict[str, str] | None = None) -> list[list[dict]]:
    """Batches of db_write ops. `versions` maps path -> current version; `previous` maps path -> content hash already synced (skip unchanged)."""
    out = []; docs = build_docs(snap)
    for path, ver in versions.items():
        if path.startswith(PRUNE) and path not in docs: out.append({"op": "delete", "path": path, "ifVersion": ver})
    for path, data in docs.items():
        h = hashlib.sha256(json.dumps(data, sort_keys=True, default=str).encode()).hexdigest()
        if previous and previous.get(path) == h: continue
        op = {"op": "set", "path": path, "data": json.loads(json.dumps(data, default=str))}
        if path in versions: op["ifVersion"] = versions[path]
        out.append(op)
    return [out[i:i + MAX_OPS] for i in range(0, len(out), MAX_OPS)]

def apply_commands(stop_doc: dict | None) -> dict:
    """The page can only REQUEST a stop. Turning automation back on is never possible from the page."""
    if not stop_doc or not stop_doc.get("on"): return {"applied": None}
    from elsewhere import db, services as S, mandates as MD
    C.use_eva_database(); db.init_db(); s = db.session()
    S.pause_all(s, True, "command-centre"); MD.revoke_all(s, "command-centre"); s.commit(); s.close()
    return {"applied": "emergency_stop", "requested_at": stop_doc.get("requested_at")}

if __name__ == "__main__":
    cmd, arg = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else None)
    if cmd == "commands": print(json.dumps(apply_commands(json.loads(open(arg).read()) if arg else None)))
    elif cmd == "ops":
        snap = json.loads((C.home() / "export.json").read_text()); vers = json.loads(open(arg).read()) if arg else {}
        print(json.dumps(ops(snap, vers)))
