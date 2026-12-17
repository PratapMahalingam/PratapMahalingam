import { describe, expect, it } from "vitest";
import { detectSponsorship, extractDeadline, extractRotation, extractSalary, isUnpaid, detectFlights } from "@/lib/parse";
import { buildOpportunity } from "@/lib/enrich";
import { evaluate } from "@/lib/match";
import { fifoEarnings, rotationDays } from "@/lib/fifo";
import { findDuplicate, manualApplication, moveStage } from "@/lib/apps";
import { mergeById, toCsv } from "@/lib/backup";
import { respond } from "@/lib/brain";
import { guessGeo } from "@/lib/geo";
import { STAGES } from "@/lib/types";
import { htmlToText, safeUrl } from "@/lib/text";

const job = (title: string, body: string, loc = "Dubai, United Arab Emirates") =>
  buildOpportunity({ externalId: title, title, company: "Acme", locationText: loc, descriptionHtml: `<p>${body}</p>`, applyUrl: "https://acme.example/jobs/1" }, { type: "greenhouse", id: "greenhouse:acme" }, "2026-12-17T00:00:00Z");

describe("sponsorship is never assumed", () => {
  it("unstated stays unverified", () => expect(detectSponsorship("Join our team in Dubai.").status).toBe("unverified"));
  it("detects an offer", () => expect(detectSponsorship("We offer visa sponsorship for this role.").status).toBe("confirmed"));
  it("detects a refusal", () => expect(detectSponsorship("Unable to sponsor visas. You must have the right to work in the UK.").status).toBe("unavailable"));
  it("a licence alone is not sponsorship", () => expect(detectSponsorship("We are a licensed sponsor employer.").status).not.toBe("confirmed"));
});

describe("flights and salary", () => {
  it("flights not stated means unverified", () => expect(detectFlights("Rotation 28 days on, 28 off.").status).toBe("unverified"));
  it("parses an explicit salary range", () => { const s = extractSalary("Salary: £35,000 - £45,000 per year"); expect(s.status).not.toBe("unverified"); });
  it("no salary stays unverified", () => expect(extractSalary("Competitive salary").status).toBe("unverified"));
});

describe("deadline and rotation", () => {
  it("reads an unambiguous deadline", () => expect(extractDeadline("Applications close on 15 January 2027.").date).toMatch(/^2027-01-15/));
  it("ignores ambiguous numeric dates", () => expect(extractDeadline("Closing 03/04/2027").date).toBeUndefined());
  it("reads a 28/28 rotation", () => { const r = extractRotation("Working a 28 days on / 28 days off rotation"); expect(r?.onDays).toBe(28); expect(r?.offDays).toBe(28); });
  it("no rotation when none is stated", () => expect(extractRotation("Monday to Friday office role")).toBeUndefined());
});

describe("unpaid roles are filtered", () => {
  it("flags unpaid internships", () => expect(isUnpaid("Marketing Intern", "This is an unpaid internship.")).toBe(true));
  it("does not flag paid roles", () => expect(isUnpaid("Data Analyst", "Competitive salary and benefits.")).toBe(false));
});

describe("matching and classification", () => {
  it("a senior role is not an excellent match for a new graduate", () => {
    const m = evaluate(job("Senior Data Analyst", "Requires 8+ years of experience in SQL and Python."));
    expect(m.classification).not.toBe("Excellent match");
  });
  it("work-rights requirement outside India fails eligibility regardless of score", () => {
    const m = evaluate(job("Data Analyst", "Python SQL Power BI Excel. You must have the right to work in the UK. We cannot sponsor visas.", "London, United Kingdom"));
    expect(m.eligibility).toBe("ineligible");
    expect(m.classification).toBe("Currently ineligible");
  });
  it("unknown sponsorship is uncertain, never eligible by assumption", () => {
    const m = evaluate(job("Data Analyst", "Python SQL Power BI Excel. Graduate role.", "Berlin, Germany"));
    expect(m.eligibility).not.toBe("eligible");
  });
  it("score is within 0..100 and weights sum to 100", async () => {
    const { WEIGHTS } = await import("@/lib/match");
    expect(Object.values(WEIGHTS).reduce((a: number, b: number) => a + b, 0)).toBe(100);
    const m = evaluate(job("Business Analyst", "SQL Excel"));
    expect(m.score).toBeGreaterThanOrEqual(0); expect(m.score).toBeLessThanOrEqual(100);
  });
});

describe("FIFO calculator never assumes off-days are paid", () => {
  it("28/28 at 100/day = 14 days worked a month-ish, off-days unpaid", () => {
    const r = fifoEarnings({ onDays: 28, offDays: 28, dayRate: 100 });
    expect(r.cyclesPerYear).toBeCloseTo(6.52, 2);
    expect(r.grossPerCycle).toBe(2800);
    expect(r.notes.join(" ")).toMatch(/unpaid/);
  });
  it("off-day pay only counted when entered", () => expect(fifoEarnings({ onDays: 14, offDays: 14, dayRate: 100, offDayRate: 50 }).grossPerCycle).toBe(2100));
  it("flights are not deducted unless the user says they pay", () => {
    const base = { onDays: 14, offDays: 14, dayRate: 100, flightCostPerCycle: 500 };
    expect(fifoEarnings({ ...base, employerPaysFlights: "unknown" }).flightsPerYear).toBe(0);
    expect(fifoEarnings({ ...base, employerPaysFlights: true }).flightsPerYear).toBe(0);
    expect(fifoEarnings({ ...base, employerPaysFlights: false }).flightsPerYear).toBeGreaterThan(0);
  });
  it("handles zero input", () => expect(fifoEarnings({ onDays: 0, offDays: 0, dayRate: 100 }).grossPerYear).toBe(0));
  it("rotation calendar alternates", () => { const d = rotationDays(new Date(2026, 0, 1), 2, 3, 10); expect(d.map((x) => (x.on ? 1 : 0)).join("")).toBe("1100011000"); });
});

