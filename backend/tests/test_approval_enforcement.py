"""Backend enforcement of per-submission approval. Each test is an attempt to circumvent it through one entry point."""
import asyncio, datetime as dt, pytest
from fastapi.testclient import TestClient
from typer.testing import CliRunner
from sqlalchemy import select
from elsewhere import models as M, services as S, policy as P, approvals as AP, auth as AU
from tests.test_pipeline import _mk
from tests.conftest import approve_app, OWNER_PW

def _app(s, key="enf", **kw):
    cand = S.seed_candidate(s); j = _mk(s, "Visa sponsorship is available.", key=key, **kw); S.run_matching(s, cand); return S.create_application(s, cand, j)

def _packet(s, a, **kw):
    base = dict(form_url="https://example.test/apply", resume_sha256="1" * 64, answers={"email": "a@example.test"}); base.update(kw)
    pk = AP.build_packet(s, a, **base); return base, pk, AP.packet_hash(pk)

# ---------- the approval itself ----------
def test_wrong_password_cannot_approve_and_counts_toward_lockout(s):
    a = _app(s); AU.create_user(s, "o@example.test", OWNER_PW); u = s.scalar(select(M.User)); base, pk, h = _packet(s, a)
    for _ in range(AU.MAX_FAILS):
        with pytest.raises(PermissionError): S.approve(s, a.id, user_id=u.id, password="wrong password!!", packet_hash=h, **base)
    with pytest.raises(PermissionError, match="locked"): S.approve(s, a.id, user_id=u.id, password=OWNER_PW, packet_hash=h, **base)     # even the right one, while locked
    assert not s.scalar(select(M.Approval)) and not a.approved_by_user

def test_readonly_user_and_missing_user_cannot_approve(s):
    a = _app(s); ro = AU.create_user(s, "ro@example.test", "another long password", "readonly"); base, pk, h = _packet(s, a)
    with pytest.raises(PermissionError): S.approve(s, a.id, user_id=ro.id, password="another long password", packet_hash=h, **base)

def test_reviewed_hash_must_match_what_would_be_submitted(s):
    a = _app(s); AU.create_user(s, "o@example.test", OWNER_PW); u = s.scalar(select(M.User)); base, pk, h = _packet(s, a)
    with pytest.raises(ValueError, match="mismatch"): S.approve(s, a.id, user_id=u.id, password=OWNER_PW, packet_hash="0" * 64, **base)

# ---------- binding to the exact payload ----------
@pytest.mark.parametrize("change", [dict(answers={"email": "someone-else@example.test"}), dict(resume_sha256="2" * 64), dict(form_url="https://evil.example/apply")])
def test_approval_is_bound_to_payload(s, change):
    a = _app(s); h = approve_app(s, a, form_url="https://example.test/apply", resume_sha256="1" * 64, answers={"email": "a@example.test"})
    assert P.authorize_submission(s, a.id, "user", packet_hash=h).allowed
    _, _, other = _packet(s, a, **change)
    d = P.authorize_submission(s, a.id, "user", packet_hash=other); assert not d.allowed and "different payload" in " ".join(d.reasons)

def test_approval_bound_to_vacancy_content_and_employer(s):
    a = _app(s); base, pk, h = _packet(s, a); approve_app(s, a, **base)
    a.job.content_hash = "changed-posting"                                                   # employer edited the posting after approval
    _, _, h2 = _packet(s, a); assert h2 != h and not P.authorize_submission(s, a.id, "user", packet_hash=h2).allowed
    b = _app(s, key="other-vacancy", title="Graduate Data Scientist", co="Other Employer"); assert b.id != a.id and not P.authorize_submission(s, b.id, "user", packet_hash=h).allowed   # approval for one vacancy is useless for another

def test_no_hash_no_submission(s):
    a = _app(s); approve_app(s, a); d = P.authorize_submission(s, a.id, "user"); assert not d.allowed and "payload hash" in " ".join(d.reasons)

def test_approval_expires_and_is_single_use(s):
    a = _app(s); h = approve_app(s, a); late = M.now() + dt.timedelta(hours=25)
    assert not P.authorize_submission(s, a.id, "user", packet_hash=h, now=late).allowed
    a2 = _app(s, key="enf2"); h2 = approve_app(s, a2); assert P.authorize_submission(s, a2.id, "user", packet_hash=h2, consume=True).allowed
    d = P.authorize_submission(s, a2.id, "user", packet_hash=h2); assert not d.allowed and "already used" in " ".join(d.reasons)

def test_cannot_record_submitted_without_a_consumed_approval(s):
    a = _app(s); approve_app(s, a)
    with pytest.raises(PermissionError): S.record_outcome(s, a.id, confirmation_text="Thank you for applying")        # approved but never authorised/consumed
    assert a.state != "submitted" and not s.query(M.Receipt).count()

