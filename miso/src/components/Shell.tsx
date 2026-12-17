"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { StoreProvider, useStore } from "@/lib/store";
import { MisoProvider, useMiso } from "./MisoProvider";
import { Miso } from "./Miso";
import { Icon } from "./icons";

const NAV = [
  { href: "/", label: "Home", icon: "Home", match: (p: string) => p === "/" },
  { href: "/discover", label: "Discover", icon: "Compass", match: (p: string) => /^\/(discover|job|fifo|compare|programmes)/.test(p) },
  { href: "/miso", label: "Miso", icon: "Cat", match: (p: string) => p.startsWith("/miso") },
  { href: "/applications", label: "Applications", icon: "KanbanSquare", match: (p: string) => p.startsWith("/applications") },
  { href: "/profile", label: "Profile", icon: "User", match: (p: string) => /^\/(profile|vault|skills|eligibility|interview|sources)/.test(p) },
];

function Dock() {
  const path = usePathname();
  return (
    <nav className="dock glass glass-strong" aria-label="Main">
      {NAV.map((n) => (
        <Link key={n.href} href={n.href} aria-current={n.match(path) ? "page" : undefined}>
          <Icon name={n.icon} size={21} /><span>{n.label}</span>
        </Link>
      ))}
    </nav>
  );
}

function Toasts() {
  const { toasts, dismissToast } = useStore();
  return (
    <div className="toastwrap" aria-live="polite" role="status">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} layout initial={{ opacity: 0, y: 24, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.97 }} transition={{ type: "spring", stiffness: 420, damping: 32 }} className="toast glass glass-strong" style={t.tone === "warn" ? { borderColor: "var(--warn)" } : t.tone === "err" ? { borderColor: "var(--danger)" } : undefined}>
            <span className="flex-1">{t.text}</span>
            {t.undo && <button className="btn btn-sm" onClick={() => { t.undo!(); dismissToast(t.id); }}><Icon name="Undo2" size={14} />Undo</button>}
            <button aria-label="Dismiss" onClick={() => dismissToast(t.id)} className="muted"><Icon name="X" size={16} /></button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function MiniMiso() {
  const path = usePathname();
  const router = useRouter();
  const m = useMiso();
  const { settings, updateSettings } = useStore();
  if (path.startsWith("/miso")) return null;
  const mini = settings.miniMiso;
  return (
    <div className="fixed z-40 right-3 lg:right-6" style={{ bottom: "calc(92px + env(safe-area-inset-bottom))" }}>
      <AnimatePresence mode="wait" initial={false}>
        {mini ? (
          <motion.button key="min" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 26 }} className="glass glass-strong size-14 rounded-full grid place-items-center overflow-hidden" style={{ borderRadius: 999 }} aria-label="Open Miso companion" onClick={() => void updateSettings({ miniMiso: false })}>
            <Miso mood={m.mood} size={54} follow={false} label="Miso (minimised)" />
          </motion.button>
        ) : (
          <motion.div key="full" initial={{ scale: 0.8, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.8, opacity: 0, y: 20 }} transition={{ type: "spring", stiffness: 380, damping: 28 }} className="flex flex-col items-end gap-2">
            <AnimatePresence>
              {m.caption && (m.speaking || m.listening) && (
                <motion.div key={m.caption} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="glass glass-strong p-3 text-[13.5px] leading-snug max-w-[240px]" style={{ borderRadius: 18 }} aria-live="polite">{m.listening ? (m.interim || "Listening…") : m.caption}</motion.div>
              )}
            </AnimatePresence>
            <div className="glass glass-strong flex items-center gap-1 pr-1.5" style={{ borderRadius: 30 }}>
              <button aria-label="Tap Miso" onClick={() => m.tapMiso()} className="-ml-1 -my-2"><Miso mood={m.mood} size={84} /></button>
              <button className="btn btn-icon btn-sm" aria-label={m.listening ? "Stop listening" : "Talk to Miso"} aria-pressed={m.listening} onClick={m.toggleListen}><Icon name="Mic" size={16} /></button>
              <button className="btn btn-icon btn-sm" aria-label="Open Miso" onClick={() => router.push("/miso")}><Icon name="Maximize2" size={15} /></button>
              <button className="btn btn-icon btn-sm" aria-label="Minimise Miso" onClick={() => void updateSettings({ miniMiso: true })}><Icon name="Minimize2" size={15} /></button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Banner() {
  const [online, setOnline] = useState(true);
  const { refreshing } = useStore();
  useEffect(() => { setOnline(navigator.onLine); const a = () => setOnline(true), b = () => setOnline(false); window.addEventListener("online", a); window.addEventListener("offline", b); return () => { window.removeEventListener("online", a); window.removeEventListener("offline", b); }; }, []);
  if (online && !refreshing) return null;
  return (
    <div className="fixed top-2 left-1/2 -translate-x-1/2 z-[60] glass glass-strong px-4 py-2 text-[12.5px] font-semibold flex items-center gap-2" style={{ borderRadius: 99, marginTop: "env(safe-area-inset-top)" }} role="status">
      {!online ? <><Icon name="WifiOff" size={14} /> Offline: saved roles and your data still work</> : <><Icon name="RefreshCw" size={14} className="animate-spin" /> Checking employer feeds… {refreshing!.done}/{refreshing!.total}</>}
    </div>
  );
}

function Inner({ children }: { children: ReactNode }) {
  const { ready } = useStore();
  useEffect(() => { if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {}); }, []);
  return (
    <>
      <div className="ocean" aria-hidden><i /><i /><i /><i /></div>
      <a href="#main" className="sr-only focus:not-sr-only" style={{ position: "fixed", zIndex: 99, top: 8, left: 8 }}>Skip to content</a>
      <Banner />
      <main id="main" className="page">
        {ready ? children : <div className="grid gap-3 pt-10"><div className="skeleton" style={{ height: 80 }} /><div className="skeleton" style={{ height: 200 }} /><div className="skeleton" style={{ height: 140 }} /></div>}
      </main>
      <Dock />
      <MiniMiso />
      <Toasts />
    </>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return <StoreProvider><MisoProvider><Inner>{children}</Inner></MisoProvider></StoreProvider>;
}
