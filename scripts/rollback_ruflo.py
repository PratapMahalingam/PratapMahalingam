#!/usr/bin/env python3
"""Restore Elsewhere to operate WITHOUT RuFlo. Non-destructive: everything removed is moved into .ruflo-archive-<UTC timestamp>/.

  python scripts/rollback_ruflo.py --dry-run     # show what would move
  python scripts/rollback_ruflo.py               # archive RuFlo wiring, keep Elsewhere rules, run the regression suite
  python scripts/rollback_ruflo.py --no-test     # skip the suite
  python scripts/rollback_ruflo.py --restore <archive-dir>   # undo a rollback

Kept: backend/, web/, extension/, docs, data/ (never touched), the Elsewhere section of CLAUDE.md, the Elsewhere permission rules
(allow/deny/ask) in .claude/settings.json, and the five Elsewhere agents (they work without RuFlo; their memory_search tool is simply unavailable).
Removed (archived): .mcp.json, .claude-flow/, .swarm/, RuFlo hooks/statusLine/env/plugins in settings, .claude/{helpers,commands,skills} and RuFlo's own agents,
the generated RuFlo half of CLAUDE.md, and the ruflo devDependency in package.json. node_modules/ is left alone (untracked; run `npm prune` if desired)."""
import argparse, datetime as dt, json, os, pathlib, shutil, subprocess, sys

ROOT = pathlib.Path(os.environ.get("ELSEWHERE_ROOT") or pathlib.Path(__file__).resolve().parents[1])
MOVE = [".mcp.json", ".claude-flow", ".swarm", ".claude/helpers", ".claude/commands", ".claude/skills", ".claude/settings.json.bak-*"]
RUFLO_AGENT_DIRS = ["browser", "consensus", "core", "sparc", "swarm", "testing"]    # everything under .claude/agents except elsewhere/
MARK = "\n---\n\n# Ruflo — Claude Code Configuration"

def plan():
    out = []
    for pat in MOVE:
        out += [p for p in ROOT.glob(pat)]
    out += [ROOT / ".claude/agents" / d for d in RUFLO_AGENT_DIRS if (ROOT / ".claude/agents" / d).exists()]
    return out

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--dry-run", action="store_true"); ap.add_argument("--no-test", action="store_true"); ap.add_argument("--restore")
    a = ap.parse_args()
    if a.restore: return restore(pathlib.Path(a.restore))
    items = plan(); stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ"); arch = ROOT / f".ruflo-archive-{stamp}"
    print("will archive:", *[str(p.relative_to(ROOT)) for p in items], "+ settings/CLAUDE.md/package.json edits", sep="\n  ")
    if a.dry_run: return 0
    for p in items:
        dest = arch / p.relative_to(ROOT); dest.parent.mkdir(parents=True, exist_ok=True); shutil.move(str(p), str(dest))
    sp = ROOT / ".claude/settings.json"
    if sp.exists():
        shutil.copy2(sp, arch / "settings.json.orig"); s = json.loads(sp.read_text())
        keep = {"permissions": s.get("permissions", {})}
        keep["permissions"]["allow"] = [x for x in keep["permissions"].get("allow", []) if "claude-flow" not in x and "ruflo" not in x]
        keep["permissions"]["ask"] = [x for x in keep["permissions"].get("ask", []) if "claude-flow" not in x]
        sp.write_text(json.dumps(keep, indent=2) + "\n")
    cp = ROOT / "CLAUDE.md"
    if cp.exists():
        t = cp.read_text(); shutil.copy2(cp, arch / "CLAUDE.md.orig")
        if MARK in t: cp.write_text(t.split(MARK)[0].rstrip() + "\n")
    pp = ROOT / "package.json"
    if pp.exists():
        shutil.copy2(pp, arch / "package.json.orig"); j = json.loads(pp.read_text()); j.get("devDependencies", {}).pop("ruflo", None)
        if not j.get("devDependencies"): j.pop("devDependencies", None)
        pp.write_text(json.dumps(j, indent=2) + "\n")
    lk = ROOT / "package-lock.json"
    if lk.exists(): shutil.move(str(lk), str(arch / "package-lock.json"))
    print(f"archived to {arch.relative_to(ROOT)}; restore with: python scripts/rollback_ruflo.py --restore {arch.name}")
    if a.no_test: return 0
    env = {**os.environ, "PYTHONPATH": str(ROOT / "backend")}
    r = subprocess.run([sys.executable, "-m", "pytest", "-q", "-p", "no:warnings", "--ignore=tests/test_ruflo_config.py", "--ignore=tests/test_web_e2e.py"], cwd=ROOT / "backend", env=env)
    print("regression suite (RuFlo-independent tests):", "PASSED" if r.returncode == 0 else "FAILED"); return r.returncode

def restore(arch):
    for p in sorted(arch.rglob("*")):
        rel = p.relative_to(arch)
        if p.is_file() and not rel.name.endswith(".orig") and rel.name != "package-lock.json":
            (ROOT / rel).parent.mkdir(parents=True, exist_ok=True); shutil.copy2(p, ROOT / rel)
    for name, dest in (("settings.json.orig", ".claude/settings.json"), ("CLAUDE.md.orig", "CLAUDE.md"), ("package.json.orig", "package.json"), ("package-lock.json", "package-lock.json")):
        if (arch / name).exists(): shutil.copy2(arch / name, ROOT / dest)
    print("restored RuFlo wiring from", arch.name); return 0

if __name__ == "__main__": sys.exit(main())