def test_agent_actors_cannot_use_autonomy_to_skip_approval(s):
    a = _app(s, key="auto"); a.mode = "autonomous"; P.set_setting(s, "auto_apply", {"enabled": True, "daily_cap": 9, "min_score": 0})
    for actor in ("scheduler", "autonomous", "browser-agent", "mcp", "cli", "claude"):
        assert not P.authorize_submission(s, a.id, actor).allowed

def test_revoke_and_audit(s):
    a = _app(s); h = approve_app(s, a); AP.revoke(s, a.id, "user:1")
    assert not P.authorize_submission(s, a.id, "user", packet_hash=h).allowed
    ok, bad = P.verify_audit_chain(s); assert ok and bad is None
    ev = [e for e in s.query(M.AuditLog) if e.action == "approved"]; assert ev and ev[0].detail["payload_hash"] == h and "answers" not in str(ev[0].detail)

# ---------- API ----------
def _body(h, pw="correct horse battery", **kw): return {"form_url": "https://example.test/apply", "resume_sha256": "1" * 64, "answers": {"email": "a@example.test"}, "packet_hash": h, "password": pw, **kw}

def test_api_tokens_of_every_kind_cannot_approve(s, client):
    a = _app(s, "api1"); s.commit(); u = s.scalar(select(M.User)); pk = client.post(f"/api/applications/{a.id}/packet", json={k: v for k, v in _body("")  .items() if k in ("form_url", "resume_sha256", "answers")}).json()
    anon = TestClient(client.app)
    for kind in ("cli", "mcp", "extension"):
        tok = AU.create_token(s, u, kind, kind, ["read", "write"]); s.commit()
        r = anon.post(f"/api/applications/{a.id}/approve", headers={"Authorization": f"Bearer {tok}"}, json=_body(pk["packet_hash"])); assert r.status_code == 403, kind
        with pytest.raises(ValueError): AU.create_token(s, u, kind, kind, ["approve"])
    assert not s.query(M.Approval).count()

def test_api_session_needs_correct_password_and_matching_hash(s, client):
    a = _app(s, "api2"); s.commit(); inp = {"form_url": "https://example.test/apply", "resume_sha256": "1" * 64, "answers": {"email": "a@example.test"}}
    h = client.post(f"/api/applications/{a.id}/packet", json=inp).json()["packet_hash"]
    assert client.post(f"/api/applications/{a.id}/approve", json=_body(h, pw="not the password")).status_code == 403
    assert client.post(f"/api/applications/{a.id}/approve", json=_body("f" * 64)).status_code == 409                     # reviewed hash != payload
    assert client.post(f"/api/applications/{a.id}/authorize", json=inp).json()["allowed"] is False                       # still nothing approved
    assert client.post(f"/api/applications/{a.id}/approve", json=_body(h)).status_code == 200
    s.expire_all(); r = client.post(f"/api/applications/{a.id}/authorize", json=inp).json(); assert r["allowed"] is True
    assert client.post(f"/api/applications/{a.id}/authorize", json=inp).json()["allowed"] is True                         # authorize endpoint never consumes
    chg = {**inp, "answers": {"email": "x@example.test"}}; assert client.post(f"/api/applications/{a.id}/authorize", json=chg).json()["allowed"] is False

# ---------- CLI ----------
def test_cli_approve_refuses_without_a_tty(s, tmp_path):
    from elsewhere.cli import app as cli
    a = _app(s, "cli1"); AU.create_user(s, "o@example.test", OWNER_PW); s.commit(); cv = tmp_path / "cv.txt"; cv.write_text("x")
    r = CliRunner().invoke(cli, ["approve", str(a.id), "https://example.test/apply", str(cv), "--email", "o@example.test"], input=OWNER_PW + "\ny\n" + OWNER_PW + "\n")
    assert r.exit_code == 2 and "interactive terminal" in (r.output + str(r.stderr_bytes if hasattr(r, "stderr_bytes") and r.stderr_bytes else ""))
    s.expire_all(); assert not s.query(M.Approval).count() and not s.get(M.Application, a.id).approved_by_user
    r2 = CliRunner().invoke(cli, ["approve", "--help"]); assert "password" in r2.output.lower()

# ---------- MCP ----------
def test_mcp_exposes_no_approve_submit_or_send_tool(s):
    from elsewhere.mcp_server import mcp
    names = [t.name for t in asyncio.run(mcp.list_tools())]
    assert names and not [n for n in names if any(w in n for w in ("approve", "submit", "send", "apply", "authorize_and", "consume"))], names
    from elsewhere.mcp_server import check_submission_authorisation
    a = _app(s, "mcp1"); h = approve_app(s, a); s.commit()
    assert check_submission_authorisation(a.id)["allowed"] is False                # no hash -> cannot even confirm; and it never consumes
    assert s.query(M.Approval).filter_by(status="active").count() == 1
