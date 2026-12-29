"""Notifications: deduplicated, prioritised, evidence-carrying. Channels:
 * claude_push  - written to an outbox the daily Claude run delivers with PushNotification (works today, no credentials)
 * telegram     - TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID (awaiting credentials)
 * email        - SMTP_HOST/SMTP_USER/SMTP_PASSWORD/EVA_EMAIL_TO (awaiting credentials)
At most MAX_PUSH urgent/high items are pushed per run; everything else waits for the daily digest."""
from __future__ import annotations
import datetime as dt, json, os
from sqlalchemy import select
from . import models as E, config as C

PRIORITY = {"urgent": 0, "high": 1, "normal": 2, "low": 3}
MAX_PUSH = 3

def notify(s, key: str, priority: str, category: str, title: str, body: str, link: str | None = None, evidence: list | None = None) -> E.Notification | None:
    """Idempotent: the same event key never notifies twice."""
    if s.scalar(select(E.Notification.id).where(E.Notification.key == key)): return None
    n = E.Notification(key=key, priority=priority, category=category, title=title[:290], body=body, link=link if (link or "").startswith("https://") else None, evidence=evidence or [])
    s.add(n); s.flush(); return n

def pending(s, channel: str):
    return [n for n in s.scalars(select(E.Notification).order_by(E.Notification.created_at)) if channel not in (n.delivered or {})]

def _mark(n, channel, value): d = dict(n.delivered or {}); d[channel] = value; n.delivered = d

def push_outbox(s, now: dt.datetime | None = None) -> list[dict]:
    """Urgent/high items for Claude push, most important first, capped; the rest are marked for the digest."""
    now = now or dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)
    items = sorted(pending(s, "claude_push"), key=lambda n: (PRIORITY[n.priority], n.created_at))
    out = []
    for n in items:
        if n.priority in ("urgent", "high") and len(out) < MAX_PUSH:
            out.append({"id": n.id, "message": f"EVA: {n.title}"[:190], "link": n.link}); _mark(n, "claude_push", now.isoformat())
        else: _mark(n, "claude_push", "digest")
    (C.home() / "push_outbox.json").write_text(json.dumps(out, indent=1))
    return out

def send_telegram(s, http=None) -> dict:
    tok, chat = os.environ.get("TELEGRAM_BOT_TOKEN"), os.environ.get("TELEGRAM_CHAT_ID")
    if not tok or not chat: return {"channel": "telegram", "status": "awaiting_credentials"}
    import httpx; http = http or httpx; sent = 0
    for n in pending(s, "telegram"):
        if n.priority not in ("urgent", "high"): _mark(n, "telegram", "digest"); continue
        r = http.post(f"https://api.telegram.org/bot{tok}/sendMessage", json={"chat_id": chat, "text": f"{n.title}\n\n{n.body}" + (f"\n{n.link}" if n.link else ""), "disable_web_page_preview": True}, timeout=20)
        ok = getattr(r, "status_code", 0) == 200; _mark(n, "telegram", "sent" if ok else f"error {getattr(r, 'status_code', '?')}"); sent += ok
    return {"channel": "telegram", "status": "ok", "sent": sent}

def send_email_digest(text: str, subject: str) -> dict:
    host, user, pw, to = (os.environ.get(k) for k in ("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "EVA_EMAIL_TO"))
    if not all((host, user, pw, to)): return {"channel": "email", "status": "awaiting_credentials"}
    import smtplib, ssl
    from email.message import EmailMessage
    m = EmailMessage(); m["From"] = user; m["To"] = to; m["Subject"] = subject; m.set_content(text)
    with smtplib.SMTP_SSL(host, int(os.environ.get("SMTP_PORT", "465")), context=ssl.create_default_context()) as c: c.login(user, pw); c.send_message(m)
    return {"channel": "email", "status": "sent"}
