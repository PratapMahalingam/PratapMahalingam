"use client";
/** Mode B conversational voice: OpenAI GPT-Live over WebRTC through our /api/voice/live proxy (key stays on the server). */
export interface LiveHandle { stop: () => void }

export async function startLive(o: { tanglish: boolean; token?: string; onStatus: (s: string) => void; onTranscript?: (t: string) => void; onAmplitude?: (a: number) => void }): Promise<LiveHandle> {
  const pc = new RTCPeerConnection();
  const audio = new Audio(); audio.autoplay = true;
  let mic: MediaStream | undefined; let events: RTCDataChannel | undefined; let raf = 0; let actx: AudioContext | undefined;
  const cleanup = () => { cancelAnimationFrame(raf); mic?.getTracks().forEach((t) => t.stop()); events?.close(); pc.close(); audio.srcObject = null; actx?.close().catch(() => {}); };
  try {
    pc.ontrack = (e) => {
      const stream = new MediaStream([e.track]); audio.srcObject = stream; void audio.play().catch(() => o.onStatus("Tap play to hear Miso."));
      try { actx = new AudioContext(); const an = actx.createAnalyser(); an.fftSize = 256; actx.createMediaStreamSource(stream).connect(an); const b = new Uint8Array(128); const loop = () => { an.getByteTimeDomainData(b); let s = 0; for (const v of b) { const d = (v - 128) / 128; s += d * d; } o.onAmplitude?.(Math.min(1, Math.sqrt(s / b.length) * 5)); raf = requestAnimationFrame(loop); }; loop(); } catch {}
    };
    mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    mic.getAudioTracks().forEach((t) => pc.addTrack(t, mic!));
    events = pc.createDataChannel("oai-events");
    events.onmessage = (m) => { try { const ev = JSON.parse(m.data); if (ev.type === "session.started") o.onStatus("Connected — just talk."); else if (ev.type === "session.closed") { o.onStatus("Conversation ended."); cleanup(); } else if (typeof ev.transcript === "string") o.onTranscript?.(ev.transcript); } catch {} };
    const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
    if (pc.iceGatheringState !== "complete") await new Promise<void>((res, rej) => { const t = setTimeout(() => rej(new Error("ICE gathering timed out")), 10_000); pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); res(); } }; });
    const headers: Record<string, string> = { "content-type": "application/json" }; if (o.token) headers["x-miso-token"] = o.token;
    const r = await fetch("/api/voice/live", { method: "POST", headers, body: JSON.stringify({ sdp: pc.localDescription?.sdp, tanglish: o.tanglish }) });
    if (r.status === 501) throw new Error("OpenAI voice isn't configured on the server (it's optional).");
    if (!r.ok) throw new Error((await r.json().catch(() => ({ error: "Could not start the live session." }))).error);
    const j = await r.json(); await pc.setRemoteDescription({ type: "answer", sdp: j.transport.sdp }); o.onStatus("Connecting…");
  } catch (e) { cleanup(); throw e; }
  return { stop: () => { if (events?.readyState === "open") { events.send(JSON.stringify({ type: "session.close" })); setTimeout(cleanup, 4000); } else cleanup(); } };
}
