import datetime as dt, os, pytest
from fastapi.testclient import TestClient
from elsewhere import auth as AU, vault as VT, models as M, policy as P, security as SEC, datarights as DR, services as S
from tests.test_pipeline import _mk

def test_password_hashing_and_policy(s):
    h = AU.hash_password("correct horse battery"); assert AU.verify_password("correct horse battery", h) and not AU.verify_password("wrong", h) and "correct" not in h
    with pytest.raises(ValueError): AU.create_user(s, "a@b.test", "short")

def test_login_lockout_and_session_expiry(s):
    u = AU.create_user(s, "a@b.test", "correct horse battery"); now = M.now()
    for _ in range(5): assert AU.login(s, "a@b.test", "bad password!!", now=now) is None
    assert AU.login(s, "a@b.test", "correct horse battery", now=now) is None                         # locked even with right password
    later = now + AU.LOCK + dt.timedelta(seconds=1); tok = AU.login(s, "a@b.test", "correct horse battery", now=later); assert tok
    assert s.query(M.UserSession).one().token_hash != tok                                              # only a hash is stored
    assert AU.resolve(s, tok, now=later + dt.timedelta(hours=1)) is not None
    assert AU.resolve(s, tok, now=later + dt.timedelta(hours=14)) is None                              # idle timeout
    tok2 = AU.login(s, "a@b.test", "correct horse battery", now=later)
    AU.sign_out_everywhere(s, u.id); assert AU.resolve(s, tok2) is None

def test_api_requires_auth_and_scopes(s, client):
    anon = TestClient(client.app)
    assert anon.get("/api/overview").status_code == 401 and anon.get("/api/health").status_code == 200
    assert client.get("/api/overview").status_code == 200
    assert client.post("/api/emergency-stop/true", headers={"X-Requested-With": ""}).status_code == 403      # CSRF header missing
    u = s.query(M.User).one()
    mcp = AU.create_token(s, u, "claude", "mcp", ["read", "write"]); s.commit()
    with pytest.raises(ValueError): AU.create_token(s, u, "bad", "mcp", ["approve"])                       # MCP can never approve
    j = _mk(s, "Visa sponsorship is available.", key="sec1"); cand = S.seed_candidate(s); S.run_matching(s, cand); a = S.create_application(s, cand, j); s.commit()
    h = {"Authorization": f"Bearer {mcp}"}
    assert anon.get("/api/overview", headers=h).status_code == 200
    body = {"form_url": "https://x.test/a", "resume_sha256": "0" * 64, "answers": {}, "packet_hash": "x", "password": "correct horse battery"}
    assert anon.post(f"/api/applications/{a.id}/approve", headers=h, json=body).status_code == 403          # no approve scope
    with pytest.raises(ValueError): AU.create_token(s, u, "cli", "cli", ["read", "write", "approve"])      # no token kind can carry approve
    ro = AU.create_user(s, "ro@x.test", "another long password", "readonly"); rt = AU.create_token(s, ro, "r", "cli", ["read", "write"]); s.commit()
    assert anon.post("/api/emergency-stop/true", headers={"Authorization": f"Bearer {rt}"}).status_code == 403   # readonly role capped to read

def test_setup_only_once_and_token_creation_needs_session(s, client):
    assert TestClient(client.app).post("/api/auth/setup", json={"email": "x@y.test", "password": "long enough password"}).status_code == 403
    t = client.post("/api/tokens", json={"name": "n", "kind": "mcp", "scopes": ["read"]}).json()["token"]
    assert TestClient(client.app).post("/api/tokens", headers={"Authorization": f"Bearer {t}"}, json={"name": "x", "kind": "cli", "scopes": ["read"]}).status_code == 403

def test_vault_encrypts_and_binds_to_host(s, monkeypatch):
    monkeypatch.setenv("ELSEWHERE_SECRET_KEY", "unit-test-key-0123456789abcdef")
    VT.store(s, "Acme portal", "careers.acme.test", "me@x.test", "S3cretPass!"); s.commit()
    raw = s.query(M.Credential).one().secret_enc; assert "S3cretPass" not in raw
    assert VT.reveal_for_host(s, "careers.acme.test") == ("me@x.test", "S3cretPass!")
    assert VT.reveal_for_host(s, "evil.test") is None and VT.reveal_for_host(s, "acme.test.evil.com") is None      # never to another host
    assert VT.reveal_for_host(s, "sso.careers.acme.test")[1] == "S3cretPass!"
    assert "secret" not in str(VT.list_metadata(s)).lower().replace("secret_enc", "")
    monkeypatch.setenv("ELSEWHERE_SECRET_KEY", "another-key-0123456789abcdefgh")
    with pytest.raises(RuntimeError): VT.reveal_for_host(s, "careers.acme.test")

