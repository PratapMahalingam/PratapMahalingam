export const API = process.env.NEXT_PUBLIC_API ?? "http://127.0.0.1:8000";
export async function get<T>(p: string): Promise<{ data?: T; error?: string }> {
  try { const r = await fetch(API + p, { cache: "no-store" }); if (!r.ok) return { error: `API ${r.status}` }; return { data: await r.json() }; }
  catch { return { error: "Backend unreachable. Start it with: elsewhere serve" }; }
}
