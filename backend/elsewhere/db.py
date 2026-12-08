import os
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase

def database_url() -> str:
    url = os.environ.get("DATABASE_URL", "sqlite:///data/elsewhere.db")
    if url.startswith("sqlite:///") and not url.startswith("sqlite:///:memory:"):
        os.makedirs(os.path.dirname(url[10:]) or ".", exist_ok=True)
    return url

class Base(DeclarativeBase):
    pass

_engine = None
_Session = None

def get_engine():
    global _engine, _Session
    if _engine is None:
        _engine = create_engine(database_url(), future=True)
        _Session = sessionmaker(_engine, expire_on_commit=False)
    return _engine

def reset_engine():
    global _engine, _Session
    _engine = None; _Session = None

def init_db():
    from . import models  # noqa
    Base.metadata.create_all(get_engine())

def session():
    get_engine()
    return _Session()
