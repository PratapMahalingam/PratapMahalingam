from __future__ import annotations
import datetime as dt
from sqlalchemy import String, Text, Integer, Float, Boolean, DateTime, JSON, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .db import Base

def now():
    return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)

class Company(Base):
    __tablename__ = "companies"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    domain: Mapped[str | None] = mapped_column(String(200))
    ats: Mapped[str] = mapped_column(String(40))
    board_id: Mapped[str] = mapped_column(String(200))
    career_url: Mapped[str | None] = mapped_column(Text)
    hq: Mapped[str | None] = mapped_column(String(200))
    industry: Mapped[str | None] = mapped_column(String(100))
    discovery_method: Mapped[str] = mapped_column(String(60), default="manual")
    visa_policy_note: Mapped[str | None] = mapped_column(Text)
    last_successful_scan: Mapped[dt.datetime | None] = mapped_column(DateTime)
    last_scan_error: Mapped[str | None] = mapped_column(Text)
    scan_interval_hours: Mapped[int] = mapped_column(Integer, default=24)
    active_vacancy_count: Mapped[int] = mapped_column(Integer, default=0)
    adapter_healthy: Mapped[bool | None] = mapped_column(Boolean)
    crawl_allowed: Mapped[bool] = mapped_column(Boolean, default=True)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)  # True only after a real successful scan
    __table_args__ = (UniqueConstraint("ats", "board_id"),)

class Job(Base):
    __tablename__ = "jobs"
    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    canonical_key: Mapped[str] = mapped_column(String(300), unique=True)  # ats:board:external_id
    fingerprint: Mapped[str] = mapped_column(String(64), index=True)       # cross-source duplicate key
    content_hash: Mapped[str] = mapped_column(String(64))
    title: Mapped[str] = mapped_column(String(400))
    location: Mapped[str | None] = mapped_column(String(400))
    country: Mapped[str | None] = mapped_column(String(80))
    remote: Mapped[bool | None] = mapped_column(Boolean)
    employment_type: Mapped[str | None] = mapped_column(String(60))
    experience_level: Mapped[str | None] = mapped_column(String(40))
    description: Mapped[str] = mapped_column(Text, default="")
    salary_text: Mapped[str | None] = mapped_column(String(200))
    posted_at: Mapped[dt.datetime | None] = mapped_column(DateTime)
    job_url: Mapped[str] = mapped_column(Text)
    apply_url: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(30), default="discovered")  # discovered|expired|duplicate...
    first_seen: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    last_seen: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    company: Mapped[Company] = relationship()
    visa: Mapped["VisaAssessment | None"] = relationship(back_populates="job", uselist=False)

class VisaAssessment(Base):
    __tablename__ = "visa_assessments"
    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"), unique=True)
    visa_class: Mapped[str] = mapped_column(String(60))
    relocation_class: Mapped[str] = mapped_column(String(40))
    evidence: Mapped[list] = mapped_column(JSON, default=list)  # [{quote,source_url,kind}]
    confidence: Mapped[float] = mapped_column(Float, default=0.0)
    verified_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    job: Mapped[Job] = relationship(back_populates="visa")

class Candidate(Base):
    __tablename__ = "candidates"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    links: Mapped[dict] = mapped_column(JSON, default=dict)
    preferences: Mapped[dict] = mapped_column(JSON, default=dict)
    evidence: Mapped[list] = mapped_column(JSON, default=list)  # [{id,kind,text,source,verified}]
    cv_imported: Mapped[bool] = mapped_column(Boolean, default=False)

class Match(Base):
    __tablename__ = "matches"
    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id"))
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"))
    eligible: Mapped[bool] = mapped_column(Boolean)
    score: Mapped[float | None] = mapped_column(Float)
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    computed_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    __table_args__ = (UniqueConstraint("candidate_id", "job_id"),)

class Application(Base):
    __tablename__ = "applications"
    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id"))
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"))
    dedupe_key: Mapped[str] = mapped_column(String(300))
    state: Mapped[str] = mapped_column(String(40), default="shortlisted")
    approved_by_user: Mapped[bool] = mapped_column(Boolean, default=False)
    mode: Mapped[str] = mapped_column(String(20), default="review")
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    updated_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now, onupdate=now)
    job: Mapped[Job] = relationship()
    __table_args__ = (UniqueConstraint("candidate_id", "dedupe_key"),)

class Approval(Base):
    """A user's approval of ONE exact submission payload. Single-use, expiring, bound to a payload hash; created only after password re-authentication."""
    __tablename__ = "approvals"
    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id"), index=True)
    payload_hash: Mapped[str] = mapped_column(String(64))
    summary: Mapped[dict] = mapped_column(JSON, default=dict)      # employer/title/url/resume hash/answer keys; never answer values
    approver_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    method: Mapped[str] = mapped_column(String(30), default="password_reauth")
    status: Mapped[str] = mapped_column(String(12), default="active")   # active | consumed | revoked
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    expires_at: Mapped[dt.datetime] = mapped_column(DateTime)
    consumed_at: Mapped[dt.datetime | None] = mapped_column(DateTime)

class Receipt(Base):
    __tablename__ = "receipts"
    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id"), unique=True)
    payload: Mapped[dict] = mapped_column(JSON)  # employer,title,vacancy id,url,answers,docs,confirmation...
    confirmation_text: Mapped[str | None] = mapped_column(Text)
    confirmation_reference: Mapped[str | None] = mapped_column(String(200))
    screenshot_path: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)

