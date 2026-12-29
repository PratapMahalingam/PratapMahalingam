import datetime as dt
from elsewhere import inbox as IB, models as M, services as S
from tests.test_pipeline import _mk

def eml(subject, body, frm="recruiting@acme.test", mid="<1@x>", reply=None, refs=None):
    h = f"From: Recruiter <{frm}>\nTo: me@example.test\nSubject: {subject}\nMessage-ID: {mid}\nDate: Tue, 09 Dec 2026 10:00:00 +0000\n"
    if reply: h += f"In-Reply-To: {reply}\n"
    if refs: h += f"References: {refs}\n"
    return h + "\n" + body

def _app(s, state="submitted", key="12345abc", co="Acme", title="Graduate Analyst"):
    cand = S.seed_candidate(s); j = _mk(s, "Visa sponsorship is available.", key=key, co=co, title=title); S.run_matching(s, cand)
    a = S.create_application(s, cand, j); a.state = state; s.commit(); return a

def test_classification():
    assert IB.classify("Interview invitation", "We would like to schedule a call")[0] == "interview"
    assert IB.classify("Your application", "Unfortunately we will not be moving forward")[0] == "rejection"
    assert IB.classify("Offer", "We are pleased to offer you the role")[0] == "offer"
    assert IB.classify("Thanks", "Thank you for applying. We have received your application")[0] == "confirmation"
    assert IB.classify("Hi", "Just a note about the office")[0] == "other"
    assert IB.classify("Update", "Unfortunately, but we would like to invite you to an interview")[1] is False     # mixed: not confident

def test_company_match_moves_stage_and_drafts(s):
    a = _app(s); m = IB.ingest(s, eml("Interview with Acme", "Hi, we'd like to invite you to an interview. Please share your availability.")); s.commit()
    assert m.application_id == a.id and m.match_basis == "company_unique" and m.confident and a.state == "interviewing"
    assert "[YOUR AVAILABILITY]" in m.draft_reply and "Graduate Analyst" in m.draft_reply

def test_idempotent_and_thread_matching(s):
    a = _app(s); IB.ingest(s, eml("Interview with Acme", "interview please", mid="<a@x>")); IB.ingest(s, eml("Interview with Acme", "interview please", mid="<a@x>")); s.commit()
    assert s.query(M.EmailMessage).count() == 1
    r = IB.ingest(s, eml("Re: Interview", "Great, the interview works", frm="someone@gmail.test", mid="<b@x>", reply="<a@x>")); assert r.match_basis == "thread" and r.application_id == a.id

def test_vacancy_id_matching_and_two_apps_same_company(s):
    a1 = _app(s, key="REQ99887", title="Graduate Analyst"); cand = S.seed_candidate(s); j2 = _mk(s, "Visa sponsorship is available.", key="REQ11223", co="Acme", title="Graduate Associate")
    S.run_matching(s, cand); a2 = S.create_application(s, cand, j2); a2.state = "submitted"; s.commit()
    m = IB.ingest(s, eml("About REQ11223", "unfortunately we will not be moving forward")); assert m.application_id == a2.id and m.match_basis == "job_id" and a2.state == "rejected" and a1.state == "submitted"
    amb = IB.ingest(s, eml("Update", "Thanks from the Acme team: interview invitation", mid="<z@x>")); assert amb.application_id is None and not amb.confident     # ambiguous -> no auto move

def test_stages_only_move_forward(s):
    a = _app(s, state="offer"); IB.ingest(s, eml("Update", "Unfortunately we will not be moving forward")); assert a.state == "offer"
    b = _app(s, state="rejected", key="other777", co="Beta", title="X Graduate"); IB.ingest(s, eml("Beta offer", "We are pleased to offer you the role at Beta", frm="hr@beta.test", mid="<o@x>")); assert b.state == "offer"
    c = _app(s, state="interviewing", key="zzzzz99", co="Gamma", title="G Graduate"); IB.ingest(s, eml("Gamma", "Thank you for applying to Gamma", frm="hr@gamma.test", mid="<g@x>")); assert c.state == "interviewing"

def test_confirmation_email_resolves_uncertain_with_receipt(s):
    a = _app(s, state="submission_uncertain"); IB.ingest(s, eml("We received your application", "Thank you for applying to Acme")); s.commit()
    assert a.state == "submitted" and s.query(M.Receipt).filter_by(application_id=a.id).count() == 1

def test_unrelated_mail_changes_nothing(s):
    a = _app(s); m = IB.ingest(s, eml("Newsletter", "Our weekly digest", frm="news@other.test")); assert m.application_id is None and a.state == "submitted"

def test_follow_up_due(s):
    a = _app(s); a.updated_at = M.now() - dt.timedelta(days=20); s.commit()
    assert IB.follow_ups_due(s)[0]["application_id"] == a.id
    IB.ingest(s, eml("Interview", "schedule a call")); a.updated_at = M.now() - dt.timedelta(days=20); s.commit(); assert IB.follow_ups_due(s) == []