describe("applications", () => {
  it("blocks duplicates by company+title", () => {
    const a = manualApplication("Data Analyst", "Acme Ltd");
    expect(findDuplicate([a], { title: "data analyst", company: "ACME" })).toBeTruthy();
    expect(findDuplicate([a], { title: "Risk Analyst", company: "Acme" })).toBeFalsy();
  });
  it("moving stages records history and sets appliedAt only on Applied", () => {
    const a = manualApplication("X", "Y");
    const b = moveStage(a, "Shortlisted"); expect(b.appliedAt).toBeUndefined();
    const c = moveStage(b, "Applied"); expect(c.appliedAt).toBeTruthy(); expect(c.history.length).toBe(3);
  });
  it("has 12 stages", () => expect(STAGES.length).toBe(12));
});

describe("backup helpers", () => {
  it("import is idempotent", () => {
    const e = [{ id: "a", t: "1" }]; const inc = [{ id: "a", t: "1" }, { id: "b", t: "1" }];
    const once = mergeById(e, inc, (x) => x.t); const twice = mergeById(once.merged, inc, (x) => x.t);
    expect(once.added).toBe(1); expect(twice.added).toBe(0); expect(twice.merged.length).toBe(2);
  });
  it("CSV neutralises formula injection and quotes commas", () => {
    const csv = toCsv([{ a: "=HYPERLINK(\"x\")", b: "x,y" }]);
    expect(csv).toContain("\"'=HYPERLINK"); expect(csv).toContain('"x,y"');
  });
});

describe("text safety", () => {
  it("strips scripts and markup from job text", () => expect(htmlToText("<p>Hi</p><script>alert(1)</script>")).not.toMatch(/script|alert/));
  it("rejects javascript: links", () => { expect(safeUrl("javascript:alert(1)")).toBeUndefined(); expect(safeUrl("https://a.example/x")).toBe("https://a.example/x"); });
  it("geo guess maps Dubai", () => expect(guessGeo("Dubai").country).toBe("United Arab Emirates"));
});

describe("Miso commands", () => {
  const ctx = { opps: [], apps: [], matches: new Map(), docs: [], reminders: [], settings: { tanglish: false } } as never;
  it("handles stop locally", () => expect(respond("stop", ctx).effects.some((e) => e.type === "stop")).toBe(true));
  it("does not invent jobs when none are stored", () => { const r = respond("What should I apply to today?", ctx); expect(r.text.length).toBeGreaterThan(5); expect(r.oppIds ?? []).toEqual([]); });
});

describe("industry detection uses word boundaries", () => {
  it("'support' and 'report' do not trigger maritime", async () => {
    const { detectIndustries } = await import("@/lib/industries");
    expect(detectIndustries("You will support the team and report weekly to the import manager.")).toEqual([]);
  });
  it("real maritime wording still matches", async () => {
    const { detectIndustries } = await import("@/lib/industries");
    expect(detectIndustries("Analyse dry bulk vessel movements")).toContain("maritime");
  });
  it("short keywords need a whole word", async () => {
    const { detectIndustries } = await import("@/lib/industries");
    expect(detectIndustries("a gpu cluster")).toContain("ai-compute");
    expect(detectIndustries("gpus and bessemer steel")).not.toContain("battery-storage");
  });
});

describe("nationality wording is a warning to verify, not an automatic failure", () => {
  it("is uncertain, never a hard fail", () => {
    const o = job("Analyst", "Open to nationals of EU member states only. Python SQL.", "Brussels, Belgium");
    const c = evaluate(o).checks.find((x) => x.key === "nationality");
    if (c) expect(c.result).toBe("uncertain");
  });
});

describe("sponsorship regressions found in live data", () => {
  const t = "Right to Work Requirements: AlphaSights does not guarantee automatic sponsorship for individuals who currently or in the future require a work visa. Visa sponsorship decisions depend on operational factors. All candidates must have valid US work authorization before the start date.";
  it("'does not guarantee sponsorship' is never confirmed", () => expect(detectSponsorship(t).status).not.toBe("confirmed"));
  it("a bare 'visa sponsorship' mention is not confirmation", () => expect(detectSponsorship("Visa sponsorship decisions depend on the business.").status).not.toBe("confirmed"));
  it("explicit 'Visa sponsorship: Yes' is confirmed", () => expect(detectSponsorship("Benefits. Visa sponsorship: Yes").status).toBe("confirmed"));
  it("'visa sponsorship is not available' is unavailable", () => expect(detectSponsorship("Visa sponsorship is not available for this role.").status).toBe("unavailable"));
});
