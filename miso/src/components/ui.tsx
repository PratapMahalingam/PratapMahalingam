"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { motion, AnimatePresence } from "motion/react";
import type { Evidence } from "@/lib/types";
import { Icon } from "./icons";

export function Glass({ children, className = "", as: As = "div", ...rest }: { children: ReactNode; className?: string; as?: "div" | "section" | "article" | "li" } & React.HTMLAttributes<HTMLElement>) {
  const C = As as "div";
  return <C className={`glass ${className}`} {...rest}>{children}</C>;
}

const LABEL: Record<Evidence, string> = { confirmed: "Confirmed", conditional: "Conditional", unverified: "Unverified", unavailable: "Unavailable", expired: "Expired" };
export function Ev({ s, label, title }: { s: Evidence; label?: string; title?: string }) {
  return <span className={`tag ${s}`} title={title}>{label ? `${label}: ` : ""}{LABEL[s]}</span>;
}

export function PageTitle({ eyebrow, title, sub, right }: { eyebrow?: string; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-4 mb-5 pt-2">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
        <h1 className="serif text-[34px] leading-[1.05] sm:text-[44px]">{title}</h1>
        {sub && <p className="muted text-[15px] mt-2 max-w-[60ch] leading-relaxed">{sub}</p>}
      </div>
      {right}
    </header>
  );
}

export function Empty({ icon = "Compass", title, body, action }: { icon?: string; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="glass p-8 text-center grid place-items-center gap-3">
      <div className="size-12 rounded-2xl grid place-items-center" style={{ background: "color-mix(in oklab, var(--mint) 16%, transparent)", color: "var(--mint)" }}><Icon name={icon} size={22} /></div>
      <h3 className="text-[17px] font-bold">{title}</h3>
      {body && <p className="muted text-sm max-w-[44ch] leading-relaxed">{body}</p>}
      {action}
    </div>
  );
}

export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])');
        if (!f.length) return; const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    const t = setTimeout(() => ref.current?.querySelector<HTMLElement>("input,textarea,select,button")?.focus(), 60);
    const prevOverflow = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); clearTimeout(t); document.body.style.overflow = prevOverflow; prev?.focus?.(); };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="sheet-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div ref={ref} role="dialog" aria-modal="true" aria-label={title} className="sheet glass glass-strong" style={wide ? { width: "min(820px,100vw)" } : undefined} initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 34 }}>
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-[19px] font-bold">{title}</h2>
              <button className="btn btn-icon btn-sm" onClick={onClose} aria-label="Close"><Icon name="X" /></button>
            </div>
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

export function Confirm({ open, title, body, confirmLabel = "Delete", onConfirm, onClose }: { open: boolean; title: string; body: ReactNode; confirmLabel?: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <p className="muted text-[15px] leading-relaxed mb-5">{body}</p>
      <div className="flex gap-2 justify-end"><button className="btn" onClick={onClose}>Keep it</button><button className="btn btn-danger" onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</button></div>
    </Sheet>
  );
}

export function Skeleton({ h = 120, className = "" }: { h?: number; className?: string }) { return <div className={`skeleton ${className}`} style={{ height: h }} aria-hidden />; }

export function Stat({ label, value, sub, onClick, href }: { label: string; value: ReactNode; sub?: ReactNode; onClick?: () => void; href?: string }) {
  const inner = (<><div className="eyebrow">{label}</div><div className="serif text-[40px] leading-none mt-2">{value}</div>{sub && <div className="muted text-[12.5px] mt-1.5">{sub}</div>}</>);
  if (href) return <a href={href} className="glass tap p-4 block">{inner}</a>;
  if (onClick) return <button onClick={onClick} className="glass tap p-4 text-left w-full">{inner}</button>;
  return <div className="glass p-4">{inner}</div>;
}

export function Meter({ value, label }: { value: number; label: string }) {
  return <div className="ring" style={{ ["--p" as string]: value }} role="img" aria-label={`${label} ${value} out of 100`}><span>{value}</span></div>;
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { v: T; label: string }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex p-1 rounded-2xl glass" style={{ borderRadius: 18 }}>
      {options.map((o) => (
        <button key={o.v} role="tab" aria-selected={value === o.v} onClick={() => onChange(o.v)} className="px-3.5 min-h-9 text-[13px] font-bold rounded-[14px] relative" style={{ color: value === o.v ? "var(--ink)" : "var(--muted)", background: value === o.v ? "color-mix(in oklab, var(--mint) 22%, transparent)" : "transparent" }}>{o.label}</button>
      ))}
    </div>
  );
}
