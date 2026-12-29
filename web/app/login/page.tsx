"use client";
import { useState } from "react";
import { call } from "../client";
export default function Login() {
  const [email, setEmail] = useState(""), [pw, setPw] = useState(""), [first, setFirst] = useState(false), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await call("POST", first ? "/api/auth/setup" : "/api/auth/login", { email, password: pw });
    if (!r.ok) { setErr(r.error ?? "Failed"); setBusy(false); return; }
    if (first) { const l = await call("POST", "/api/auth/login", { email, password: pw }); if (!l.ok) { setErr(l.error ?? "Failed"); setBusy(false); return; } }
    location.href = "/";
  }
  return (<form onSubmit={go} className="card" style={{ maxWidth: 380, margin: "40px auto" }} aria-labelledby="t">
    <h1 id="t">{first ? "Create owner account" : "Sign in"}</h1>
    <label>Email<input type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} /></label>
    <label>Password<input type="password" required minLength={first ? 12 : 1} autoComplete={first ? "new-password" : "current-password"} value={pw} onChange={e => setPw(e.target.value)} /></label>
    {err && <p className="bad" role="alert">{err}</p>}
    <button disabled={busy} type="submit">{first ? "Create account" : "Sign in"}</button>{" "}
    <button type="button" onClick={() => setFirst(!first)}>{first ? "I already have an account" : "First-time setup"}</button>
    <p className="mut" style={{ fontSize: 12 }}>Local, single-owner app. Setup only works while no account exists.</p>
  </form>);
}
