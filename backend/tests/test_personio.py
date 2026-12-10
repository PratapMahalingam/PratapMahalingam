from pathlib import Path
from elsewhere.adapters import ADAPTERS, detect_ats
FX = Path(__file__).parent / "fixtures" / "personio_vivid.xml"   # trimmed live capture, 2026-12-10

def test_parse_live_fixture():
    jobs = ADAPTERS["personio"].parse(FX.read_text(encoding="utf-8"), "vivid")
    assert len(jobs) == 3 and all(j.external_id and j.title and j.description and j.job_url.startswith("https://vivid.jobs.personio.de/job/") for j in jobs)
    assert any(j.remote for j in jobs) and all(j.posted_at for j in jobs)
    assert jobs[0].extra["department"]

def test_detect_and_url():
    a = ADAPTERS["personio"]
    assert detect_ats("https://vivid.jobs.personio.de/job/123?language=en") == ("personio", "vivid")
    assert detect_ats("https://matrix42.jobs.personio.com/") == ("personio", "matrix42.com")
    assert a.list_url("vivid") == "https://vivid.jobs.personio.de/xml?language=en"
    assert a.list_url("matrix42.com") == "https://matrix42.jobs.personio.com/xml?language=en"

def test_scan_pipeline_with_xml_fetch(s):
    from elsewhere import services as S
    c = S.add_company(s, "Vivid", "personio", "vivid")
    r = S.scan_company(s, c, lambda url: FX.read_text(encoding="utf-8"))
    assert r["ok"] and c.adapter_healthy
    assert r["new"] == 3

def test_european_country_inference():
    from elsewhere.adapters.base import guess_country
    assert [guess_country(x) for x in ("Austria", "Limassol", "Remote, Lisbon", "Munich, Bavaria")] == ["Austria", "Cyprus", "Portugal", "Germany"]
    assert guess_country("International Hub") is None
