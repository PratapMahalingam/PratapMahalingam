import json, pathlib, datetime as dt
from elsewhere import models as M, services as S
from elsewhere.adapters import ADAPTERS, detect_ats
FX = pathlib.Path(__file__).parent / "fixtures"
def load(n): return json.loads((FX / n).read_text())

def test_smartrecruiters_parse_real_fixture():
    jobs = ADAPTERS["smartrecruiters"].parse(load("smartrecruiters_ubisoft.json"), "Ubisoft2")
    j = jobs[0]; assert j.title and j.job_url.startswith("https://") and j.apply_url and j.posted_at and j.country == "Canada" and j.experience_level
    assert len(j.description) > 200 and "<" not in j.description

def test_workable_parse_real_fixture():
    jobs = ADAPTERS["workable"].parse(load("workable_huggingface.json"), "huggingface")
    assert len(jobs) >= 1 and all(j.external_id and j.job_url and j.posted_at for j in jobs) and jobs[0].country and "<p>" not in jobs[0].description

def test_detect():
    assert detect_ats("https://jobs.smartrecruiters.com/Ubisoft2/744000166073299-x") == ("smartrecruiters", "Ubisoft2")
    assert detect_ats("https://apply.workable.com/huggingface/j/81B46579FE/") == ("workable", "huggingface")
    assert detect_ats("https://apply.workable.com/j/81B46579FE") == (None, None)

def _fake_sr(now):
    fx = load("smartrecruiters_ubisoft.json"); det = fx["details"][0]
    def mk(i, days):
        d = dict(det); d["id"] = f"id{i}"; d["name"] = f"{det['name']} {i}"; d["releasedDate"] = (now - dt.timedelta(days=days)).isoformat() + "Z"; d["ref"] = f"https://x/{i}"; return d
    posts = [mk(1, 1), mk(2, 2), mk(3, 40)]
    calls = []
    def get(u):
        calls.append(u)
        if "offset" in u: return {"totalFound": 3, "content": [{"id": p["id"], "name": p["name"], "ref": p["ref"], "releasedDate": p["releasedDate"]} for p in posts]}
        return next(p for p in posts if p["ref"] == u)
    return get, calls

def test_smartrecruiters_incremental_and_no_false_expiry(s):
    now = dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)
    c = S.add_company(s, "Ubisoft", "smartrecruiters", "Ubisoft2"); get, calls = _fake_sr(now)
    r = S.scan_company(s, c, fetch=get); assert r["ok"] and r["new"] == 2 and not any(x.endswith("/3") for x in calls)   # 40-day-old posting never fetched
    calls.clear(); r2 = S.scan_company(s, c, fetch=get)
    assert r2["new"] == 0 and r2["expired"] == 0 and [x for x in calls if "offset" not in x] == []                      # known ids: no detail calls
    assert s.query(M.Job).filter_by(company_id=c.id, status="discovered").count() == 2 and s.query(M.Job).first().experience_level

def test_experience_level_gates(s):
    from elsewhere import matching as MT, visa as V
    base = dict(title="Analyst", description="x", country="Germany", remote=False, posted_at=M.now())
    vis = {"visa_class": V.SPONSORSHIP_CONFIRMED, "relocation_class": V.RELOC_NONE}
    assert MT.evaluate({**base, "experience_level": "entry_level"}, vis, {})["eligible"]
    r = MT.evaluate({**base, "experience_level": "mid_senior_level"}, vis, {}); assert not r["eligible"] and any("experience level" in f for f in r["gate_failures"])

def test_additive_migration(tmp_path):
    import os, sqlalchemy as sa
    from elsewhere import db
    os.environ["DATABASE_URL"] = f"sqlite:///{tmp_path}/old.db"; db.reset_engine()
    e = sa.create_engine(os.environ["DATABASE_URL"])
    with e.begin() as c: c.execute(sa.text("CREATE TABLE jobs (id INTEGER PRIMARY KEY, title TEXT)"))
    db.init_db(); cols = {c["name"] for c in sa.inspect(db.get_engine()).get_columns("jobs")}
    assert "experience_level" in cols and "canonical_key" in cols
