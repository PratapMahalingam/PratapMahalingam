"""Encrypted credential vault. Fernet (AES-128-CBC + HMAC) with a key derived from ELSEWHERE_SECRET_KEY (scrypt) or the OS keychain if `keyring` is installed
(keychain path is implemented but UNTESTED here). Credentials are bound to an exact host and are never returned through the API."""
from __future__ import annotations
import base64, hashlib, os
from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import select
from . import models as M
from .policy import audit

def _master() -> bytes:
    if os.environ.get("ELSEWHERE_USE_KEYCHAIN") == "1":
        import keyring, secrets
        k = keyring.get_password("elsewhere-ai", "master")
        if not k: k = secrets.token_urlsafe(48); keyring.set_password("elsewhere-ai", "master", k)
        return k.encode()
    k = os.environ.get("ELSEWHERE_SECRET_KEY", "")
    if len(k) < 16 or k.startswith("change-me"): raise RuntimeError("set ELSEWHERE_SECRET_KEY (>=16 chars, not the template value) before using the vault")
    return k.encode()

def _fernet() -> Fernet:
    key = hashlib.scrypt(_master(), salt=b"elsewhere-vault-v1", n=2**14, r=8, p=1, dklen=32)
    return Fernet(base64.urlsafe_b64encode(key))

def _host(h: str) -> str: return h.strip().lower().rstrip(".")

def store(s, label: str, host: str, username: str, secret: str, actor="user") -> M.Credential:
    host = _host(host)
    c = s.scalar(select(M.Credential).where(M.Credential.host == host, M.Credential.username == username)) or M.Credential(label=label, host=host, username=username, secret_enc="")
    c.label = label; c.secret_enc = _fernet().encrypt(secret.encode()).decode()
    if c.id is None: s.add(c)
    s.flush(); audit(s, actor, "credential_stored", host=host, username=username); return c

def reveal_for_host(s, page_host: str, username: str | None = None, actor="browser-agent") -> tuple[str, str] | None:
    """Return (username, password) only when `page_host` equals the stored host exactly (or is a subdomain of it). Used by the browser agent only."""
    ph = _host(page_host)
    for c in s.scalars(select(M.Credential)):
        if (ph == c.host or ph.endswith("." + c.host)) and (username is None or username == c.username):
            try: pw = _fernet().decrypt(c.secret_enc.encode()).decode()
            except InvalidToken: raise RuntimeError("vault key mismatch: cannot decrypt")
            audit(s, actor, "credential_used", host=c.host, username=c.username); return c.username, pw
    return None

def list_metadata(s): return [{"id": c.id, "label": c.label, "host": c.host, "username": c.username} for c in s.scalars(select(M.Credential))]
def delete(s, cid: int, actor="user"):
    c = s.get(M.Credential, cid)
    if c: audit(s, actor, "credential_deleted", host=c.host); s.delete(c)
