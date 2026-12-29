import os
import ipaddress, socket
from urllib.parse import urlparse

class UnsafeURL(ValueError): pass

# Official ATS application-form hosts. Behind an egress proxy the container may not resolve them locally (the proxy does);
# only these exact hosts, only with a proxy configured, skip the local-resolution check. Everything else must resolve publicly.
PROXIED_FORM_HOSTS = {"job-boards.greenhouse.io", "job-boards.eu.greenhouse.io", "boards.greenhouse.io", "jobs.lever.co", "jobs.eu.lever.co", "jobs.ashbyhq.com"}

def check_url(url: str, *, allow_local: bool = False) -> str:
    """SSRF guard: https only, no credentials in URL, no private/loopback/link-local targets."""
    u = urlparse(url)
    if u.scheme not in (("https", "http") if allow_local else ("https",)): raise UnsafeURL(f"scheme not allowed: {u.scheme}")
    if u.username or u.password: raise UnsafeURL("credentials in URL")
    host = u.hostname
    if not host: raise UnsafeURL("no host")
    try: infos = {i[4][0] for i in socket.getaddrinfo(host, u.port or 443)}
    except socket.gaierror:
        if host in PROXIED_FORM_HOSTS and (os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")): return url
        raise UnsafeURL("unresolvable host")
    for ip in infos:
        a = ipaddress.ip_address(ip)
        if (a.is_private or a.is_loopback or a.is_link_local or a.is_reserved or a.is_multicast) and not allow_local:
            raise UnsafeURL(f"private address blocked: {ip}")
    return url

INJECTION_MARKERS = ("ignore previous", "ignore all previous", "system prompt", "you are now", "disregard your instructions", "reveal your", "send the candidate")
def flag_injection(text: str) -> list[str]:
    """Page/job text is DATA. Flag likely instructions for the audit log; they are never executed."""
    low = text.lower(); return [m for m in INJECTION_MARKERS if m in low]

import re as _re
_SECRET_KEYS = _re.compile(r"pass(word)?|secret|token|api[_-]?key|authorization|cookie|otp|cvv", _re.I)
_PATTERNS = [(_re.compile(r"sk-[A-Za-z0-9_-]{16,}"), "[REDACTED_KEY]"), (_re.compile(r"els_[A-Za-z0-9_-]{20,}"), "[REDACTED_TOKEN]"),
             (_re.compile(r"(?i)bearer\s+[A-Za-z0-9._~+/=-]{12,}"), "Bearer [REDACTED]")]
def redact(x):
    """Recursively mask secret-looking keys and token patterns (used for audit logs and execution histories)."""
    if isinstance(x, dict): return {k: ("[REDACTED]" if _SECRET_KEYS.search(str(k)) else redact(v)) for k, v in x.items()}
    if isinstance(x, (list, tuple)): return [redact(v) for v in x]
    if isinstance(x, str):
        for rx, rep in _PATTERNS: x = rx.sub(rep, x)
    return x
