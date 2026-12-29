"""EVA tables, added to the Elsewhere metadata (same database, additive migration)."""
from __future__ import annotations
import datetime as dt
from sqlalchemy import String, Text, Integer, Float, Boolean, DateTime, JSON, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from elsewhere.db import Base
from elsewhere.models import now

class ExternalApplication(Base):
    """Applications made outside EVA (e.g. the Tsenta history). Used for duplicate prevention and outcome learning."""
    __tablename__ = "eva_external_applications"
    id: Mapped[int] = mapped_column(primary_key=True)
    source: Mapped[str] = mapped_column(String(40))
    source_id: Mapped[str] = mapped_column(String(120))
    company: Mapped[str] = mapped_column(String(300))
    title: Mapped[str] = mapped_column(String(400))
    location: Mapped[str | None] = mapped_column(String(400))
    url: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(40))
    outcome: Mapped[str | None] = mapped_column(String(40))     # applied | rejected | interviewing | offer | not_sent
    fingerprint: Mapped[str] = mapped_column(String(64), index=True)
    company_key: Mapped[str] = mapped_column(String(200), index=True)
    applied_at: Mapped[dt.datetime | None] = mapped_column(DateTime)
    __table_args__ = (UniqueConstraint("source", "source_id"),)

class Opportunity(Base):
    """Non-ATS opportunities: funded PhDs, master's, fellowships, graduate schemes found by EVA Scholar/Discovery."""
    __tablename__ = "eva_opportunities"
    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(300), unique=True)     # source:external id or canonical url
    fingerprint: Mapped[str] = mapped_column(String(64), index=True)
    kind: Mapped[str] = mapped_column(String(30))                  # phd | masters | fellowship | research_job | graduate_scheme
    source: Mapped[str] = mapped_column(String(60))
    title: Mapped[str] = mapped_column(String(500))
    organisation: Mapped[str | None] = mapped_column(String(300))
    country: Mapped[str | None] = mapped_column(String(80))
    url: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text, default="")
    deadline: Mapped[dt.datetime | None] = mapped_column(DateTime)
    funding: Mapped[str | None] = mapped_column(String(60))        # fully_funded | salaried | partial | self_funded | unknown
    funding_evidence: Mapped[str | None] = mapped_column(Text)
    positions: Mapped[int | None] = mapped_column(Integer)
    classification: Mapped[str | None] = mapped_column(String(40))
    scores: Mapped[dict] = mapped_column(JSON, default=dict)
    reasons: Mapped[dict] = mapped_column(JSON, default=dict)
    industries: Mapped[list] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(30), default="discovered")   # discovered | shortlisted | preparing | ready | submitted | expired | dismissed
    hidden_gem: Mapped[bool] = mapped_column(Boolean, default=False)
    first_seen: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    last_seen: Mapped[dt.datetime] = mapped_column(DateTime, default=now)

class Notification(Base):
    __tablename__ = "eva_notifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(200), unique=True)     # dedupe: one notification per event
    priority: Mapped[str] = mapped_column(String(10))              # urgent | high | normal | low
    category: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(300))
    body: Mapped[str] = mapped_column(Text)
    link: Mapped[str | None] = mapped_column(Text)
    evidence: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    delivered: Mapped[dict] = mapped_column(JSON, default=dict)    # channel -> iso time or error

class Activity(Base):
    """Human-readable agent activity feed (the audit chain remains the tamper-evident record)."""
    __tablename__ = "eva_activity"
    id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    agent: Mapped[str] = mapped_column(String(30))
    action: Mapped[str] = mapped_column(String(80))
    summary: Mapped[str] = mapped_column(Text)
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    ok: Mapped[bool] = mapped_column(Boolean, default=True)

class SourceHealth(Base):
    __tablename__ = "eva_source_health"
    id: Mapped[int] = mapped_column(primary_key=True)
    source: Mapped[str] = mapped_column(String(120), unique=True)
    last_ok: Mapped[dt.datetime | None] = mapped_column(DateTime)
    last_error: Mapped[str | None] = mapped_column(Text)
    last_count: Mapped[int] = mapped_column(Integer, default=0)
    consecutive_failures: Mapped[int] = mapped_column(Integer, default=0)
    score_mean: Mapped[float | None] = mapped_column(Float)
