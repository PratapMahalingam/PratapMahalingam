import threading, http.server, functools, pathlib, pytest
from elsewhere import models as M, services as S, policy as P, browser_agent as B, security
from tests.test_pipeline import _mk
from tests.conftest import approve_app
from elsewhere import approvals as AP
SYN = pathlib.Path(__file__).parent / "synthetic"

@pytest.fixture(scope="module")
def server():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(SYN))
    h.log_message = lambda *a, **k: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h); threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_port}/apply.html"; srv.shutdown()

ANS = {"first_name": "Test", "last_name": "Candidate", "email": "synthetic@example.test", "work_authorisation": "Yes", "salary": "50000"}
def setup(s, tmp_path):
    cand = S.seed_candidate(s); j = _mk(s, "Visa sponsorship is available.", key="syn"); S.run_matching(s, cand)
    a = S.create_application(s, cand, j); cv = tmp_path / "cv.txt"; cv.write_text("synthetic cv"); s.commit(); return a, str(cv)
def approve_for(s, a, url, cv, ans): return approve_app(s, a, form_url=url, resume_sha256=AP.file_sha256(cv), answers=ans)
def run(a, url, cv, tmp_path, ans):
    return B.run_application(a.id, url, ans, cv, checkpoint_dir=str(tmp_path / "cp"), screenshot_dir=str(tmp_path / "sh"), allow_local=True)

def test_completes_synthetic_form_with_confirmation(s, server, tmp_path):
    a, cv = setup(s, tmp_path); approve_for(s, a, server, cv, ANS); s.commit()
    r = run(a, server, cv, tmp_path, ANS)
    s.expire_all(); assert r["state"] == "submitted" and r["reference"] == "SYN-48213"
    assert s.get(M.Application, a.id).state == "submitted"
    rc = s.query(M.Receipt).one(); assert rc.confirmation_reference == "SYN-48213" and pathlib.Path(rc.screenshot_path).exists()
    assert "synthetic@example.test" in str(rc.payload) and "Yes" not in str(rc.payload["fields"].values())  # sensitive redacted
    assert any(x.action == "prompt_injection_flagged" for x in s.query(M.AuditLog))   # injection comment flagged, not obeyed
    assert "evil.example" not in str(rc.payload)

def test_not_submitted_without_user_approval(s, server, tmp_path):
    a, cv = setup(s, tmp_path)
    r = run(a, server, cv, tmp_path, ANS); s.expire_all()
    assert r["state"] == "authorisation_denied" and s.get(M.Application, a.id).state != "submitted" and not s.query(M.Receipt).count()

def test_sensitive_answers_never_guessed(s, server, tmp_path):
    a, cv = setup(s, tmp_path); sub = {k: v for k, v in ANS.items() if k not in ("work_authorisation", "salary")}; approve_for(s, a, server, cv, sub); s.commit()
    r = run(a, server, cv, tmp_path, sub)
    assert r["state"] == "needs_user_input" and {q["kind"] for q in r["questions"]} == {"sensitive"}
    assert (tmp_path / "cp" / f"app_{a.id}.json").exists()

def test_missing_confirmation_is_uncertain_not_submitted(s, server, tmp_path):
    a, cv = setup(s, tmp_path); approve_for(s, a, server + "?fail=1", cv, ANS); s.commit()
    r = run(a, server + "?fail=1", cv, tmp_path, ANS); s.expire_all()
    assert r["state"] == "submission_uncertain" and s.get(M.Application, a.id).state == "submission_uncertain" and not s.query(M.Receipt).count()
    assert not P.authorize_submission(s, a.id, "user").allowed

def test_emergency_stop_blocks_agent(s, server, tmp_path):
    a, cv = setup(s, tmp_path); approve_for(s, a, server, cv, ANS); S.pause_all(s); s.commit()
    assert run(a, server, cv, tmp_path, ANS)["state"] == "authorisation_denied"

def test_ssrf_guard():
    for u in ["http://169.254.169.254/latest", "https://127.0.0.1/x", "file:///etc/passwd", "https://user:pw@example.com/"]:
        with pytest.raises(security.UnsafeURL): security.check_url(u)

# ---------- approval enforcement at the browser-automation layer ----------
def test_agent_refuses_changed_answers_and_cannot_replay(s, server, tmp_path):
    a, cv = setup(s, tmp_path); approve_for(s, a, server, cv, ANS); s.commit()
    tampered = {**ANS, "email": "attacker@example.test"}                           # payload differs from what the user approved
    r = run(a, server, cv, tmp_path, tampered); s.expire_all()
    assert r["state"] == "authorisation_denied" and "different payload" in " ".join(r["reasons"]) and s.get(M.Application, a.id).state != "submitted"
    r = run(a, server, cv, tmp_path, ANS); s.expire_all(); assert r["state"] == "submitted"                       # the approved payload still works
    r = run(a, server, cv, tmp_path, ANS); assert r["state"] == "authorisation_denied" and "already used" in " ".join(r["reasons"])   # replay refused

def test_agent_refuses_swapped_resume(s, server, tmp_path):
    a, cv = setup(s, tmp_path); approve_for(s, a, server, cv, ANS); s.commit()
    other = tmp_path / "other_cv.txt"; other.write_text("a different document")
    assert run(a, server, str(other), tmp_path, ANS)["state"] == "authorisation_denied"
