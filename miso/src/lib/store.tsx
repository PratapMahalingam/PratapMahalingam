"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as db from "./db";
import { DEFAULT_SETTINGS } from "./db";
import type { Application, MatchResult, Opportunity, Reminder, Settings, SourceConfig, SourceHealth, Stage, VaultDoc } from "./types";
import { evaluate, rankKey } from "./match";
import { skillEvidenceMap } from "./cv";
import { buildTracked } from "./seed";
import { findDuplicate, manualApplication, moveStage, newApplication, uid } from "./apps";
import { mergeOpportunity } from "./enrich";
import { makeBackup, mergeById, parseBackup, toCsv } from "./backup";
import sourcesJson from "@/data/sources.json";
import { normaliseCompany } from "./text";
import { detectIndustries, primaryIndustry } from "./industries";

export interface Toast { id: number; text: string; undo?: () => void; tone?: "ok" | "warn" | "err" }

interface Store {
  ready: boolean;
  opps: Opportunity[]; apps: Application[]; docs: VaultDoc[]; reminders: Reminder[]; settings: Settings; health: Record<string, SourceHealth>;
  matches: Map<string, MatchResult>;
  oppById: (id?: string) => Opportunity | undefined;
  refreshing: { done: number; total: number } | null;
  toasts: Toast[]; dismissToast: (id: number) => void; toast: (text: string, o?: Partial<Toast>) => void;
  updateSettings: (p: Partial<Settings>) => Promise<void>;
  toggleSaved: (id: string) => Promise<void>; toggleArchived: (id: string) => Promise<void>; toggleCompare: (id: string) => Promise<void>; setNotes: (id: string, notes: string) => Promise<void>; setProgramme: (id: string, key: string, value: string) => Promise<void>;
  addManualOpp: (o: { title: string; company: string; location?: string; url?: string; description?: string; deadline?: string }) => Promise<Opportunity>;
  trackOpp: (oppId: string, stage?: Stage) => Promise<Application | null>;
  addManualApp: (title: string, company: string, stage?: Stage) => Promise<Application | null>;
  moveApp: (id: string, to: Stage, note?: string) => Promise<void>;
  patchApp: (id: string, patch: Partial<Application>) => Promise<boolean>;
  removeApp: (id: string) => Promise<void>;
  addReminder: (r: Omit<Reminder, "id" | "done">) => Promise<void>; toggleReminder: (id: string) => Promise<void>; removeReminder: (id: string) => Promise<void>;
  addDocs: (d: VaultDoc[]) => Promise<void>; removeDoc: (id: string) => Promise<void>; patchDoc: (id: string, p: Partial<VaultDoc>) => Promise<void>;
  refresh: (opts?: { silent?: boolean }) => Promise<{ added: number; closed: number; failed: number }>;
  addSource: (s: Omit<SourceConfig, "id" | "enabled" | "custom">) => Promise<void>; toggleSource: (id: string) => Promise<void>; removeSource: (id: string) => Promise<void>;
  exportJson: () => void; exportCsv: (what: "applications" | "opportunities") => void; importJson: (file: File) => Promise<string>; wipe: () => Promise<void>;
  checkLinks: (ids: string[]) => Promise<void>;
}
const Ctx = createContext<Store | null>(null);
export const useStore = () => { const c = useContext(Ctx); if (!c) throw new Error("StoreProvider missing"); return c; };

export const DEFAULT_SOURCES: SourceConfig[] = (sourcesJson.sources as { id: string; type: SourceConfig["type"]; token: string; company: string }[]).map((s) => ({ id: s.id, type: s.type, token: s.token, company: s.company, enabled: true }));
const STALE_MS = 6 * 3600_000;

