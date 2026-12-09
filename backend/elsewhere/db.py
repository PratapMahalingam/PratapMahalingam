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

def add_missing_columns(engine):
    """Additive, idempotent schema migration (ALTER TABLE ADD COLUMN). Not a replacement for Alembic; destructive changes are unsupported."""
    from sqlalchemy import inspect, text
    insp = inspect(engine)
    with engine.begin() as c:
        for tbl in Base.metadata.sorted_tables:
            if not insp.has_table(tbl.name): continue
            have = {col["name"] for col in insp.get_columns(tbl.name)}
            for col in tbl.columns:
                if col.name not in have:
                    c.execute(text(f'ALTER TABLE {tbl.name} ADD COLUMN {col.name} {col.type.compile(engine.dialect)}'))

def init_db():
    from . import models  # noqa
    Base.metadata.create_all(get_engine()); add_missing_columns(get_engine())

def session():
    get_engine()
    return _Session()
