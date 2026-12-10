import pytest
from elsewhere import visa as V, matching as M

U = "https://x.example/job"
POSITIVE = {V.SPONSORSHIP_CONFIRMED, V.WORK_PERMIT_CONFIRMED}

def test_sponsorship_plus_existing_right_to_work_is_not_confirmed():
    r = V.classify("We offer visa sponsorship for eligible candidates. Applicants must have the existing right to work in the UK.", U)
    assert r.visa_class == V.CONFLICT
    assert r.evidence and any(e.kind == "sponsorship_positive" for e in r.evidence)
    assert any(e.kind == "authorisation_mention_also_present" for e in r.evidence)

@pytest.mark.parametrize("text", [
    "Work permit assistance is not available.",
    "Sponsorship is not possible.",
    "We are not currently sponsoring visas.",
    "Candidates must work without sponsoring a visa.",
    "Experience in immigration services is an advantage.",
    "We give visa gift cards to every new starter.",
])
def test_negated_or_irrelevant_not_positive(text):
    assert V.classify(text, U).visa_class not in POSITIVE

def test_genuine_positives_still_work():
    assert V.classify("We offer visa sponsorship for eligible candidates.", U).visa_class == V.SPONSORSHIP_CONFIRMED
    assert V.classify("We provide work permit assistance to new joiners.", U).visa_class == V.WORK_PERMIT_CONFIRMED

def _title_fails(title):
    job = {"title": title, "description": "", "country": "UK"}
    r = M.evaluate(job, V.classify("", U).to_dict(), {})
    return any("internship" in f.lower() for f in r["gate_failures"])

def test_international_not_flagged_as_intern():
    assert not _title_fails("International Business Analyst")

@pytest.mark.parametrize("t", ["Data Intern", "Summer Internship - Analytics", "Interns Programme"])
def test_real_intern_still_excluded(t):
    assert _title_fails(t)
