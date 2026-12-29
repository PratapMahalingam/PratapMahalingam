"""Bridge between EVA_HOME and the Command Centre's artifact database.

The daily Claude run calls the artifact db tools (db_query / db_write, max 50 ops per call); this module only builds and reads the
payloads so the bridge is deterministic and testable:
  1. `python -m eva.sync commands <db_query_json_file>`: applies owner commands read from the page (emergency stop).
  2. `python -m eva.sync files <dir> [versions.json]`: writes the board documents and prints the db_write_files manifest.
The export never contains CV text, contact details, credentials or email bodies."""
from __future__ import annotations
import hashlib, json, sys
from . import config as C

COLLECTIONS = (("opportunities", "opps", "key"), ("applications", "apps", "id"), ("activity", "activity", "id"), ("notifications", "notes", "key"))
MAX_OPS = 50

def doc_id(v) -> str: return hashlib.sha1(str(v).encode()).hexdigest()[:20]

CHUNK_BYTES = 180_000

def build_docs(snap: dict) -> dict[str, dict]:
    """A handful of chunked documents: meta/state plus board/<name>_<n>. Few writes per sync, each under the 256 KiB limit."""
    docs = {"meta/state": snap["state"]}
    for name, col, _ in COLLECTIONS:
        rows, part, size, n = snap.get(name, []), [], 0, 0
        for r in rows + [None]:
            if r is None or size > CHUNK_BYTES:
                if part or n == 0: docs[f"board/{col}_{n}"] = {"kind": col, "rows": part}; n += 1
                part, size = [], 0
                if r is None: break
            part.append(r); size += len(json.dumps(r, default=str))
    return docs

def ops(snap: dict, versions: dict[str, int]) -> list[list[dict]]:
    """db_write op batches. `versions` maps every existing board/meta path to its version; board chunks no longer produced are deleted."""
    out, docs = [], build_docs(snap)
    for path, ver in versions.items():
        if path.startswith("board/") and path not in docs: out.append({"op": "delete", "path": path, "ifVersion": ver})
    for path, data in docs.items():
        op = {"op": "set", "path": path, "data": json.loads(json.dumps(data, default=str))}
        if path in versions: op["ifVersion"] = versions[path]
        out.append(op)
    return [out[i:i + MAX_OPS] for i in range(0, len(out), MAX_OPS)]

def write_files(snap: dict, out_dir, versions: dict[str, int]) -> list[dict]:
    """For db_write_files: one JSON file per document plus the manifest (deletes go through db_write)."""
    import pathlib
    d = pathlib.Path(out_dir); d.mkdir(parents=True, exist_ok=True); man = []
    for path, data in build_docs(snap).items():
        f = d / (path.replace("/", "__") + ".json"); f.write_text(json.dumps(data, default=str))
        e = {"op": "set", "path": path, "file_path": str(f)}
        if path in versions: e["ifVersion"] = versions[path]
        man.append(e)
    return man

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
    elif cmd == "files":   # python -m eva.sync files <out_dir> [versions.json]
        snap = json.loads((C.home() / "export.json").read_text()); vers = json.loads(open(sys.argv[3]).read()) if len(sys.argv) > 3 else {}
        print(json.dumps(write_files(snap, arg, vers)))
