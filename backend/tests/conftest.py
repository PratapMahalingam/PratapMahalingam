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