class Settings(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    value: Mapped[dict] = mapped_column(JSON)

class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    actor: Mapped[str] = mapped_column(String(60))
    action: Mapped[str] = mapped_column(String(80))
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    prev_hash: Mapped[str | None] = mapped_column(String(64))
    hash: Mapped[str | None] = mapped_column(String(64))

class CandidateProfile(Base):
    """Structured profile parsed from the user's CV. `data` holds evidence items; raw CV text never leaves the DB."""
    __tablename__ = "candidate_profiles"
    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id"), unique=True)
    data: Mapped[dict] = mapped_column(JSON, default=dict)
    raw_text: Mapped[str] = mapped_column(Text, default="")
    source_filename: Mapped[str | None] = mapped_column(String(300))
    source_sha256: Mapped[str | None] = mapped_column(String(64))
    confirmed: Mapped[bool] = mapped_column(Boolean, default=False)   # user must confirm parsed content before tailoring
    imported_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)

class GeneratedDocument(Base):
    """Every résumé / cover letter version is kept permanently (never overwritten)."""
    __tablename__ = "generated_documents"
    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id"))
    job_id: Mapped[int | None] = mapped_column(ForeignKey("jobs.id"))
    application_id: Mapped[int | None] = mapped_column(ForeignKey("applications.id"))
    kind: Mapped[str] = mapped_column(String(30))        # resume | cover_letter
    mode: Mapped[str] = mapped_column(String(30))
    content: Mapped[str] = mapped_column(Text)
    evidence_ids: Mapped[list] = mapped_column(JSON, default=list)
    diff: Mapped[dict] = mapped_column(JSON, default=dict)
    llm_used: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(20), default="draft")   # draft | approved | submitted
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)

class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(200), unique=True)
    password_hash: Mapped[str] = mapped_column(String(300))
    role: Mapped[str] = mapped_column(String(20), default="owner")      # owner | readonly
    failed_logins: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[dt.datetime | None] = mapped_column(DateTime)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)

class UserSession(Base):
    __tablename__ = "user_sessions"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)   # only the SHA-256 of the token is stored
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    last_seen: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    user_agent: Mapped[str | None] = mapped_column(String(300))
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)

class ApiToken(Base):
    __tablename__ = "api_tokens"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    name: Mapped[str] = mapped_column(String(100))
    kind: Mapped[str] = mapped_column(String(10))            # cli | mcp | extension
    scopes: Mapped[list] = mapped_column(JSON, default=list) # read | write | approve
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    last_used: Mapped[dt.datetime | None] = mapped_column(DateTime)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)

class Credential(Base):
    """Employer-portal logins, encrypted at rest (Fernet) and bound to an exact host."""
    __tablename__ = "credentials"
    id: Mapped[int] = mapped_column(primary_key=True)
    label: Mapped[str] = mapped_column(String(120))
    host: Mapped[str] = mapped_column(String(200))
    username: Mapped[str] = mapped_column(String(200))
    secret_enc: Mapped[str] = mapped_column(Text)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    __table_args__ = (UniqueConstraint("host", "username"),)

class ScheduledRun(Base):
    """Durable run ledger: one row per (slot). A crashed 'running' row is recovered, never silently re-executed twice."""
    __tablename__ = "scheduled_runs"
    id: Mapped[int] = mapped_column(primary_key=True)
    slot: Mapped[str] = mapped_column(String(40), unique=True)      # e.g. 2026-12-09T08:00
    status: Mapped[str] = mapped_column(String(20), default="running")   # running | done | failed | recovered
    started_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    finished_at: Mapped[dt.datetime | None] = mapped_column(DateTime)
    summary: Mapped[dict] = mapped_column(JSON, default=dict)

class EmailMessage(Base):
    __tablename__ = "email_messages"
    id: Mapped[int] = mapped_column(primary_key=True)
    message_id: Mapped[str] = mapped_column(String(300), unique=True)
    in_reply_to: Mapped[str | None] = mapped_column(String(300))
    thread_key: Mapped[str | None] = mapped_column(String(300))
    sender: Mapped[str] = mapped_column(String(300))
    subject: Mapped[str] = mapped_column(Text)
    body: Mapped[str] = mapped_column(Text)
    received_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    application_id: Mapped[int | None] = mapped_column(ForeignKey("applications.id"))
    category: Mapped[str] = mapped_column(String(30), default="other")
    match_basis: Mapped[str | None] = mapped_column(String(40))
    confident: Mapped[bool] = mapped_column(Boolean, default=False)
    draft_reply: Mapped[str | None] = mapped_column(Text)     # drafts are never sent automatically

class AiUsage(Base):
    __tablename__ = "ai_usage"
    id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    provider: Mapped[str] = mapped_column(String(30))
    purpose: Mapped[str] = mapped_column(String(60), default="")
    tokens_in: Mapped[int] = mapped_column(Integer, default=0)
    tokens_out: Mapped[int] = mapped_column(Integer, default=0)
    estimated: Mapped[bool] = mapped_column(Boolean, default=True)   # True when token counts are length-based estimates
    cost_usd: Mapped[float | None] = mapped_column(Float)            # None = no price configured (never guessed)

class Mandate(Base):
    """Owner-signed standing authorisation for autonomous submission within a scope. Created only with password re-auth;
    expires; revocable; never covers academic submissions, referees, signatures or declarations."""
    __tablename__ = "mandates"
    id: Mapped[int] = mapped_column(primary_key=True)
    scope: Mapped[dict] = mapped_column(JSON)
    scope_hash: Mapped[str] = mapped_column(String(64))
    approver_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(String(12), default="active")   # active | revoked | expired
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    expires_at: Mapped[dt.datetime] = mapped_column(DateTime)
    uses: Mapped[int] = mapped_column(Integer, default=0)