def test_vault_refuses_template_key(s, monkeypatch):
    monkeypatch.setenv("ELSEWHERE_SECRET_KEY", "change-me"); 
    with pytest.raises(RuntimeError): VT.store(s, "x", "a.test", "u", "p")

def test_redaction_and_audit_chain(s):
    P.audit(s, "t", "a", password="hunter2", note="Bearer abcdefghijklmnopqrstuv", nested={"api_key": "x", "ok": 1}, tok="els_" + "a" * 30); P.audit(s, "t", "b"); s.commit()
    e = s.query(M.AuditLog).order_by(M.AuditLog.id).first(); blob = str(e.detail)
    assert "hunter2" not in blob and "abcdefghijklmnopqrstuv" not in blob and "els_aaaa" not in blob and e.detail["nested"]["ok"] == 1
    assert P.verify_audit_chain(s) == (True, None)
    e.detail = {"tampered": True}; s.commit(); ok, bad = P.verify_audit_chain(s); assert not ok and bad == e.id

def test_export_and_delete(s):
    from elsewhere import profile as PR
    from tests.cv_fixture import SYNTHETIC_CV
    cand = S.seed_candidate(s); PR.import_cv(s, cand, text=SYNTHETIC_CV, filename="c.txt"); s.commit()
    ex = DR.export_all(s); assert ex["profiles"] and "credentials_metadata" in ex and "secret_enc" not in str(ex)
    n = DR.delete_candidate_data(s); s.commit(); assert n["profiles"] == 1 and s.query(M.CandidateProfile).count() == 0 and s.query(M.Job).count() >= 0

def test_retention_keeps_submitted_docs(s):
    cand = S.seed_candidate(s); old = M.now() - dt.timedelta(days=100)
    s.add_all([M.GeneratedDocument(candidate_id=cand.id, kind="resume", mode="m", content="x", created_at=old), M.GeneratedDocument(candidate_id=cand.id, kind="resume", mode="m", content="y", created_at=old, status="submitted")]); s.commit()
    assert DR.purge_old_drafts(s, 30) == 1 and s.query(M.GeneratedDocument).one().status == "submitted"

def test_url_guard_still_blocks_private():
    with pytest.raises(SEC.UnsafeURL): SEC.check_url("https://10.0.0.5/x")

def test_ai_budget_and_metering(s, monkeypatch):
    from elsewhere import ai as AI
    class Base(AI.Provider):
        name = "anthropic"
        def complete(self, system, user, max_tokens=0): return "ok " * 40
    m = AI.Metered(Base(), "test")
    monkeypatch.setenv("AI_DAILY_BUDGET_USD", "0.0001")
    monkeypatch.delenv("AI_PRICE_IN_PER_M", raising=False)
    with pytest.raises(AI.BudgetExceeded): m.complete("s", "u")                              # budget set but prices unknown: refuse paid calls
    monkeypatch.setenv("AI_PRICE_IN_PER_M", "1000"); monkeypatch.setenv("AI_PRICE_OUT_PER_M", "1000")
    assert m.complete("sys", "x" * 400)
    from elsewhere.db import session
    with session() as s2: u = s2.query(M.AiUsage).one(); assert u.cost_usd and u.cost_usd > 0 and u.tokens_in > 0
    with pytest.raises(AI.BudgetExceeded): m.complete("sys", "again")                          # spent > budget -> blocked before the call

def test_local_model_is_free_and_unpriced_ok(s, monkeypatch):
    from elsewhere import ai as AI
    class Loc(AI.Provider):
        name = "ollama"
        def complete(self, *a, **k): return "fine"
    monkeypatch.setenv("AI_DAILY_BUDGET_USD", "0.0001"); AI.Metered(Loc()).complete("s", "u")
    from elsewhere.db import session
    with session() as s2: assert s2.query(M.AiUsage).one().cost_usd == 0.0

def test_costs_endpoint_reports_honestly(s, client, monkeypatch):
    monkeypatch.delenv("AI_PRICE_IN_PER_M", raising=False)
    r = client.get("/api/costs").json(); assert r["ai"]["calls"] == 0 and r["ai"]["prices_configured"] is False and r["infrastructure"]["monthly_usd"] is None
