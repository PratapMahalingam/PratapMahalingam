"use client";
import { useEffect, useId, useRef } from "react";
import { speech } from "@/lib/speech";

export type MisoMood = "idle" | "sleeping" | "listening" | "speaking" | "thinking" | "searching" | "excited" | "happy" | "curious" | "concerned" | "celebrating" | "waving";

interface Pose { earOut: number; earUp: number; eyeOpen: number; smile: number; tilt: number; bob: number; bobSpeed: number; tail: number; hop: number; happyEyes: number; sleepEyes: number; lookX: number; lookY: number; brow: number; scan: number; blush: number }
const base: Pose = { earOut: 0, earUp: 0, eyeOpen: 1, smile: 0.35, tilt: 0, bob: 5, bobSpeed: 1.3, tail: 1, hop: 0, happyEyes: 0, sleepEyes: 0, lookX: 0, lookY: 0, brow: 0, scan: 0, blush: 0.45 };
const POSES: Record<MisoMood, Partial<Pose>> = {
  idle: {},
  sleeping: { sleepEyes: 1, eyeOpen: 0, bob: 2.5, bobSpeed: 0.6, tail: 0.15, earOut: 8, smile: 0.2, tilt: 6, blush: 0.6 },
  listening: { earUp: 1, eyeOpen: 1.08, tilt: -4, smile: 0.1, bob: 3 },
  speaking: { smile: 0.5, bob: 4.5, bobSpeed: 1.8, earUp: 0.2 },
  thinking: { lookX: 0.9, lookY: -0.8, tilt: 8, smile: 0, eyeOpen: 0.92, earUp: 0.4 },
  searching: { scan: 1, eyeOpen: 1.05, earUp: 0.7, smile: 0.2, bobSpeed: 2.2 },
  excited: { eyeOpen: 1.12, smile: 0.95, bob: 8, bobSpeed: 3.2, tail: 2.6, earUp: 1, hop: 0.5, blush: 0.8 },
  happy: { happyEyes: 1, smile: 0.9, tail: 1.8, bob: 6, blush: 0.85 },
  curious: { tilt: -9, earUp: 1, eyeOpen: 1.1, smile: 0.1, lookX: 0.4, lookY: -0.2 },
  concerned: { earOut: 14, brow: 1, smile: -0.7, eyeOpen: 0.95, bob: 3, tail: 0.3, blush: 0.2 },
  celebrating: { happyEyes: 1, smile: 1, hop: 1, bob: 9, bobSpeed: 3.6, tail: 3, earUp: 1, blush: 1 },
  waving: { happyEyes: 0.6, smile: 0.9, tail: 2, earUp: 0.5 },
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function Miso({ mood = "idle", size = 220, onTap, className = "", label = "Miso, your career companion", follow = true }: { mood?: MisoMood; size?: number; onTap?: () => void; className?: string; label?: string; follow?: boolean }) {
  const uid = useId().replace(/:/g, "");
  const svg = useRef<SVGSVGElement>(null);
  const R = useRef<Record<string, SVGElement | null>>({});
  const set = (k: string) => (el: SVGElement | null) => { R.current[k] = el; };
  const moodRef = useRef(mood); moodRef.current = mood;
  const cur = useRef<Pose>({ ...base });
  const look = useRef({ x: 0, y: 0, tx: 0, ty: 0, until: 0 });
  const tap = useRef(0);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0; let last = performance.now(); let nextBlink = last + 1800; let blinkStart = -1; let doubleBlink = false;
    let nextTwitch = last + 3500; let twitchEar: "L" | "R" = "L"; let twitchStart = -1;
    const onMove = (e: PointerEvent) => { if (!follow || !svg.current) return; const r = svg.current.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height * 0.45; look.current.tx = clamp((e.clientX - cx) / (window.innerWidth * 0.35), -1, 1); look.current.ty = clamp((e.clientY - cy) / (window.innerHeight * 0.35), -1, 1); look.current.until = performance.now() + 3500; };
    const onTarget = (e: Event) => { const d = (e as CustomEvent<{ x: number; y: number }>).detail; if (!svg.current) return; const r = svg.current.getBoundingClientRect(); look.current.tx = clamp((d.x - (r.left + r.width / 2)) / (window.innerWidth * 0.3), -1, 1); look.current.ty = clamp((d.y - (r.top + r.height * 0.45)) / (window.innerHeight * 0.3), -1, 1); look.current.until = performance.now() + 2800; };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("miso-look", onTarget);
    const setA = (k: string, attr: string, v: string | number) => R.current[k]?.setAttribute(attr, String(v));

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; const t = now / 1000;
      const m = moodRef.current; const target = { ...base, ...POSES[m] }; const p = cur.current; const k = 1 - Math.pow(0.0015, dt);
      (Object.keys(target) as (keyof Pose)[]).forEach((key) => { p[key] = lerp(p[key], target[key], k); });
      const motion = reduce ? 0.15 : 1;
      // look
      if (now > look.current.until) { look.current.tx = 0; look.current.ty = 0; }
      const scan = p.scan * Math.sin(t * 2.4);
      const lx = clamp(look.current.tx + p.lookX + scan * 0.9, -1.2, 1.2), ly = clamp(look.current.ty + p.lookY, -1.2, 1.2);
      look.current.x = lerp(look.current.x, lx, 0.14); look.current.y = lerp(look.current.y, ly, 0.14);
      // blink
      let blink = 0;
      if (!reduce && p.sleepEyes < 0.5) {
        if (blinkStart < 0 && now > nextBlink) { blinkStart = now; doubleBlink = Math.random() < 0.18; }
        if (blinkStart >= 0) { const x = (now - blinkStart) / 150; blink = x < 1 ? Math.sin(x * Math.PI) : 0; if (x >= 1) { blinkStart = -1; nextBlink = now + (doubleBlink ? 160 : 2400 + Math.random() * 3200); doubleBlink = false; } }
      }
      // ear twitch
      let tw = 0;
      if (!reduce) { if (twitchStart < 0 && now > nextTwitch) { twitchStart = now; twitchEar = Math.random() < 0.5 ? "L" : "R"; } if (twitchStart >= 0) { const x = (now - twitchStart) / 260; tw = x < 1 ? Math.sin(x * Math.PI * 3) * (1 - x) : 0; if (x >= 1) { twitchStart = -1; nextTwitch = now + 3000 + Math.random() * 4500; } } }
      // tap squish
      const tapAge = (now - tap.current) / 1000; const sq = tapAge < 0.6 ? Math.sin(tapAge * 18) * Math.exp(-tapAge * 6) : 0;
      // body motion
      const bob = Math.sin(t * p.bobSpeed * 2) * p.bob * motion;
      const hop = p.hop ? Math.abs(Math.sin(t * 4.2)) * 14 * p.hop * motion : 0;
      const y = bob - hop - sq * 6;
      const breathe = 1 + Math.sin(t * (m === "sleeping" ? 1.3 : 2.1)) * 0.016 * (reduce ? 0.3 : 1);
      setA("float", "transform", `translate(0 ${y.toFixed(2)})`);
      setA("shadow", "transform", `translate(120 228) scale(${(1 - (-y) / 120 + sq * 0.05).toFixed(3)} 1)`);
      setA("shadow", "opacity", (0.5 - Math.abs(y) * 0.008).toFixed(3));
      setA("bodyG", "transform", `translate(120 180) scale(${(1 + sq * 0.05).toFixed(3)} ${(breathe * (1 - sq * 0.06)).toFixed(3)}) translate(-120 -180)`);
      setA("tail", "transform", `rotate(${(Math.sin(t * 2.2 * p.tail) * 14 * Math.min(p.tail, 2) * motion).toFixed(2)} 168 188)`);
      const headDx = look.current.x * 3.2, headDy = look.current.y * 2.2;
      setA("head", "transform", `translate(${headDx.toFixed(2)} ${headDy.toFixed(2)}) rotate(${(p.tilt + look.current.x * 2.5 + sq * 3).toFixed(2)} 120 140)`);
      // ears
      const eL = -p.earOut + (tw && twitchEar === "L" ? tw * 10 : 0) - p.earUp * 3, eR = p.earOut + (tw && twitchEar === "R" ? -tw * 10 : 0) + p.earUp * 3;
      setA("earL", "transform", `rotate(${eL.toFixed(2)} 84 78) translate(0 ${(-p.earUp * 2).toFixed(2)})`);
      setA("earR", "transform", `rotate(${eR.toFixed(2)} 156 78) translate(0 ${(-p.earUp * 2).toFixed(2)})`);
      // eyes
      const openBase = clamp(p.eyeOpen, 0, 1.2) * (1 - blink * 0.94);
      const ex = look.current.x * 5.5, ey = look.current.y * 4.5;
      const showHappy = p.happyEyes > 0.5, showSleep = p.sleepEyes > 0.5;
      for (const s of ["L", "R"]) {
        const open = showHappy || showSleep ? 0 : openBase;
        setA(`eye${s}`, "transform", `translate(${s === "L" ? 94 : 146} 110) scale(1 ${Math.max(0.04, open).toFixed(3)})`);
        setA(`eye${s}`, "opacity", showHappy || showSleep ? 0 : 1);
        setA(`iris${s}`, "transform", `translate(${ex.toFixed(2)} ${ey.toFixed(2)})`);
        setA(`happy${s}`, "opacity", showHappy && !showSleep ? 1 : 0);
        setA(`sleep${s}`, "opacity", showSleep ? 1 : 0);
        setA(`brow${s}`, "opacity", clamp(p.brow, 0, 1));
      }
      // cheeks / blush
      setA("cheekL", "opacity", clamp(p.blush + Math.sin(t * 1.5) * 0.05, 0, 1)); setA("cheekR", "opacity", clamp(p.blush + Math.sin(t * 1.5) * 0.05, 0, 1));
      // mouth
      const open = m === "speaking" || speech.state === "speaking" ? clamp(speech.mouth, 0, 1) : tapAge < 0.4 ? 0.5 : 0;
      const s = clamp(p.smile, -1, 1);
      const d = open > 0.07
        ? `M109 137 Q120 ${(139 + 20 * open).toFixed(1)} 131 137 Q120 ${(135.5 - s * 1.2).toFixed(1)} 109 137 Z`
        : `M108 ${(136 - s * 1.5).toFixed(1)} Q114 ${(139.5 + s * 5).toFixed(1)} 120 ${(136.5).toFixed(1)} Q126 ${(139.5 + s * 5).toFixed(1)} 132 ${(136 - s * 1.5).toFixed(1)}`;
      setA("mouth", "d", d); setA("mouth", "fill", open > 0.07 ? "#2a1730" : "none"); setA("tongue", "opacity", open > 0.25 ? 0.9 : 0);
      setA("tongue", "transform", `translate(0 ${(open * 5).toFixed(1)})`);
      // extras
      setA("sparkles", "opacity", m === "celebrating" || m === "excited" ? 1 : 0);
      setA("zzz", "opacity", m === "sleeping" ? 1 : 0); setA("think", "opacity", m === "thinking" ? 1 : 0);
      setA("listen", "opacity", m === "listening" ? 1 : 0); setA("scanRing", "opacity", m === "searching" ? 1 : 0);
      setA("pawWave", "opacity", m === "waving" ? 1 : 0);
      if (m === "waving") setA("pawWave", "transform", `rotate(${(Math.sin(t * 9) * 22).toFixed(1)} 176 170)`);
      if (m === "celebrating" || m === "excited") setA("sparkles", "transform", `rotate(${(t * 20).toFixed(1)} 120 100)`);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("pointermove", onMove); window.removeEventListener("miso-look", onTarget); };
  }, [follow]);

  const handleTap = () => { tap.current = performance.now(); onTap?.(); };
  const id = (n: string) => `${n}-${uid}`;
  return (
    <svg ref={svg} viewBox="0 0 240 240" width={size} height={size} className={className} role="img" aria-label={label} style={{ overflow: "visible", touchAction: "manipulation", cursor: onTap ? "pointer" : "default" }} onClick={handleTap}>
      <defs>
        <linearGradient id={id("fur")} x1="0" y1="0" x2="0.2" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset="0.55" stopColor="#e7fbf4" /><stop offset="1" stopColor="#b9f1de" /></linearGradient>
        <radialGradient id={id("furShade")} cx="0.5" cy="0.2" r="0.9"><stop offset="0.55" stopColor="#9ef5d8" stopOpacity="0" /><stop offset="1" stopColor="#6fdcc0" stopOpacity="0.55" /></radialGradient>
        <linearGradient id={id("iris")} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2d6f8f" /><stop offset="0.55" stopColor="#10344b" /><stop offset="1" stopColor="#83dff7" /></linearGradient>
        <radialGradient id={id("aura")} cx="0.5" cy="0.5" r="0.5"><stop offset="0" stopColor="#9ef5d8" stopOpacity="0.5" /><stop offset="0.6" stopColor="#83dff7" stopOpacity="0.14" /><stop offset="1" stopColor="#83dff7" stopOpacity="0" /></radialGradient>
        <radialGradient id={id("cheek")} cx="0.5" cy="0.5" r="0.5"><stop offset="0" stopColor="#ffb3c8" stopOpacity="0.85" /><stop offset="1" stopColor="#ffb3c8" stopOpacity="0" /></radialGradient>
        <radialGradient id={id("ear")} cx="0.5" cy="0.7" r="0.7"><stop offset="0" stopColor="#ffc9d9" /><stop offset="1" stopColor="#9ef5d8" /></radialGradient>
        <radialGradient id={id("pearl")} cx="0.35" cy="0.3" r="0.8"><stop offset="0" stopColor="#fff" /><stop offset="0.6" stopColor="#d7e8f2" /><stop offset="1" stopColor="#bca9ff" /></radialGradient>
        <filter id={id("soft")} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" /></filter>
        <filter id={id("drop")} x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#04202a" floodOpacity="0.3" /></filter>
      </defs>
      <circle cx="120" cy="125" r="118" fill={`url(#${id("aura")})`} />
      <g ref={set("shadow")} transform="translate(120 228)"><ellipse rx="54" ry="8" fill="#02121c" opacity="0.5" filter={`url(#${id("soft")})`} /></g>
      <g ref={set("float")}>
        <g ref={set("tail")}><path d="M164 196 C204 200 214 160 192 140 C186 134 178 140 184 148 C196 164 190 182 160 182 Z" fill={`url(#${id("fur")})`} stroke="#7fd9c0" strokeOpacity="0.5" strokeWidth="1.2" /><path d="M196 144 C204 150 206 160 202 170" stroke="#9ef5d8" strokeWidth="5" strokeLinecap="round" fill="none" opacity="0.7" /></g>
        <g ref={set("bodyG")} filter={`url(#${id("drop")})`}>
          <ellipse cx="120" cy="182" rx="52" ry="42" fill={`url(#${id("fur")})`} stroke="#7fd9c0" strokeOpacity="0.5" strokeWidth="1.2" />
          <ellipse cx="120" cy="182" rx="52" ry="42" fill={`url(#${id("furShade")})`} />
          <ellipse cx="98" cy="218" rx="15" ry="9" fill="#f2fffb" stroke="#7fd9c0" strokeOpacity="0.5" /><ellipse cx="142" cy="218" rx="15" ry="9" fill="#f2fffb" stroke="#7fd9c0" strokeOpacity="0.5" />
          <path d="M92 190 q4 -8 8 0 M140 190 q4 -8 8 0" stroke="#9ef5d8" strokeWidth="2.5" strokeLinecap="round" fill="none" opacity="0.7" />
          <g ref={set("pawWave")} opacity="0"><ellipse cx="176" cy="160" rx="10" ry="16" fill="#f2fffb" stroke="#7fd9c0" strokeOpacity="0.6" transform="rotate(25 176 170)" /></g>
        </g>
        <g ref={set("head")}>
          <g ref={set("earL")}><path d="M52 92 C44 50 56 24 68 18 C92 30 108 50 112 70 Z" fill={`url(#${id("fur")})`} stroke="#7fd9c0" strokeOpacity="0.55" strokeWidth="1.2" strokeLinejoin="round" /><path d="M64 84 C60 54 66 40 71 34 C84 42 94 54 98 68 Z" fill={`url(#${id("ear")})`} opacity="0.9" /></g>
          <g ref={set("earR")}><path d="M188 92 C196 50 184 24 172 18 C148 30 132 50 128 70 Z" fill={`url(#${id("fur")})`} stroke="#7fd9c0" strokeOpacity="0.55" strokeWidth="1.2" strokeLinejoin="round" /><path d="M176 84 C180 54 174 40 169 34 C156 42 146 54 142 68 Z" fill={`url(#${id("ear")})`} opacity="0.9" /></g>
          <ellipse cx="120" cy="108" rx="74" ry="60" fill={`url(#${id("fur")})`} stroke="#7fd9c0" strokeOpacity="0.55" strokeWidth="1.2" filter={`url(#${id("drop")})`} />
          <ellipse cx="120" cy="108" rx="74" ry="60" fill={`url(#${id("furShade")})`} />
          <path d="M120 56 v14 M108 58 l3 11 M132 58 l-3 11" stroke="#6fdcc0" strokeWidth="3.2" strokeLinecap="round" opacity="0.6" />
          <ellipse ref={set("cheekL")} cx="70" cy="128" rx="17" ry="11" fill={`url(#${id("cheek")})`} /><ellipse ref={set("cheekR")} cx="170" cy="128" rx="17" ry="11" fill={`url(#${id("cheek")})`} />
          {(["L", "R"] as const).map((s) => (
            <g key={s}>
              <g ref={set(`eye${s}`)} transform={`translate(${s === "L" ? 94 : 146} 110)`}>
                <ellipse rx="16.5" ry="19" fill="#0a2233" />
                <g ref={set(`iris${s}`)}><ellipse rx="13.5" ry="16" fill={`url(#${id("iris")})`} /><ellipse rx="6.5" ry="10.5" fill="#04121c" /><circle cx="-4.2" cy="-6" r="4.4" fill="#fff" opacity="0.95" /><circle cx="4.6" cy="5.5" r="2" fill="#fff" opacity="0.85" /></g>
              </g>
              <path ref={set(`happy${s}`)} d={s === "L" ? "M80 114 Q94 98 108 114" : "M132 114 Q146 98 160 114"} fill="none" stroke="#0a2233" strokeWidth="4.6" strokeLinecap="round" opacity="0" />
              <path ref={set(`sleep${s}`)} d={s === "L" ? "M80 110 Q94 122 108 110" : "M132 110 Q146 122 160 110"} fill="none" stroke="#0a2233" strokeWidth="4.2" strokeLinecap="round" opacity="0" />
              <path ref={set(`brow${s}`)} d={s === "L" ? "M80 84 L106 92" : "M160 84 L134 92"} stroke="#4f8aa3" strokeWidth="3.4" strokeLinecap="round" opacity="0" />
            </g>
          ))}
          <path d="M114.5 124 h11 q1.5 0 .8 1.4 l-4.6 6 q-1.2 1.4 -2.4 0 l-4.6 -6 q-.7 -1.4 .8 -1.4z" fill="#ff9fba" stroke="#e57a9c" strokeWidth="0.8" />
          <path d="M120 131.5 v5" stroke="#c76486" strokeWidth="1.6" strokeLinecap="round" />
          <path ref={set("mouth")} d="M108 136 Q114 139.5 120 136.5 Q126 139.5 132 136" fill="none" stroke="#c76486" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <ellipse ref={set("tongue")} cx="120" cy="143" rx="5" ry="3.2" fill="#ff8fb0" opacity="0" />
          <g stroke="#7fb8c9" strokeWidth="1.4" strokeLinecap="round" opacity="0.75"><path d="M76 134 L48 128 M76 139 L50 142 M164 134 L192 128 M164 139 L190 142" /></g>
          <ellipse cx="92" cy="66" rx="36" ry="12" fill="#fff" opacity="0.42" transform="rotate(-18 92 66)" filter={`url(#${id("soft")})`} />
          <path d="M60 96 Q58 76 76 62" fill="none" stroke="#fff" strokeOpacity="0.8" strokeWidth="2.2" strokeLinecap="round" />
          <g ref={set("listen")} opacity="0" fill="none" stroke="#9ef5d8" strokeWidth="2" strokeLinecap="round"><path d="M30 60 q-10 18 0 36" opacity="0.8" /><path d="M20 52 q-18 26 0 52" opacity="0.5" /><path d="M210 60 q10 18 0 36" opacity="0.8" /><path d="M220 52 q18 26 0 52" opacity="0.5" /></g>
          <g ref={set("scanRing")} opacity="0" fill="none" stroke="#83dff7" strokeWidth="2"><circle cx="120" cy="108" r="86" strokeDasharray="6 10" opacity="0.6" /><circle cx="120" cy="108" r="98" strokeDasharray="2 14" opacity="0.4" /></g>
        </g>
        <circle cx="120" cy="170" r="7" fill={`url(#${id("pearl")})`} stroke="#fff" strokeOpacity="0.8" strokeWidth="0.8" /><circle cx="117.5" cy="167.5" r="2" fill="#fff" opacity="0.9" />
        <g ref={set("sparkles")} opacity="0">{[[40, 50, 6], [200, 40, 7], [214, 120, 5], [24, 130, 5], [120, 10, 6], [170, 14, 4]].map(([x, y, r], i) => <path key={i} d={`M${x} ${y - r} L${x + r * 0.28} ${y - r * 0.28} L${x + r} ${y} L${x + r * 0.28} ${y + r * 0.28} L${x} ${y + r} L${x - r * 0.28} ${y + r * 0.28} L${x - r} ${y} L${x - r * 0.28} ${y - r * 0.28} Z`} fill={i % 2 ? "#eacd94" : "#9ef5d8"} />)}</g>
        <g ref={set("zzz")} opacity="0" fill="#83dff7" fontFamily="var(--font-serif)" fontWeight="700"><text x="170" y="50" fontSize="22">z</text><text x="186" y="32" fontSize="16" opacity="0.7">z</text><text x="198" y="18" fontSize="12" opacity="0.5">z</text></g>
        <g ref={set("think")} opacity="0" fill="#bca9ff"><circle cx="182" cy="46" r="4" /><circle cx="196" cy="32" r="6" /><circle cx="214" cy="14" r="9" opacity="0.85" /></g>
      </g>
    </svg>
  );
}

/** Ask Miso to glance toward a point on screen (used when hovering or selecting an opportunity). */
export function lookAt(x: number, y: number) { if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("miso-look", { detail: { x, y } })); }
