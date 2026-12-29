"""Deterministic-first browser application agent with a checkpointed state machine.

Safety properties (all covered by tests):
 * page text is data: mapped fields come only from the user's answer bank, never from page instructions
 * legally significant / sensitive fields are NEVER guessed: they pause the run in `needs_user_input`
 * CAPTCHA / OTP / MFA are detected and the run stops (`blocked_challenge`); nothing is bypassed
 * the final click requires `policy.authorize_submission` to allow; the application is `submitted` only with confirmation text
 * navigation is limited to the target host
"""
from __future__ import annotations
import json, os, re, pathlib
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from . import services as S, policy as P, security, models as M
from .db import session

SIMPLE = [  # (answer-bank key, label regex)
    ("first_name", r"first\s*name|given name"), ("last_name", r"last\s*name|surname|family name"), ("email", r"e-?mail"),
    ("phone", r"phone|mobile"), ("linkedin", r"linkedin"), ("github", r"github"), ("portfolio", r"portfolio|website")]
SENSITIVE = [  # never auto-answered unless the user explicitly stored an approved answer under this key
    ("work_authorisation", r"authori[sz]ed to work|right to work|work authori[sz]ation|eligible to work"),
    ("sponsorship", r"sponsor"), ("salary", r"salary|compensation|pay expectation"), ("notice_period", r"notice period"),
    ("relocation", r"relocat"), ("gender", r"gender|sex\b"), ("ethnicity", r"ethnic|race"), ("disability", r"disabilit"),
    ("veteran", r"veteran"), ("criminal", r"convict|criminal"), ("declaration", r"declare|certify|i agree|consent")]
CHALLENGE = re.compile(r"captcha|verification code|one[- ]time (?:code|password)|two[- ]factor|authenticator|verify your identity|are you a robot", re.I)
CONFIRM = re.compile(r"(thank you for applying|application (?:has been )?(?:submitted|received)|successfully submitted)", re.I)
REF = re.compile(r"(?:reference|confirmation|application)\s*(?:number|no\.?|id|#)?\s*[:#]\s*([A-Z0-9][A-Z0-9-]{3,})", re.I)

class Checkpoint:
    def __init__(self, path): self.path = pathlib.Path(path)
    def save(self, **kw):
        d = self.load(); d.update(kw); self.path.parent.mkdir(parents=True, exist_ok=True); self.path.write_text(json.dumps(d, indent=2, default=str))
    def load(self): return json.loads(self.path.read_text()) if self.path.exists() else {}

def label_of(page, el) -> str:
    return el.evaluate("""e=>{const l=e.labels&&e.labels[0]?e.labels[0].innerText:'';
        return [l,e.getAttribute('aria-label'),e.placeholder,e.name,e.id].filter(Boolean).join(' ')}""")

def norm_label(t: str) -> str: return re.sub(r"[^a-z0-9]+", " ", (t or "").lower()).strip()[:120]

def label_answer(answers: dict, lab: str):
    """Approved `label:` answer for a rendered label. Rendered labels carry extra text (required marks, repeated text,
    field ids such as 'question_123'), so the longest approved label the rendered one starts with wins."""
    n = norm_label(re.sub(r"\bquestion_\d+\b", " ", lab or ""))
    if "label:" + n in answers: return answers["label:" + n]
    best = max((k[6:] for k in answers if k.startswith("label:") and len(k) > 10 and n.startswith(k[6:])), key=len, default=None)
    return answers["label:" + best] if best else None

def pick_combobox(pg, el, val: str) -> bool:
    """Custom dropdowns (role=combobox, e.g. new Greenhouse boards): type, then click the option whose text equals the answer."""
    el.click(); el.fill(str(val)); pg.wait_for_timeout(300)
    opt = pg.get_by_role("option", name=re.compile(rf"^\s*{re.escape(str(val))}\s*$", re.I))
    if opt.count() != 1: el.press("Escape"); return False
    opt.first.click(); return True

