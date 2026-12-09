import { cookies } from "next/headers";
import { redirect } from "next/navigation";
const BACKEND = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
/** Server-side GET that forwards the user's session cookie. 401 sends the user to /login. */
export async function get<T>(p: string): Promise<{ data?: T; error?: string }> {
  const jar = await cookies(); const c = jar.get("els_session");
  let r: Response;
  try { r = await fetch(BACKEND + p, { cache: "no-store", headers: c ? { cookie: `els_session=${c.value}` } : {} }); }
  catch { return { error: "Backend unreachable. Start it with: elsewhere serve" }; }
  if (r.status === 401) redirect("/login");
  if (!r.ok) return { error: `API ${r.status}` };
  return { data: await r.json() };
}
