import os, pytest
os.environ["DATABASE_URL"] = "sqlite:///:memory:"
from elsewhere import db
@pytest.fixture()
def s(tmp_path):
    os.environ["DATABASE_URL"] = f"sqlite:///{tmp_path}/t.db"
    db.reset_engine(); db.init_db()
    ses = db.session(); yield ses; ses.close(); db.reset_engine()


@pytest.fixture()
def client(s):
    from fastapi.testclient import TestClient
    from elsewhere.api import app
    c = TestClient(app, headers={"X-Requested-With": "elsewhere"})
    assert c.post("/api/auth/setup", json={"email": "owner@example.test", "password": "correct horse battery"}).status_code == 200
    return c


OWNER_PW = "test-owner-password-123"
def approve_app(s, a, *, form_url="https://example.test/apply", resume_sha256="0" * 64, answers=None, user=None):
    """Approve through the REAL path (owner password + payload hash). Returns the payload hash a submission must present."""
    from elsewhere import services as S, approvals as AP, auth as AU, models as M
    from sqlalchemy import select
    answers = answers or {}
    u = user or s.scalar(select(M.User)) or AU.create_user(s, "owner-t@example.test", OWNER_PW)
    h = AP.packet_hash(AP.build_packet(s, a, form_url=form_url, resume_sha256=resume_sha256, answers=answers))
    S.approve(s, a.id, user_id=u.id, password=OWNER_PW, form_url=form_url, resume_sha256=resume_sha256, answers=answers, packet_hash=h)
    return h
