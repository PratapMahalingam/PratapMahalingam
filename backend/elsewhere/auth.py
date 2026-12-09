"""Users, hashed sessions, scoped API tokens. Passwords: scrypt. Session/API tokens are random and stored only as SHA-256."""
from __future__ import annotations
import datetime as dt, hashlib, hmac, os, secrets
from sqlalchemy import select
from . import models as M
from .policy import audit

SESSION_IDLE = dt.timedelta(hours=12); SESSION_ABSOLUTE = dt.timedelta(days=7)
MAX_FAILS = 5; LOCK = dt.timedelta(minutes=15); MIN_PW = 12
SCOPES = {"read", "write", "approve"}

def hash_password(pw: str) -> str:
    salt = os.urandom(16); h = hashlib.scrypt(pw.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return f"scrypt$16384$8$1${salt.hex()}${h.hex()}"
def verify_password(pw: str, stored: str) -> bool:
    try:
        _, n, r, p, salt, h = stored.split("$")
        got = hashlib.scrypt(pw.encode(), salt=bytes.fromhex(salt), n=int(n), r=int(r), p=int(p), dklen=32)
        return hmac.compare_digest(got.hex(), h)
    except Exception: return False
_DUMMY = hash_password("dummy-password-for-timing")
sha = lambda t: hashlib.sha256(t.encode()).hexdigest()

def create_user(s, email: str, password: str, role: str = "owner") -> M.User:
    if len(password) < MIN_PW: raise ValueError(f"password must be at least {MIN_PW} characters")
    if role not in ("owner", "readonly"): raise ValueError("bad role")
    email = email.strip().lower()
    if s.scalar(select(M.User).where(M.User.email == email)): raise ValueError("user exists")
    u = M.User(email=email, password_hash=hash_password(password), role=role); s.add(u); s.flush(); audit(s, "system", "user_created", user_id=u.id, role=role); return u

def login(s, email: str, password: str, user_agent: str | None = None, now: dt.datetime | None = None) -> str | None:
    now = now or M.now(); u = s.scalar(select(M.User).where(M.User.email == email.strip().lower()))
    if u is None: verify_password(password, _DUMMY); return None            # equalise timing
    if u.locked_until and u.locked_until > now: audit(s, "anonymous", "login_blocked_locked", user_id=u.id); return None
    if not verify_password(password, u.password_hash):
        u.failed_logins += 1
        if u.failed_logins >= MAX_FAILS: u.locked_until = now + LOCK; u.failed_logins = 0
        audit(s, "anonymous", "login_failed", user_id=u.id); return None
    u.failed_logins = 0; u.locked_until = None
    tok = secrets.token_urlsafe(32); s.add(M.UserSession(user_id=u.id, token_hash=sha(tok), user_agent=(user_agent or "")[:300], created_at=now, last_seen=now))
    audit(s, f"user:{u.id}", "login", user_id=u.id); return tok

class Principal:
    def __init__(self, user, kind, scopes): self.user, self.kind, self.scopes = user, kind, set(scopes)

def resolve(s, raw: str | None, now: dt.datetime | None = None) -> Principal | None:
    if not raw: return None
    now = now or M.now(); h = sha(raw)
    if raw.startswith("els_"):
        t = s.scalar(select(M.ApiToken).where(M.ApiToken.token_hash == h, M.ApiToken.revoked == False))  # noqa
        if not t: return None
        u = s.get(M.User, t.user_id); t.last_used = now
        sc = (set(t.scopes) & {"read", "write"}) if u.role == "owner" else set(t.scopes) & {"read"}
        return Principal(u, t.kind, sc)
    ss = s.scalar(select(M.UserSession).where(M.UserSession.token_hash == h, M.UserSession.revoked == False))  # noqa
    if not ss or now - ss.last_seen > SESSION_IDLE or now - ss.created_at > SESSION_ABSOLUTE:
        if ss: ss.revoked = True
        return None
    ss.last_seen = now; u = s.get(M.User, ss.user_id)
    return Principal(u, "session", SCOPES if u.role == "owner" else {"read"})

def logout(s, raw: str): 
    ss = s.scalar(select(M.UserSession).where(M.UserSession.token_hash == sha(raw)))
    if ss: ss.revoked = True

def sign_out_everywhere(s, user_id: int):
    for ss in s.scalars(select(M.UserSession).where(M.UserSession.user_id == user_id)): ss.revoked = True
    for t in s.scalars(select(M.ApiToken).where(M.ApiToken.user_id == user_id)): t.revoked = True
    audit(s, f"user:{user_id}", "sign_out_everywhere")

def change_password(s, user_id: int, old: str, new: str):
    u = s.get(M.User, user_id)
    if not verify_password(old, u.password_hash): raise PermissionError("wrong current password")
    if len(new) < MIN_PW: raise ValueError(f"password must be at least {MIN_PW} characters")
    u.password_hash = hash_password(new); sign_out_everywhere(s, user_id); audit(s, f"user:{user_id}", "password_changed")

def create_token(s, user: M.User, name: str, kind: str, scopes: list[str]) -> str:
    if kind not in ("cli", "mcp", "extension") or not set(scopes) <= SCOPES: raise ValueError("bad kind/scopes")
    if "approve" in scopes: raise ValueError("API tokens can never carry the 'approve' scope: approvals need the owner's interactive session plus password re-entry")
    raw = "els_" + secrets.token_urlsafe(32); s.add(M.ApiToken(user_id=user.id, name=name, kind=kind, scopes=scopes, token_hash=sha(raw)))
    audit(s, f"user:{user.id}", "token_created", name=name, kind=kind, scopes=scopes); return raw   # shown once, never stored


def reauth(s, user_id: int, password: str, now: dt.datetime | None = None) -> M.User:
    """Fresh password proof for a sensitive action. Wrong attempts count toward the same lockout as login. Raises PermissionError."""
    now = now or M.now(); u = s.get(M.User, user_id)
    if u is None or u.role != "owner": raise PermissionError("only the owner can approve")
    if u.locked_until and u.locked_until > now: audit(s, f"user:{u.id}", "reauth_blocked_locked"); raise PermissionError("account locked")
    if not verify_password(password, u.password_hash):
        u.failed_logins += 1
        if u.failed_logins >= MAX_FAILS: u.locked_until = now + LOCK; u.failed_logins = 0
        audit(s, f"user:{u.id}", "reauth_failed"); s.commit(); raise PermissionError("wrong password")
    u.failed_logins = 0; return u
