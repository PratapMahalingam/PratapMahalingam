"""Fails if the owner's private contact details (read from the private KB outside the repo) appear in any tracked or staged file."""
import json, os, pathlib, re, subprocess, pytest

def test_no_owner_contact_details_in_repository():
    kb = pathlib.Path(os.environ.get("EVA_HOME", pathlib.Path.home() / ".eva")) / "private" / "kb.json"
    if not kb.exists(): pytest.skip("no private KB on this machine")
    per = json.loads(kb.read_text())["personal"]
    needles = [per.get("email", "")] + [re.sub(r"\D", "", per.get("phone", ""))[-10:]]
    st = json.loads(kb.read_text()).get("owner_settings", {}); phrases = [x for x in (st.get("work_auth_notes"), st.get("english", {}).get("note"), *st.get("answers", {}).values()) if x and len(x) > 15]
    needles = [n for n in needles if len(n) >= 8]
    root = pathlib.Path(subprocess.check_output(["git", "rev-parse", "--show-toplevel"], text=True).strip())
    files = subprocess.check_output(["git", "ls-files", "--cached", "--others", "--exclude-standard"], cwd=root, text=True).split("\n")
    hits = []
    for f in filter(None, files):
        p = root / f
        if not p.is_file() or p.stat().st_size > 5_000_000: continue
        t = p.read_bytes().decode("utf-8", "ignore"); digits = re.sub(r"\D", "", t)
        if needles[0] and needles[0].lower() in t.lower(): hits.append(f)
        elif any(ph.lower() in t.lower() for ph in phrases): hits.append(f)
        elif len(needles) > 1 and needles[1] in digits and re.search(r"\+?\d[\d\s-]{8,}", t): hits.append(f)
    assert not hits, f"owner contact details found in: {hits}"