def run_application(application_id: int, form_url: str, answers: dict, resume_path: str, *, checkpoint_dir="data/checkpoints",
                    screenshot_dir="data/screenshots", allow_local=False, headless=True, dry_run=False, actor="browser-agent",
                    cover_letter_path: str | None = None) -> dict:
    """dry_run=True fills and validates everything, screenshots the review state and STOPS before the final click (nothing is sent).
    `answers` may hold 'label:<normalised label>' keys for employer-specific questions (exact text approved in the plan)."""
    host = urlparse(form_url).hostname
    security.check_url(form_url, allow_local=allow_local)
    cp = Checkpoint(f"{checkpoint_dir}/app_{application_id}.json"); cp.save(state="init", url=form_url)
    log: list[dict] = []   # execution history; values of sensitive fields are not stored
    filled: dict = {}
    with sync_playwright() as pw:
        exe = os.environ.get('ELSEWHERE_CHROMIUM_PATH'); px = os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy'); b = pw.chromium.launch(headless=headless, **({'executable_path': exe, 'args': ['--no-sandbox']} if exe else {}), **({'proxy': {'server': px}} if px and not allow_local else {})); pg = b.new_page()
        def guard(route):  # block navigation off the target host
            u = urlparse(route.request.url)
            if route.request.is_navigation_request() and u.hostname != host: log.append({"blocked_nav": route.request.url}); return route.abort()
            route.continue_()
        pg.route("**/*", guard)
        pg.goto(form_url); cp.save(state="loaded")
        inj = security.flag_injection(pg.content())
        if inj:
            log.append({"injection_markers_ignored": inj})
            with session() as s: P.audit(s, "browser-agent", "prompt_injection_flagged", application_id=application_id, markers=inj); s.commit()
        for step in range(1, 12):
            if CHALLENGE.search(pg.inner_text("body")):
                cp.save(state="blocked_challenge", step=step); b.close(); return {"state": "blocked_challenge", "log": log}
            missing = []
            for el in pg.locator("input:visible, select:visible, textarea:visible").all():
                try: t = (el.get_attribute("type", timeout=3000) or "text").lower()
                except Exception: continue   # element re-rendered away (custom dropdowns rebuild the DOM); the next step re-scans
                if t in ("hidden", "submit", "button"): continue
                lab = label_of(pg, el); name = el.get_attribute("name") or lab
                if t == "file":
                    is_cl = bool(re.search(r"cover", lab, re.I))
                    if is_cl and not cover_letter_path: continue
                    el.set_input_files(cover_letter_path if is_cl else resume_path); log.append({"upload": name}); filled[name] = "<cover_letter>" if is_cl else "<resume>"; continue
                key = next((k for k, rx in SENSITIVE if re.search(rx, lab, re.I)), None) or next((k for k, rx in SIMPLE if re.search(rx, lab, re.I)), None)
                val = answers.get(key) if key else None
                if val is None: val = label_answer(answers, lab)
                if val is None:
                    required = el.get_attribute("required") is not None or "*" in lab
                    if required: missing.append({"field": lab.strip()[:120], "kind": "sensitive" if key in dict(SENSITIVE) else "unmapped"})
                    continue
                if el.evaluate("e=>e.tagName") == "SELECT": el.select_option(label=str(val))
                elif el.get_attribute("role") == "combobox":
                    if not pick_combobox(pg, el, val): missing.append({"field": lab.strip()[:120], "kind": "option_not_found"}); continue
                else: el.fill(str(val))
                filled[name] = "<redacted>" if key in dict(SENSITIVE) else str(val); log.append({"filled": name})
            req_missing = missing
            if req_missing:
                cp.save(state="needs_user_input", step=step, questions=req_missing); b.close(); return {"state": "needs_user_input", "questions": req_missing, "log": log}
            final = pg.get_by_role("button", name=re.compile(r"submit application|submit$", re.I))
            if final.count() and final.first.is_visible() and dry_run:
                shot = pathlib.Path(screenshot_dir) / f"app_{application_id}_dryrun.png"; shot.parent.mkdir(parents=True, exist_ok=True); pg.screenshot(path=str(shot), full_page=True)
                cp.save(state="dry_run_ready", step=step, screenshot=str(shot)); b.close()
                return {"state": "dry_run_ready", "screenshot": str(shot), "filled": sorted(filled), "log": log}
            if final.count() and final.first.is_visible():
                with session() as s:
                    from . import approvals as AP
                    app_row = s.get(M.Application, application_id)
                    ph = AP.packet_hash(AP.build_packet(s, app_row, form_url=form_url, resume_sha256=AP.file_sha256(resume_path), answers=answers))
                    d = P.authorize_submission(s, application_id, actor, packet_hash=ph, consume=True); s.commit()
                if not d.allowed:
                    cp.save(state="authorisation_denied", reasons=d.reasons); b.close(); return {"state": "authorisation_denied", "reasons": d.reasons, "log": log}
                cp.save(state="submitting", step=step)
                shot = pathlib.Path(screenshot_dir) / f"app_{application_id}_review.png"; shot.parent.mkdir(parents=True, exist_ok=True); pg.screenshot(path=str(shot))
                final.first.click(); pg.wait_for_timeout(600)
                body = pg.inner_text("body"); cshot = pathlib.Path(screenshot_dir) / f"app_{application_id}_confirmation.png"; pg.screenshot(path=str(cshot))
                ok = CONFIRM.search(body); ref = REF.search(body)
                with session() as s:
                    S.record_outcome(s, application_id, confirmation_text=ok.group(0) if ok else None, reference=ref.group(1) if ref else None,
                                     payload={"form_url": form_url, "fields": filled, "history": log}, screenshot=str(cshot), actor=actor); s.commit()
                st = "submitted" if ok else "submission_uncertain"; cp.save(state=st); b.close(); return {"state": st, "reference": ref.group(1) if ref else None, "log": log}
            nxt = pg.get_by_role("button", name=re.compile(r"next|continue|review", re.I))
            if not nxt.count(): break
            nxt.first.click(); pg.wait_for_timeout(200)
        cp.save(state="stuck"); b.close(); return {"state": "stuck", "log": log}
