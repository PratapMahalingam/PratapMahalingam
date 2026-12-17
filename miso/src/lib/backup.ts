import type { Application, Opportunity, Reminder, Settings, VaultDoc } from "./types";

export const BACKUP_VERSION = 1;
export interface Backup { app: "miso"; version: number; exportedAt: string; opps: Opportunity[]; apps: Application[]; reminders: Reminder[]; docs: Omit<VaultDoc, "blob">[]; settings: Omit<Settings, "accessToken"> }

export function makeBackup(d: { opps: Opportunity[]; apps: Application[]; reminders: Reminder[]; docs: VaultDoc[]; settings: Settings }): Backup {
  const { accessToken: _t, ...settings } = d.settings;  
  return { app: "miso", version: BACKUP_VERSION, exportedAt: new Date().toISOString(), opps: d.opps, apps: d.apps, reminders: d.reminders, docs: d.docs.map(({ blob: _b, ...r }) => r), settings };  
}

export function parseBackup(text: string): Backup {
  let j: unknown;
  try { j = JSON.parse(text); } catch { throw new Error("That file isn't valid JSON."); }
  const b = j as Partial<Backup>;
  if (!b || b.app !== "miso" || typeof b.version !== "number") throw new Error("This doesn't look like a MISO backup.");
  if (b.version > BACKUP_VERSION) throw new Error("This backup was made by a newer MISO. Update the app first.");
  for (const k of ["opps", "apps", "reminders", "docs"] as const) if (!Array.isArray(b[k])) throw new Error(`Backup is missing "${k}".`);
  return b as Backup;
}

/** Idempotent merge: ids already present are kept unless the incoming copy is newer. Importing twice changes nothing. */
export function mergeById<T extends { id: string }>(existing: T[], incoming: T[], stamp: (t: T) => string): { merged: T[]; added: number; updated: number } {
  const map = new Map(existing.map((e) => [e.id, e]));
  let added = 0, updated = 0;
  for (const inc of incoming) {
    const cur = map.get(inc.id);
    if (!cur) { map.set(inc.id, inc); added++; }
    else if (stamp(inc) > stamp(cur)) { map.set(inc.id, inc); updated++; }
  }
  return { merged: [...map.values()], added, updated };
}

const csvCell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // neutralise spreadsheet formulas first, then quote
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  return [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\r\n");
}
