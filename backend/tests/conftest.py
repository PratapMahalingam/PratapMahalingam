import os, pytest
os.environ["DATABASE_URL"] = "sqlite:///:memory:"
from elsewhere import db
@pytest.fixture()
def s(tmp_path):
    os.environ["DATABASE_URL"] = f"sqlite:///{tmp_path}/t.db"
    db.reset_engine(); db.init_db()
    ses = db.session(); yield ses; ses.close(); db.reset_engine()
