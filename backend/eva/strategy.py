"""EVA Strategy: the owner's priority industries as a transparent keyword taxonomy, used to tag every opportunity and to rank career value."""
from __future__ import annotations
import re

INDUSTRIES = [  # (id, label, priority 1..14, keyword regex)
 ("tech_infra_intel", "Strategic technology & infrastructure intelligence", 1, r"infrastructure intelligence|technology intelligence|strategic intelligence|critical infrastructure|digital infrastructure"),
 ("ai_compute_finops", "AI compute economics & FinOps", 2, r"finops|cloud cost|compute (?:economics|cost|capacity)|gpu|ai infrastructure|cloud economics"),
 ("data_centres", "Data centre economics", 3, r"data ?cent(?:er|re)s?|colocation|hyperscale"),
 ("subsea_cables", "Submarine cable intelligence", 4, r"submarine cable|subsea cable|undersea cable|subsea"),
 ("telecom", "Telecommunications infrastructure", 5, r"telecom|telecommunication|fibre|fiber network|5g|spectrum|network infrastructure"),
 ("space_economy", "Space economy & satellite risk", 6, r"space economy|satellite|space industry|orbital|launch services|earth observation"),
 ("space_debris", "Space debris economics & policy", 7, r"space debris|space sustainability|space situational awareness|orbital debris"),
 ("semiconductors", "Semiconductor market intelligence", 8, r"semiconductor|chip(?:s|maker)?\b|foundry|wafer"),
 ("critical_minerals", "Critical minerals & resource intelligence", 9, r"critical minerals?|lithium|rare earth|cobalt|mining|commodit"),
 ("energy_economics", "Energy economics", 10, r"energy economics|energy market|power market|electricity market|energy transition|renewable"),
 ("battery_trading", "Battery storage & trading", 11, r"battery storage|energy storage|bess\b|power trading|energy trading"),
 ("maritime_autonomy", "Autonomous maritime economics", 12, r"maritime|shipping|autonomous vessel|port economics|offshore"),
 ("tech_geopolitics", "Technology geopolitics", 13, r"geopolitic|export control|tech(?:nology)? policy|economic security|supply chain resilience"),
 ("cyber_risk", "Cyber risk economics", 14, r"cyber ?risk|cyber ?security economics|cyber insurance|data breach|cybercrime|information security risk"),
]
ADJACENT = [("fintech_risk", "Fintech, payments & fraud risk", r"fraud|payments?|fintech|credit risk|aml\b|anti-money"),
            ("ai_evaluation", "AI evaluation & governance", r"ai evaluation|model evaluation|ai governance|responsible ai|ai safety|llm evaluation"),
            ("market_intel", "Market & competitive intelligence", r"market intelligence|competitive intelligence|market research|industry analys")]

def tag(text: str) -> list[str]:
    t = (text or "").lower()
    return [i for i, _, _, rx in INDUSTRIES if re.search(rx, t)] + [i for i, _, rx in ADJACENT if re.search(rx, t)]

def strategic_value(tags: list[str]) -> float:
    """0..1: highest-priority matching industry dominates; adjacent fields count modestly."""
    pr = {i: p for i, _, p, _ in INDUSTRIES}
    best = max([1 - (pr[t] - 1) / 14 for t in tags if t in pr] or [0.0])
    adj = 0.35 if any(t in {a for a, _, _ in ADJACENT} for t in tags) else 0.0
    return round(max(best, adj), 3)

def label(tag_id: str) -> str:
    for i, l, *_ in INDUSTRIES:
        if i == tag_id: return l
    for i, l, _ in ADJACENT:
        if i == tag_id: return l
    return tag_id
