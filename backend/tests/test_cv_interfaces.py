from fastapi.testclient import TestClient
from tests.cv_fixture import SYNTHETIC_CV
from tests.test_pipeline import _mk

def test_api_cv_flow(s, monkeypatch):
    from elsewhere.api import app
    c = TestClient(app); j = _mk(s, "SQL and Python. Visa sponsorship is available.", key="api1"); s.commit()
    assert c.post(f"/api/jobs/{j.id}/tailor", json={}).status_code == 409                       # no profile yet
    assert c.post("/api/cv?filename=cv.exe", content=b"x").status_code == 400
    r = c.post("/api/cv?filename=cv.txt", content=SYNTHETIC_CV.encode()); assert r.status_code == 200 and r.json()["confirmed"] is False
    assert c.post(f"/api/jobs/{j.id}/tailor", json={}).status_code == 409                       # imported but unconfirmed
    assert c.post("/api/profile/confirm").status_code == 200
    t = c.post(f"/api/jobs/{j.id}/tailor", json={"mode": "conservative"}); assert t.status_code == 200 and "Alex Sample" in t.json()["resume"]
    assert c.post(f"/api/jobs/{j.id}/tailor", json={"mode": "aggressive"}).status_code == 400  # no stretching mode exists
    a = c.post(f"/api/jobs/{j.id}/answer", json={"question": "Do you need visa sponsorship?"}).json(); assert a["status"] == "needs_user"
    assert c.put("/api/profile/work-authorisation", json={"country": "Germany", "authorised": False, "requires_sponsorship": True}).status_code == 200
    assert c.post(f"/api/jobs/{j.id}/answer", json={"question": "Do you need visa sponsorship?"}).json()["answer"] == "Yes"

def test_cli_import(s, tmp_path):
    from typer.testing import CliRunner; from elsewhere.cli import app
    f = tmp_path / "cv.txt"; f.write_text(SYNTHETIC_CV)
    r = CliRunner().invoke(app, ["cv", "import", str(f)]); assert r.exit_code == 0, r.output and '"confirmed": false' in r.output
