import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Application, Opportunity, Reminder, Settings, SourceHealth, VaultDoc } from "./types";

interface MisoDB extends DBSchema {
  opps: { key: string; value: Opportunity; indexes: { companyKey: string; status: string } };
  apps: { key: string; value: Application; indexes: { oppId: string; stage: string } };
  docs: { key: string; value: VaultDoc };
  reminders: { key: string; value: Reminder };
  health: { key: string; value: SourceHealth };
  kv: { key: string; value: unknown };
}

export const DB_NAME = "miso";
export const DB_VERSION = 2;

/** Ordered migrations. Never edit a shipped migration; append a new one and bump DB_VERSION. */
const MIGRATIONS: Record<number, (db: IDBPDatabase<MisoDB>, tx: import("idb").IDBPTransaction<MisoDB, any, "versionchange">) => void | Promise<void>> = {  
  1: (db) => {
    const opps = db.createObjectStore("opps", { keyPath: "id" });
    opps.createIndex("companyKey", "companyKey");
    opps.createIndex("status", "status");
    const apps = db.createObjectStore("apps", { keyPath: "id" });
    apps.createIndex("oppId", "oppId");
    apps.createIndex("stage", "stage");
    db.createObjectStore("docs", { keyPath: "id" });
    db.createObjectStore("reminders", { keyPath: "id" });
    db.createObjectStore("kv");
  },
  2: (db) => { db.createObjectStore("health", { keyPath: "id" }); },
};

let dbp: Promise<IDBPDatabase<MisoDB>> | null = null;
export function getDb() {
  if (typeof indexedDB === "undefined") throw new Error("IndexedDB is not available in this browser");
  dbp ??= openDB<MisoDB>(DB_NAME, DB_VERSION, {
    async upgrade(db, oldV, newV, tx) {
      for (let v = oldV + 1; v <= (newV ?? DB_VERSION); v++) await MIGRATIONS[v]?.(db, tx);
    },
    blocked() { console.warn("MISO database upgrade blocked by another open tab"); },
    terminated() { dbp = null; },
  });
  return dbp;
}

export async function getAll<S extends "opps" | "apps" | "docs" | "reminders" | "health">(store: S) {
  return (await getDb()).getAll(store);
}
export async function putMany<S extends "opps" | "apps" | "docs" | "reminders" | "health">(store: S, values: MisoDB[S]["value"][]) {
  const db = await getDb();
  const tx = db.transaction(store, "readwrite");
  await Promise.all([...values.map((v) => tx.store.put(v as never)), tx.done]);
}
export async function put<S extends "opps" | "apps" | "docs" | "reminders" | "health">(store: S, value: MisoDB[S]["value"]) {
  return (await getDb()).put(store, value as never);
}
export async function del<S extends "opps" | "apps" | "docs" | "reminders" | "health">(store: S, key: string) {
  return (await getDb()).delete(store, key);
}
export async function kvGet<T>(key: string): Promise<T | undefined> { return (await (await getDb()).get("kv", key)) as T | undefined; }
export async function kvSet(key: string, value: unknown) { await (await getDb()).put("kv", value, key); }

/** Optimistic concurrency: only writes if the stored rev still equals `expectedRev`. */
export async function putAppGuarded(app: Application, expectedRev: number): Promise<{ ok: boolean; current?: Application }> {
  const db = await getDb();
  const tx = db.transaction("apps", "readwrite");
  const cur = await tx.store.get(app.id);
  if (cur && cur.rev !== expectedRev) { await tx.done; return { ok: false, current: cur }; }
  await tx.store.put({ ...app, rev: expectedRev + 1 });
  await tx.done;
  return { ok: true };
}

export async function wipeAll() {
  const db = await getDb();
  const names = ["opps", "apps", "docs", "reminders", "health", "kv"] as const;
  const tx = db.transaction([...names], "readwrite");
  await Promise.all([...names.map((n) => tx.objectStore(n).clear()), tx.done]);
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "system", tanglish: false, voiceMode: "device", rate: 0.95, pitch: 1.0, volume: 1.0,
  captions: true, autoSpeak: true, miniMiso: true, sources: [], hideIneligible: true, ieltsDate: "2024-07",
};
