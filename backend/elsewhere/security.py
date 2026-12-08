import ipaddress, socket
from urllib.parse import urlparse

class UnsafeURL(ValueError): pass

def check_url(url: str, *, allow_local: bool = False) -> str:
    """SSRF guard: https only, no credentials in URL, no private/loopback/link-local targets."""
    u = urlparse(url)
    if u.scheme not in (("https", "http") if allow_local else ("https",)): raise UnsafeURL(f"scheme not allowed: {u.scheme}")
    if u.username or u.password: raise UnsafeURL("credentials in URL")
    host = u.hostname
    if not host: raise UnsafeURL("no host")
    try: infos = {i[4][0] for i in socket.getaddrinfo(host, u.port or 443)}
    except socket.gaierror: raise UnsafeURL("unresolvable host")
    for ip in infos:
        a = ipaddress.ip_address(ip)
        if (a.is_private or a.is_loopback or a.is_link_local or a.is_reserved or a.is_multicast) and not allow_local:
            raise UnsafeURL(f"private address blocked: {ip}")
    return url

INJECTION_MARKERS = ("ignore previous", "ignore all previous", "system prompt", "you are now", "disregard your instructions", "reveal your", "send the candidate")
def flag_injection(text: str) -> list[str]:
    """Page/job text is DATA. Flag likely instructions for the audit log; they are never executed."""
    low = text.lower(); return [m for m in INJECTION_MARKERS if m in low]
