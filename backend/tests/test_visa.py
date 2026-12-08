from elsewhere.visa import *
U = "https://example.test/job/1"
def c(t, note=None): return classify(t, U, note)

def test_explicit_sponsorship():
    r = c("We offer visa sponsorship for eligible candidates. Join our team.")
    assert r.visa_class == SPONSORSHIP_CONFIRMED and r.evidence[0].source_url == U
    assert "visa sponsorship" in r.evidence[0].quote.lower()

def test_negations_win():
    for t in ["We are unable to sponsor work visas for this role.", "No visa sponsorship is available.",
              "Visa sponsorship is not available for this position.", "We will not sponsor employment visas.",
              "Candidates must not require sponsorship now or in the future."]:
        assert c(t).visa_class == SPONSORSHIP_UNAVAILABLE, t

def test_relocation_does_not_imply_visa():
    r = c("We provide a generous relocation package for the right candidate.")
    assert r.relocation_class == RELOC_CONFIRMED and r.visa_class == UNKNOWN
    assert r.label == "relocation_only_visa_unknown"

def test_visa_and_relocation_both():
    r = c("Visa sponsorship is available. Relocation assistance is provided.")
    assert r.label == "visa_and_relocation_confirmed"

def test_right_to_work_required():
    r = c("You must have the right to work in the United Kingdom.")
    assert r.visa_class == LOCAL_AUTH_REQUIRED

def test_company_level_only_is_unconfirmed():
    r = c("Build great software.", note="Company sponsors some roles (careers FAQ)")
    assert r.visa_class == GENERAL_UNCONFIRMED and r.confidence < 0.5

def test_advertised_internationally_is_not_eligibility():
    assert c("We are a global company with offices in 12 countries.").visa_class == UNKNOWN

def test_screening_question_is_not_evidence():
    assert c("Will you now or in the future require visa sponsorship?").visa_class == UNKNOWN

def test_conflict():
    r = c("Visa sponsorship is available for some roles. We cannot sponsor visas for this team.")
    assert r.visa_class == CONFLICT

def test_work_permit_assistance():
    assert c("We will assist you with your work permit application.").visa_class == WORK_PERMIT_CONFIRMED

def test_intl_remote():
    assert c("This is a fully remote role; you can work from any country.").visa_class == INTL_REMOTE

def test_relocation_negative():
    assert c("No relocation assistance is offered.").relocation_class == RELOC_UNAVAILABLE

def test_willing_to_relocate_not_evidence():
    assert c("Candidates should be willing to relocate to Berlin.").relocation_class == RELOC_NONE

def test_marketing_text_is_not_intl_remote():
    for t in ["MongoDB's globally distributed data platform helps organizations.", "We believe you can do your best work from anywhere.",
              "ClickHouse is a globally distributed company and remote-friendly."]:
        assert c(t).visa_class == UNKNOWN, t