function download(name: string, mime: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [opps, setOpps] = useState<Opportunity[]>([]);
  const [apps, setApps] = useState<Application[]>([]);
  const [docs, setDocs] = useState<VaultDoc[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [health, setHealth] = useState<Record<string, SourceHealth>>({});
  const [refreshing, setRefreshing] = useState<Store["refreshing"]>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const tid = useRef(0);
  const oppsRef = useRef(opps); oppsRef.current = opps;
  const appsRef = useRef(apps); appsRef.current = apps;
  const settingsRef = useRef(settings); settingsRef.current = settings;
  const refreshingRef = useRef(false);
  const bc = useRef<BroadcastChannel | null>(null);

  const toast = useCallback((text: string, o: Partial<Toast> = {}) => {
    const id = ++tid.current;
    setToasts((t) => [...t.slice(-2), { id, text, tone: "ok", ...o }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), o.undo ? 7000 : 4000);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const loadAll = useCallback(async () => {
    const [o, a, d, r, h, s, v] = await Promise.all([db.getAll("opps"), db.getAll("apps"), db.getAll("docs"), db.getAll("reminders"), db.getAll("health"), db.kvGet<Settings>("settings"), db.kvGet<boolean>("seeded")]);
    let opps0 = o, apps0 = a;
    let st: Settings = { ...DEFAULT_SETTINGS, ...(s ?? {}) };
    if (!st.sources?.length) st = { ...st, sources: DEFAULT_SOURCES };
    if (!v) {
      const seed = buildTracked();
      await db.putMany("opps", seed.opps); await db.putMany("apps", seed.apps); await db.kvSet("seeded", true);
      opps0 = [...o, ...seed.opps]; apps0 = [...a, ...seed.apps];
    }
    const now = new Date().toISOString();
    const sessionMark = typeof sessionStorage !== "undefined" ? sessionStorage.getItem("miso-session") : "1";
    if (!sessionMark) { st = { ...st, prevVisit: st.lastVisit ?? undefined, lastVisit: now }; try { sessionStorage.setItem("miso-session", "1"); } catch {} }
    await db.kvSet("settings", st);
    setOpps(opps0); setApps(apps0); setDocs(d); setReminders(r); setSettings(st);
    setHealth(Object.fromEntries(h.map((x) => [x.id, x])));
  }, []);

  useEffect(() => {
    let alive = true;
    loadAll().then(() => alive && setReady(true)).catch((e) => { console.error(e); setReady(true); });
    try { bc.current = new BroadcastChannel("miso-sync"); bc.current.onmessage = () => loadAll(); } catch {}
    return () => { alive = false; bc.current?.close(); };
  }, [loadAll]);

  const notify = () => { try { bc.current?.postMessage(1); } catch {} };

  // theme
  useEffect(() => {
    const el = document.documentElement;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => { const t = settings.theme === "system" ? (mq.matches ? "light" : "dark") : settings.theme; el.dataset.theme = t; try { localStorage.setItem("miso-theme", JSON.stringify(settings.theme === "system" ? null : settings.theme)); } catch {} document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "light" ? "#eaf3f7" : "#071521"); };
    apply(); mq.addEventListener("change", apply); return () => mq.removeEventListener("change", apply);
  }, [settings.theme]);

  const skillEv = useMemo(() => skillEvidenceMap(docs), [docs]);
  const matches = useMemo(() => { const m = new Map<string, MatchResult>(); for (const o of opps) m.set(o.id, evaluate(o, { docs, skillEvidence: skillEv })); return m; }, [opps, docs, skillEv]);
  const oppById = useCallback((id?: string) => (id ? opps.find((o) => o.id === id) : undefined), [opps]);

  const persistSettings = async (next: Settings) => { setSettings(next); await db.kvSet("settings", next); notify(); };
  const updateSettings: Store["updateSettings"] = async (p) => persistSettings({ ...settingsRef.current, ...p });

  const patchOpp = async (id: string, fn: (o: Opportunity) => Opportunity) => {
    const cur = oppsRef.current.find((o) => o.id === id); if (!cur) return;
    const next = fn(cur); setOpps((l) => l.map((o) => (o.id === id ? next : o))); await db.put("opps", next); notify();
  };
  const toggleSaved = async (id: string) => { const was = oppsRef.current.find((o) => o.id === id)?.saved; await patchOpp(id, (o) => ({ ...o, saved: !o.saved })); toast(was ? "Removed from saved" : "Saved", { undo: () => void patchOpp(id, (o) => ({ ...o, saved: !!was })) }); };
  const toggleArchived = async (id: string) => { const was = oppsRef.current.find((o) => o.id === id)?.archived; await patchOpp(id, (o) => ({ ...o, archived: !o.archived })); toast(was ? "Restored" : "Archived", { undo: () => void patchOpp(id, (o) => ({ ...o, archived: !!was })) }); };
  const toggleCompare = async (id: string) => { const n = oppsRef.current.filter((o) => o.compare && o.id !== id).length; const on = !oppsRef.current.find((o) => o.id === id)?.compare; if (on && n >= 3) { toast("Compare holds up to 3 roles. Remove one first.", { tone: "warn" }); return; } await patchOpp(id, (o) => ({ ...o, compare: on })); };
  const setNotes = async (id: string, notes: string) => patchOpp(id, (o) => ({ ...o, notes }));
  const setProgramme = async (id: string, key: string, value: string) => patchOpp(id, (o) => ({ ...o, programme: { ...(o.programme ?? {}), [key]: value } }));

  const addManualOpp: Store["addManualOpp"] = async (m) => {
    const now = new Date().toISOString();
    const id = `manual#${uid("o")}`;
    const text = `${m.title}\n${m.description ?? ""}`;
    const { buildOpportunity } = await import("./enrich");
    const o = buildOpportunity({ externalId: id, title: m.title.trim(), company: m.company.trim(), locationText: m.location ?? "", descriptionHtml: (m.description ?? "").replace(/</g, "&lt;"), applyUrl: m.url, deadlineIso: m.deadline || undefined }, { type: "manual", id: "manual" }, now);
    o.id = id; o.origin = "manual"; o.saved = true; o.industries = detectIndustries(text); o.industry = primaryIndustry(text); o.boardSize = undefined; o.category = o.category.filter((c) => c !== "hidden");
    setOpps((l) => [o, ...l]); await db.put("opps", o); notify(); toast("Added to your opportunities"); return o;
  };

  const trackOpp: Store["trackOpp"] = async (oppId, stage = "Discovered") => {
    const o = oppsRef.current.find((x) => x.id === oppId); if (!o) return null;
    const dup = findDuplicate(appsRef.current, { oppId, title: o.title, company: o.company });
    if (dup) { toast(`Already tracking this role (${dup.stage}).`, { tone: "warn" }); return dup; }
    const a = newApplication(o, stage);
    setApps((l) => [a, ...l]); await db.put("apps", a); notify();
    toast(`Tracking “${o.title}”`, { undo: () => void removeAppNow(a.id) }); return a;
  };
  const addManualApp: Store["addManualApp"] = async (title, company, stage = "Discovered") => {
    if (!title.trim() || !company.trim()) { toast("Add both a role title and a company.", { tone: "warn" }); return null; }
    const dup = findDuplicate(appsRef.current, { title, company });
    if (dup) { toast(`You already track ${dup.title} at ${dup.company}.`, { tone: "warn" }); return null; }
    const a = manualApplication(title, company, stage); setApps((l) => [a, ...l]); await db.put("apps", a); notify(); toast("Application added"); return a;
  };
  const writeApp = async (next: Application, prev: Application): Promise<boolean> => {
    const r = await db.putAppGuarded(next, prev.rev);
    if (!r.ok) { if (r.current) setApps((l) => l.map((a) => (a.id === next.id ? r.current! : a))); toast("This application changed in another tab. Reloaded the latest copy; try again.", { tone: "warn" }); return false; }
    const saved = { ...next, rev: prev.rev + 1 }; setApps((l) => l.map((a) => (a.id === next.id ? saved : a))); notify(); return true;
  };
  const moveApp: Store["moveApp"] = async (id, to, note) => {
    const prev = appsRef.current.find((a) => a.id === id); if (!prev || prev.stage === to) return;
    const ok = await writeApp(moveStage(prev, to, note), prev);
    if (ok) toast(`Moved to ${to}`, { undo: () => { const cur = appsRef.current.find((a) => a.id === id); if (cur) void writeApp(moveStage(cur, prev.stage, "Undo"), cur); } });
  };
  const patchApp: Store["patchApp"] = async (id, patch) => { const prev = appsRef.current.find((a) => a.id === id); if (!prev) return false; return writeApp({ ...prev, ...patch, updatedAt: new Date().toISOString() }, prev); };
  const removeAppNow = async (id: string) => { setApps((l) => l.filter((a) => a.id !== id)); await db.del("apps", id); notify(); };
  const removeApp: Store["removeApp"] = async (id) => { const prev = appsRef.current.find((a) => a.id === id); await removeAppNow(id); if (prev) toast("Application deleted", { undo: () => { setApps((l) => [prev, ...l]); void db.put("apps", prev); } }); };

  const addReminder: Store["addReminder"] = async (r) => { const x: Reminder = { id: uid("rem"), done: false, ...r }; setReminders((l) => [...l, x]); await db.put("reminders", x); notify(); toast("Reminder added"); };
  const toggleReminder: Store["toggleReminder"] = async (id) => { const cur = reminders.find((r) => r.id === id); if (!cur) return; const n = { ...cur, done: !cur.done }; setReminders((l) => l.map((r) => (r.id === id ? n : r))); await db.put("reminders", n); notify(); };
  const removeReminder: Store["removeReminder"] = async (id) => { setReminders((l) => l.filter((r) => r.id !== id)); await db.del("reminders", id); notify(); };

  const addDocs: Store["addDocs"] = async (d) => { setDocs((l) => [...d, ...l]); await db.putMany("docs", d); notify(); };
  const removeDoc: Store["removeDoc"] = async (id) => { setDocs((l) => l.filter((d) => d.id !== id)); await db.del("docs", id); notify(); };
  const patchDoc: Store["patchDoc"] = async (id, p) => { const cur = docs.find((d) => d.id === id); if (!cur) return; const n = { ...cur, ...p }; setDocs((l) => l.map((d) => (d.id === id ? n : d))); await db.put("docs", n); notify(); };

  const refresh: Store["refresh"] = async ({ silent } = {}) => {
    if (refreshingRef.current) return { added: 0, closed: 0, failed: 0 };
    refreshingRef.current = true;
    const srcs = settingsRef.current.sources.filter((s) => s.enabled);
    const batches: SourceConfig[][] = []; for (let i = 0; i < srcs.length; i += 6) batches.push(srcs.slice(i, i + 6));
    setRefreshing({ done: 0, total: srcs.length });
    let added = 0, closed = 0, failed = 0, done = 0;
    const known = new Map(oppsRef.current.map((o) => [o.id, o]));
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (settingsRef.current.accessToken) headers["x-miso-token"] = settingsRef.current.accessToken;
    try {
      for (const batch of batches) {
        let res: Response;
        try { res = await fetch("/api/discover", { method: "POST", headers, body: JSON.stringify({ sources: batch.map(({ id, type, token, company }) => ({ id, type, token, company })), relevantOnly: true }) }); }
        catch { failed += batch.length; const nowS = new Date().toISOString(); const hs = batch.map<SourceHealth>((s) => ({ id: s.id, ok: false, status: "error", message: "Offline or server unreachable", lastAttempt: nowS, lastSuccess: undefined })); await persistHealth(hs, true); done += batch.length; setRefreshing({ done, total: srcs.length }); continue; }
        if (!res.ok) { const msg = res.status === 401 ? "Access token required (Profile → Settings)" : res.status === 429 ? "Rate limited; try again in a minute" : `Server returned ${res.status}`; failed += batch.length; await persistHealth(batch.map((s) => ({ id: s.id, ok: false, status: res.status === 429 ? "rate-limited" : "error", message: msg, lastAttempt: new Date().toISOString() } as SourceHealth)), true); done += batch.length; setRefreshing({ done, total: srcs.length }); if (res.status === 401 || res.status === 429) break; continue; }
        const data = (await res.json()) as { fetchedAt: string; results: { id: string; health: SourceHealth; jobs: Opportunity[]; boardSize: number }[] };
        const upserts: Opportunity[] = [];
        for (const r of data.results) {
          if (!r.health.ok) failed++;
          else {
            const seen = new Set(r.jobs.map((j) => j.id));
            for (const j of r.jobs) { const prev = known.get(j.id); if (!prev) added++; const m = mergeOpportunity(prev, j); known.set(j.id, m); upserts.push(m); }
            for (const [id, o] of known) if (o.sourceId === r.id && o.origin === "live" && !seen.has(id) && o.status !== "closed") { const c = { ...o, status: "closed" as const, missingSince: data.fetchedAt }; known.set(id, c); upserts.push(c); closed++; }
          }
          const prevH = (await db.getAll("health")).find((h) => h.id === r.id);
          await persistHealth([{ ...r.health, lastSuccess: r.health.ok ? r.health.lastSuccess : prevH?.lastSuccess }], false);
        }
        if (upserts.length) await db.putMany("opps", upserts);
        setOpps([...known.values()]);
        done += batch.length; setRefreshing({ done, total: srcs.length });
      }
      const when = new Date().toISOString();
      await persistSettings({ ...settingsRef.current, lastRefresh: when });
      if (!silent) toast(added ? `Found ${added} new role${added > 1 ? "s" : ""}` : failed ? "Refreshed with some sources unavailable" : "Everything is up to date", { tone: failed ? "warn" : "ok" });
    } finally { refreshingRef.current = false; setRefreshing(null); notify(); }
    return { added, closed, failed };
  };
  const persistHealth = async (hs: SourceHealth[], merge: boolean) => {
    const cur = await db.getAll("health");
    const out = hs.map((h) => (merge ? { ...cur.find((c) => c.id === h.id), ...h, lastSuccess: cur.find((c) => c.id === h.id)?.lastSuccess } : h));
    await db.putMany("health", out as SourceHealth[]);
    setHealth((m) => ({ ...m, ...Object.fromEntries(out.map((h) => [h.id, h as SourceHealth])) }));
  };

  // auto refresh when stale and online
  useEffect(() => {
    if (!ready) return;
    const last = settings.lastRefresh ? +new Date(settings.lastRefresh) : 0;
    if (navigator.onLine && Date.now() - last > STALE_MS && settings.sources.some((s) => s.enabled)) void refresh({ silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const addSource: Store["addSource"] = async (s) => {
    const id = `${s.type}:${s.token}`;
    if (settingsRef.current.sources.some((x) => x.id === id)) { toast("That source is already connected.", { tone: "warn" }); return; }
    await persistSettings({ ...settingsRef.current, sources: [...settingsRef.current.sources, { ...s, id, enabled: true, custom: true }] }); toast("Source added. Refresh to pull its jobs.");
  };
  const toggleSource: Store["toggleSource"] = async (id) => persistSettings({ ...settingsRef.current, sources: settingsRef.current.sources.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)) });
  const removeSource: Store["removeSource"] = async (id) => persistSettings({ ...settingsRef.current, sources: settingsRef.current.sources.filter((s) => s.id !== id) });

  const exportJson = () => { const b = makeBackup({ opps: oppsRef.current, apps: appsRef.current, reminders, docs, settings: settingsRef.current }); download(`miso-backup-${new Date().toISOString().slice(0, 10)}.json`, "application/json", JSON.stringify(b, null, 1)); toast("Backup downloaded"); };
  const exportCsv: Store["exportCsv"] = (what) => {
    const rows = what === "applications"
      ? appsRef.current.map((a) => ({ company: a.company, title: a.title, stage: a.stage, applied_at: a.appliedAt ?? "", interview_at: a.interviewAt ?? "", follow_up_at: a.followUpAt ?? "", cv: a.cvVersion ?? "", notes: a.notes.replace(/\s+/g, " ") }))
      : oppsRef.current.map((o) => ({ company: o.company, title: o.title, country: o.country ?? "", city: o.city ?? "", sponsorship: o.sponsorship.status, deadline: o.deadline ?? "", status: o.status, saved: !!o.saved, url: o.applyUrl ?? "", last_verified: o.lastVerified ?? "" }));
    download(`miso-${what}-${new Date().toISOString().slice(0, 10)}.csv`, "text/csv", toCsv(rows)); toast("CSV downloaded");
  };
  const importJson: Store["importJson"] = async (file) => {
    if (file.size > 60 * 1024 * 1024) throw new Error("Backup file is too large.");
    const b = parseBackup(await file.text());
    const mo = mergeById(oppsRef.current, b.opps, (o) => o.lastVerified ?? o.firstSeen);
    const ma = mergeById(appsRef.current, b.apps, (a) => a.updatedAt);
    const mr = mergeById(reminders, b.reminders, (r) => r.at);
    const md = mergeById(docs, b.docs as VaultDoc[], (d) => d.addedAt);
    await Promise.all([db.putMany("opps", mo.merged), db.putMany("apps", ma.merged), db.putMany("reminders", mr.merged), db.putMany("docs", md.merged)]);
    setOpps(mo.merged); setApps(ma.merged); setReminders(mr.merged); setDocs(md.merged); notify();
    return `Imported ${mo.added + ma.added + mr.added + md.added} new and updated ${mo.updated + ma.updated} records. Importing the same file again changes nothing.`;
  };
  const wipe = async () => { await db.wipeAll(); setOpps([]); setApps([]); setDocs([]); setReminders([]); setHealth({}); setSettings(DEFAULT_SETTINGS); await db.kvSet("seeded", true); notify(); toast("All local data deleted"); };

  const checkLinks: Store["checkLinks"] = async (ids) => {
    const targets = oppsRef.current.filter((o) => ids.includes(o.id) && o.applyUrl);
    if (!targets.length) return;
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (settingsRef.current.accessToken) headers["x-miso-token"] = settingsRef.current.accessToken;
    const res = await fetch("/api/linkcheck", { method: "POST", headers, body: JSON.stringify({ urls: targets.map((t) => t.applyUrl!).slice(0, 25) }) });
    if (!res.ok) { toast("Link check unavailable right now.", { tone: "warn" }); return; }
    const j = (await res.json()) as { checkedAt: string; results: { url: string; state: string }[] };
    const up: Opportunity[] = [];
    for (const r of j.results) { const o = targets.find((t) => t.applyUrl === r.url); if (!o) continue; if (r.state === "gone") up.push({ ...o, status: "closed", lastVerified: j.checkedAt }); else if (r.state === "live") up.push({ ...o, lastVerified: j.checkedAt }); }
    if (up.length) { await db.putMany("opps", up); setOpps((l) => l.map((o) => up.find((u) => u.id === o.id) ?? o)); }
    toast(`${j.results.filter((r) => r.state === "live").length} live, ${j.results.filter((r) => r.state === "gone").length} gone, ${j.results.filter((r) => !["live", "gone"].includes(r.state)).length} could not be checked`);
  };

  const value: Store = { ready, opps, apps, docs, reminders, settings, health, matches, oppById, refreshing, toasts, dismissToast, toast, updateSettings, toggleSaved, toggleArchived, toggleCompare, setNotes, setProgramme, addManualOpp, trackOpp, addManualApp, moveApp, patchApp, removeApp, addReminder, toggleReminder, removeReminder, addDocs, removeDoc, patchDoc, refresh, addSource, toggleSource, removeSource, exportJson, exportCsv, importJson, wipe, checkLinks };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export { rankKey, normaliseCompany };
