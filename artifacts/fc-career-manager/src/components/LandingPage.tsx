import { useState, useEffect, useRef, useCallback, useMemo, type CSSProperties } from "react";
import { ClubDemoMockup } from "./ClubDemoMockup";
import { LangToggle } from "./LangToggle";
import { LP, getAiTexts, getFaqItems, type Lang } from "@/lib/i18n";
import { getPreviewPosts } from "@/lib/community";
import { useRegionCurrency } from "@/lib/useRegionCurrency";
import type { CommunityPost } from "@/types/community";

function CommunityPreviewSection({ lang }: { lang: Lang }) {
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  useEffect(() => { getPreviewPosts().then(setPosts).catch(() => {}); }, []);
  if (posts.length === 0) return null;

  const tickerItems = posts.slice(0, 8).map((p) => `${p.coachName ?? "—"} · @${p.username ?? "anon"} · ${p.clubName}`);
  const tickerText = tickerItems.join("   ◆   ");

  const copy = {
    eyebrow: lang === "en" ? "LIVE" : lang === "de" ? "LIVE" : "AO VIVO",
    title:   lang === "en" ? "Live Community" : lang === "de" ? "Live-Community" : "Comunidade ao Vivo",
    sub:     lang === "en" ? "Real coaches, real careers, real moments shared every day."
           : lang === "de" ? "Echte Trainer, echte Karrieren, echte Momente täglich geteilt."
           : "Treinadores reais, carreiras reais, momentos reais compartilhados todo dia.",
    cta:     lang === "en" ? "Join the community" : lang === "de" ? "Community beitreten" : "Entrar na comunidade",
  };

  return (
    <section style={{
      padding: "88px 0 80px",
      background: "linear-gradient(180deg, #060610 0%, #09090f 100%)",
      borderTop: "1px solid rgba(124,92,252,0.14)",
      position: "relative",
      overflow: "hidden",
    }}>
      {/* Subtle radial glow */}
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse 800px 400px at 50% 0%, rgba(124,92,252,0.05) 0%, transparent 70%)", pointerEvents: "none" }} />

      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "0 40px", position: "relative" }}>

        {/* Header */}
        <div style={{ textAlign: "center", marginBottom: 48 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "rgba(124,92,252,0.08)", border: "1px solid rgba(124,92,252,0.18)", borderRadius: 100, padding: "5px 14px", marginBottom: 18 }}>
            <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#7c5cfc", boxShadow: "0 0 6px #7c5cfc", animation: "pulse 1.5s ease-in-out infinite", flexShrink: 0 }} />
            <span style={{ color: "#7c5cfc", fontSize: 10, fontWeight: 700, letterSpacing: "0.16em", textTransform: "uppercase" }}>{copy.eyebrow}</span>
          </div>
          <h2 className="font-bebas" style={{ fontSize: "clamp(2.2rem,4.5vw,3.6rem)", color: "#f0f0ff", lineHeight: 1, marginBottom: 12 }}>{copy.title}</h2>
          <p style={{ color: "#555577", fontSize: 14, maxWidth: 480, margin: "0 auto" }}>{copy.sub}</p>
        </div>

        {/* Ticker */}
        <div style={{ overflow: "hidden", marginBottom: 36, borderRadius: 10, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(124,92,252,0.1)", padding: "11px 0" }}>
          <div style={{ display: "inline-flex", whiteSpace: "nowrap", animation: "marqueeScroll 45s linear infinite" }}>
            {[tickerText, "   ◆   ", tickerText, "   ◆   ", tickerText].map((seg, i) => (
              <span key={i} style={{ color: "#444466", fontSize: 11.5, fontWeight: 500, letterSpacing: "0.03em" }}>{seg}</span>
            ))}
          </div>
        </div>

        {/* Cards grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16, marginBottom: 40 }}>
          {posts.slice(0, 5).map((p) => {
            const accent = p.clubPrimary ?? "#7c5cfc";
            const accentR = parseInt(accent.slice(1, 3), 16) || 124;
            const accentG = parseInt(accent.slice(3, 5), 16) || 92;
            const accentB = parseInt(accent.slice(5, 7), 16) || 252;
            const clubLogoUrl = p.clubLogo || (p.clubId > 0 ? `/api/proxy/image?url=${encodeURIComponent(`https://media.api-sports.io/football/teams/${p.clubId}.png`)}` : "");
            const avatarUrl = p.coachPhoto || clubLogoUrl;
            const isCoachPhoto = !!p.coachPhoto;
            return (
              <div
                key={p.id}
                style={{
                  background: `linear-gradient(145deg, rgba(${accentR},${accentG},${accentB},0.05) 0%, rgba(255,255,255,0.02) 100%)`,
                  border: `1px solid rgba(${accentR},${accentG},${accentB},0.14)`,
                  borderTop: `2px solid rgba(${accentR},${accentG},${accentB},0.35)`,
                  borderRadius: 16,
                  padding: "18px 16px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                  transition: "border-color 0.25s, transform 0.25s",
                }}
              >
                {/* Author row */}
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ position: "relative", flexShrink: 0 }}>
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt=""
                        style={{ width: 38, height: 38, borderRadius: isCoachPhoto ? "50%" : 8, objectFit: isCoachPhoto ? "cover" : "contain", background: `rgba(${accentR},${accentG},${accentB},0.08)`, border: `1px solid rgba(${accentR},${accentG},${accentB},0.2)` }}
                      />
                    ) : (
                      <div style={{ width: 38, height: 38, borderRadius: "50%", background: `rgba(${accentR},${accentG},${accentB},0.1)`, border: `1px solid rgba(${accentR},${accentG},${accentB},0.2)`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <span style={{ color: accent, fontSize: 16, fontWeight: 700 }}>{(p.coachName ?? "?").charAt(0)}</span>
                      </div>
                    )}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ color: "#e0e0f0", fontSize: 12.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.coachName || "—"}</div>
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <span style={{ color: "#444466", fontSize: 10, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>@{p.username ?? "anon"}</span>
                      <span style={{ color: "#333355", fontSize: 10 }}>·</span>
                      <span style={{ color: accent, fontSize: 10, opacity: 0.8, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.clubName}</span>
                    </div>
                  </div>
                </div>

                {/* Divider */}
                <div style={{ height: 1, background: `rgba(${accentR},${accentG},${accentB},0.1)` }} />

                {/* Content */}
                {p.content.title && (
                  <div style={{ color: "#d0d0f0", fontSize: 12.5, fontWeight: 600, lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                    {String(p.content.title)}
                  </div>
                )}
                {p.content.content && (
                  <div style={{ color: "#666680", fontSize: 11.5, lineHeight: 1.55, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                    {String(p.content.content)}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* CTA row */}
        <div style={{ textAlign: "center" }}>
          <button
            style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "rgba(124,92,252,0.1)", border: "1px solid rgba(124,92,252,0.22)", borderRadius: 12, padding: "12px 26px", fontSize: 13, fontWeight: 600, color: "#c4b5fd", cursor: "pointer", transition: "all 0.2s" }}
            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(124,92,252,0.18)"; (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(124,92,252,0.4)"; }}
            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(124,92,252,0.1)"; (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(124,92,252,0.22)"; }}
          >
            <svg viewBox="0 0 16 16" fill="none" style={{ width: 14, height: 14 }}>
              <circle cx="8" cy="8" r="7" stroke="#c4b5fd" strokeWidth={1.2} />
              <path d="M5 8h6M8 5l3 3-3 3" stroke="#c4b5fd" strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {copy.cta}
          </button>
        </div>
      </div>
    </section>
  );
}

/* ─── Types ─────────────────────────────────────────────── */
interface LandingPageProps {
  onStart: () => void;
  onLogin: () => void;
  onStartWithPlan: (plan: "pro" | "ultra") => void;
  lang: Lang;
  setLang: (l: Lang) => void;
}

/* ─── Club data ──────────────────────────────────────────── */
const CLUBS = [
  { id: "barca",   name: "Barcelona",       league: "La Liga",           accent: "#c8102e", accentRgb: "200,16,46",   textDark: false },
  { id: "cercle",  name: "Cercle Brugge",   league: "Belgian Pro League",accent: "#00b050", accentRgb: "0,176,80",    textDark: false },
  { id: "watford", name: "Watford",          league: "Championship",      accent: "#fbee23", accentRgb: "251,238,35",  textDark: true  },
  { id: "mancity", name: "Manchester City",  league: "Premier League",    accent: "#6cabdd", accentRgb: "108,171,221", textDark: false },
] as const;

/* ─── Clubs database for color picker ───────────────────── */
const CLUBS_DB: Record<string, { primary: string; secondary: string; accentRgb: string }> = {
  "barcelona":          { primary: "#c8102e", secondary: "#004d98", accentRgb: "200,16,46" },
  "real madrid":        { primary: "#c0a853", secondary: "#ffffff", accentRgb: "192,168,83" },
  "manchester city":    { primary: "#6cabdd", secondary: "#1c2c5b", accentRgb: "108,171,221" },
  "manchester united":  { primary: "#da020a", secondary: "#ffe500", accentRgb: "218,2,10" },
  "liverpool":          { primary: "#c8102e", secondary: "#00b2a9", accentRgb: "200,16,46" },
  "chelsea":            { primary: "#034694", secondary: "#dba111", accentRgb: "3,70,148" },
  "arsenal":            { primary: "#ef0107", secondary: "#ffffff", accentRgb: "239,1,7" },
  "tottenham":          { primary: "#132257", secondary: "#ffffff", accentRgb: "19,34,87" },
  "aston villa":        { primary: "#95bfe5", secondary: "#670e36", accentRgb: "149,191,229" },
  "newcastle":          { primary: "#241f20", secondary: "#ffffff", accentRgb: "36,31,32" },
  "juventus":           { primary: "#000000", secondary: "#ffffff", accentRgb: "60,60,60" },
  "inter milan":        { primary: "#010e80", secondary: "#000000", accentRgb: "1,14,128" },
  "ac milan":           { primary: "#c30016", secondary: "#000000", accentRgb: "195,0,22" },
  "roma":               { primary: "#8e1f2f", secondary: "#f0bc42", accentRgb: "142,31,47" },
  "napoli":             { primary: "#0067b1", secondary: "#00a4e0", accentRgb: "0,103,177" },
  "lazio":              { primary: "#87ceeb", secondary: "#ffffff", accentRgb: "135,206,235" },
  "psg":                { primary: "#004170", secondary: "#da291c", accentRgb: "0,65,112" },
  "lyon":               { primary: "#0d3278", secondary: "#e1251b", accentRgb: "13,50,120" },
  "marseille":          { primary: "#2faee0", secondary: "#ffffff", accentRgb: "47,174,224" },
  "monaco":             { primary: "#d01f3c", secondary: "#ffffff", accentRgb: "208,31,60" },
  "bayern":             { primary: "#dc052d", secondary: "#006ab2", accentRgb: "220,5,45" },
  "dortmund":           { primary: "#fde100", secondary: "#000000", accentRgb: "253,225,0" },
  "leverkusen":         { primary: "#e32221", secondary: "#000000", accentRgb: "227,34,33" },
  "atletico madrid":    { primary: "#d01f24", secondary: "#272e61", accentRgb: "208,31,36" },
  "sevilla":            { primary: "#d91a2a", secondary: "#ffffff", accentRgb: "217,26,42" },
  "valencia":           { primary: "#000000", secondary: "#ff7700", accentRgb: "60,60,60" },
  "villarreal":         { primary: "#ffd700", secondary: "#000000", accentRgb: "255,215,0" },
  "porto":              { primary: "#0057a6", secondary: "#ffdd00", accentRgb: "0,87,166" },
  "benfica":            { primary: "#e2221c", secondary: "#ffffff", accentRgb: "226,34,28" },
  "sporting":           { primary: "#006600", secondary: "#ffff00", accentRgb: "0,102,0" },
  "ajax":               { primary: "#d2122e", secondary: "#ffffff", accentRgb: "210,18,46" },
  "feyenoord":          { primary: "#d00c15", secondary: "#ffffff", accentRgb: "208,12,21" },
  "psv":                { primary: "#c1282d", secondary: "#ffffff", accentRgb: "193,40,45" },
  "celtic":             { primary: "#16a24a", secondary: "#ffffff", accentRgb: "22,162,74" },
  "rangers":            { primary: "#1b458f", secondary: "#ffffff", accentRgb: "27,69,143" },
  "boca juniors":       { primary: "#f5d100", secondary: "#003399", accentRgb: "245,209,0" },
  "river plate":        { primary: "#e40c0c", secondary: "#ffffff", accentRgb: "228,12,12" },
  "flamengo":           { primary: "#cc0000", secondary: "#000000", accentRgb: "204,0,0" },
  "palmeiras":          { primary: "#006437", secondary: "#ffffff", accentRgb: "0,100,55" },
  "corinthians":        { primary: "#1e1e1e", secondary: "#ffffff", accentRgb: "50,50,50" },
  "sao paulo":          { primary: "#cc0000", secondary: "#ffffff", accentRgb: "204,0,0" },
  "gremio":             { primary: "#5b9ddb", secondary: "#000000", accentRgb: "91,157,219" },
  "internacional":      { primary: "#d01f24", secondary: "#ffffff", accentRgb: "208,31,36" },
  "atletico mineiro":   { primary: "#000000", secondary: "#8b2335", accentRgb: "80,0,20" },
  "santos":             { primary: "#1e1e1e", secondary: "#ffffff", accentRgb: "50,50,50" },
  "fluminense":         { primary: "#6e1f7c", secondary: "#b22222", accentRgb: "110,31,124" },
  "vasco":              { primary: "#1e1e1e", secondary: "#ffffff", accentRgb: "50,50,50" },
  "botafogo":           { primary: "#1e1e1e", secondary: "#ffffff", accentRgb: "50,50,50" },
  "cruzeiro":           { primary: "#003087", secondary: "#ffffff", accentRgb: "0,48,135" },
  "watford":            { primary: "#fbee23", secondary: "#c20000", accentRgb: "251,238,35" },
  "cercle brugge":      { primary: "#00b050", secondary: "#000000", accentRgb: "0,176,80" },
  "club america":       { primary: "#ffb300", secondary: "#00479c", accentRgb: "255,179,0" },
  "chivas":             { primary: "#c8102e", secondary: "#002776", accentRgb: "200,16,46" },
  "zenit":              { primary: "#0080c8", secondary: "#ffffff", accentRgb: "0,128,200" },
  "galatasaray":        { primary: "#c8102e", secondary: "#f5a623", accentRgb: "200,16,46" },
  "fenerbahce":         { primary: "#f5c518", secondary: "#003399", accentRgb: "245,197,24" },
  "besiktas":           { primary: "#000000", secondary: "#ffffff", accentRgb: "50,50,50" },
};

/* ─── Hash-based fallback accent for unknown clubs ───────── */
function hashAccent(name: string): { accent: string; accentRgb: string; secondary: string } {
  let n = 0;
  const s = name.toLowerCase().trim();
  for (let i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) | 0;
  n = Math.abs(n);
  const palette: Array<[number, number, number, number, number, number]> = [
    [200, 50,  50,  255, 100, 100],
    [50,  130, 220, 100, 200, 255],
    [40,  170, 80,  120, 255, 150],
    [220, 175, 50,  255, 220, 100],
    [160, 60,  210, 220, 120, 255],
    [220, 110, 40,  255, 170, 100],
    [0,   160, 160, 80,  230, 230],
    [180, 40,  100, 255, 100, 160],
  ];
  const [r, g, b, sr, sg, sb] = palette[n % palette.length];
  return {
    accent:    `rgb(${r},${g},${b})`,
    accentRgb: `${r},${g},${b}`,
    secondary: `rgb(${sr},${sg},${sb})`,
  };
}

/* ─── Features marquee ───────────────────────────────────── */
const FEATURES_MARQUEE = [
  "Dashboard", "Partidas", "Elenco", "Transferências", "Finanças",
  "Troféus", "Notícias IA", "Diretoria", "Momentos", "Scanner IA",
  "Comunidade", "Rivalidades", "Recordes", "Sequências", "Objetivos", "PWA",
];

/* ─── Particle Canvas ────────────────────────────────────── */
function ParticleCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseRef  = useRef({ x: -999, y: -999 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf: number;
    let lastTs = 0;
    const FRAME_INTERVAL = 1000 / 30;
    const resize = () => {
      canvas.width  = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const N = 28;
    const CONNECT_DIST = 110;
    const particles = Array.from({ length: N }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 0.4,
      vy: (Math.random() - 0.5) * 0.4,
      r:  1.2 + Math.random() * 1.3,
      gold: Math.random() > 0.5,
    }));

    const draw = (ts: number) => {
      raf = requestAnimationFrame(draw);
      if (ts - lastTs < FRAME_INTERVAL) return;
      lastTs = ts;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const mx = mouseRef.current.x;
      const my = mouseRef.current.y;

      particles.forEach(p => {
        const dx = p.x - mx, dy = p.y - my;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 90) {
          const force = (90 - dist) / 90 * 0.6;
          p.vx += dx / dist * force;
          p.vy += dy / dist * force;
        }
        p.vx *= 0.98; p.vy *= 0.98;
        p.x += p.vx; p.y += p.vy;

        if (p.x < 0) p.x = canvas.width;
        if (p.x > canvas.width) p.x = 0;
        if (p.y < 0) p.y = canvas.height;
        if (p.y > canvas.height) p.y = 0;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.gold ? "rgba(245,158,11,0.65)" : "rgba(124,92,252,0.55)";
        ctx.fill();
      });

      for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) {
          const dx = particles[i].x - particles[j].x;
          const dy = particles[i].y - particles[j].y;
          const d  = Math.sqrt(dx * dx + dy * dy);
          if (d < CONNECT_DIST) {
            const alpha = (1 - d / CONNECT_DIST) * 0.25;
            ctx.beginPath();
            ctx.moveTo(particles[i].x, particles[i].y);
            ctx.lineTo(particles[j].x, particles[j].y);
            const bothGold = particles[i].gold && particles[j].gold;
            ctx.strokeStyle = bothGold
              ? `rgba(245,158,11,${alpha})`
              : `rgba(124,92,252,${alpha})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }
      }
    };
    raf = requestAnimationFrame(draw);

    const onMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouseRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    canvas.parentElement?.addEventListener("mousemove", onMove);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      canvas.parentElement?.removeEventListener("mousemove", onMove);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
    />
  );
}

/* ─── Hero Reels Phone Mockup ───────────────────────────── */
const REELS_CLIPS = [
  { src: "/reels/v1.mp4", club: "Chelsea FC", desc: "Belo gol de fora da área",  likes: "4.2K", comments: "312",  shares: "1.1K" },
  { src: "/reels/v2.mp4", club: "West Ham",   desc: "Golaço no ângulo de fora", likes: "6.8K", comments: "487",  shares: "2.3K" },
  { src: "/reels/v3.mp4", club: "Mowatt",     desc: "Pancada de fora — gol",    likes: "3.1K", comments: "204",  shares: "890"  },
];

function HeroReelsMockup({ lang }: { lang: Lang }) {
  const t = LP[lang];

  const [idx, setIdx]           = useState(0);
  const [prevIdx, setPrevIdx]   = useState<number | null>(null);
  const [phase, setPhase]       = useState<"idle" | "prepare" | "animate">("idle");
  const [progress, setProgress] = useState(0);

  const v0Ref = useRef<HTMLVideoElement>(null);
  const v1Ref = useRef<HTMLVideoElement>(null);
  const v2Ref = useRef<HTMLVideoElement>(null);
  const videoRefs = useMemo(() => [v0Ref, v1Ref, v2Ref], []);

  const rafRef   = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const advance = useCallback(() => {
    if (phase !== "idle") return;
    const next = (idx + 1) % REELS_CLIPS.length;
    setPrevIdx(idx);
    setIdx(next);
    setPhase("prepare");
    setProgress(0);
  }, [idx, phase]);

  useEffect(() => {
    if (phase !== "prepare") return;
    rafRef.current = requestAnimationFrame(() => {
      setPhase("animate");
      timerRef.current = setTimeout(() => {
        setPrevIdx(null);
        setPhase("idle");
      }, 700);
    });
  }, [phase]);

  useEffect(() => {
    const v = videoRefs[idx].current;
    if (!v) return;
    v.currentTime = 0;
    setProgress(0);
    v.play().catch(() => {});

    const onTimeUpdate = () => {
      if (v.duration && v.duration > 0) setProgress(v.currentTime / v.duration);
    };
    const onEnded = () => advance();
    v.addEventListener("timeupdate", onTimeUpdate);
    v.addEventListener("ended", onEnded);

    REELS_CLIPS.forEach((_, i) => {
      if (i !== idx) videoRefs[i].current?.pause();
    });

    return () => {
      v.removeEventListener("timeupdate", onTimeUpdate);
      v.removeEventListener("ended", onEnded);
    };
  }, [idx, advance, videoRefs]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const ease = "transform 0.65s cubic-bezier(0.25, 0.46, 0.45, 0.94)";

  const screenW = 210;
  const screenH = 360;

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, animation: "floatMockup 6s ease-in-out infinite" }}>
      <div style={{ textAlign: "center" }}>
        <p style={{ color: "#7c5cfc", fontSize: 10, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 6 }}>
          {t.heroReelsLabel}
        </p>
        <p style={{ color: "#555577", fontSize: 12, lineHeight: 1.5 }}>
          {t.heroReelsSub}
        </p>
      </div>

      <div style={{
        width: screenW + 16,
        background: "#0a0a14",
        borderRadius: 40,
        border: "1.5px solid rgba(255,255,255,0.12)",
        boxShadow: "0 0 0 1px rgba(0,0,0,0.8), inset 0 0 0 1px rgba(255,255,255,0.04), 0 40px 80px rgba(0,0,0,0.9), 0 0 40px rgba(124,92,252,0.12)",
        padding: "14px 8px 12px",
        position: "relative",
      }}>
        <div style={{ width: 80, height: 24, background: "#0a0a14", borderRadius: 20, border: "1.5px solid rgba(255,255,255,0.1)", margin: "0 auto 10px", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
          <div style={{ width: 10, height: 10, borderRadius: "50%", background: "#1a1a2e", border: "1px solid rgba(255,255,255,0.06)" }} />
          <div style={{ width: 32, height: 6, borderRadius: 4, background: "#1a1a2e", border: "1px solid rgba(255,255,255,0.06)" }} />
        </div>

        <div style={{ width: screenW, height: screenH, borderRadius: 20, overflow: "hidden", position: "relative", background: "#000" }}>
          {REELS_CLIPS.map((clip, i) => {
            const isCurrent = i === idx;
            const isPrev    = i === prevIdx;
            let transform: string;
            let transition: string;
            let zIndex: number;
            if (isCurrent) {
              transform  = phase === "prepare" ? "translateY(100%)" : "translateY(0%)";
              transition = phase === "animate" ? ease : "none";
              zIndex     = 2;
            } else if (isPrev) {
              transform  = phase === "animate" ? "translateY(-100%)" : "translateY(0%)";
              transition = phase === "animate" ? ease : "none";
              zIndex     = 1;
            } else {
              transform  = "translateY(100%)";
              transition = "none";
              zIndex     = 0;
            }
            return (
              <div key={i} style={{ position: "absolute", inset: 0, transform, transition, zIndex }}>
                <video
                  ref={videoRefs[i]}
                  src={clip.src}
                  muted
                  playsInline
                  preload="auto"
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />
                <ClipOverlay clip={clip} />
              </div>
            );
          })}
        </div>

        {/* ── Progress indicator dots ── */}
        <div style={{ display: "flex", gap: 6, justifyContent: "center", alignItems: "center", margin: "8px auto 4px" }}>
          {REELS_CLIPS.map((_, i) => {
            const isActive = i === idx;
            const isPast   = i < idx;
            return (
              <div
                key={i}
                style={{
                  width: isActive ? 48 : 8,
                  height: 3,
                  borderRadius: 2,
                  background: isPast ? "rgba(255,255,255,0.45)" : "rgba(255,255,255,0.15)",
                  overflow: "hidden",
                  transition: "width 0.35s ease, background 0.35s ease",
                  position: "relative",
                }}
              >
                {isActive && (
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      background: "linear-gradient(90deg, #7c5cfc, #a78bfa)",
                      transformOrigin: "left center",
                      transform: `scaleX(${progress})`,
                      transition: "transform 0.15s linear",
                      borderRadius: 2,
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>

        <div style={{ width: 100, height: 4, borderRadius: 2, background: "rgba(255,255,255,0.18)", margin: "4px auto 0" }} />
      </div>
    </div>
  );
}

function ClipOverlay({ clip }: { clip: typeof REELS_CLIPS[number] }) {
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {/* Bottom-left: club + description */}
      <div style={{ position: "absolute", bottom: 0, left: 0, right: 48, padding: "40px 12px 14px", background: "linear-gradient(to top, rgba(0,0,0,0.85) 0%, transparent 100%)" }}>
        <div style={{ color: "#fff", fontWeight: 700, fontSize: 12, marginBottom: 3 }}>{clip.club}</div>
        <div style={{ color: "rgba(255,255,255,0.75)", fontSize: 10, lineHeight: 1.3 }}>{clip.desc}</div>
      </div>

      {/* Right-center: engagement column (likes → comments → shares) */}
      <div style={{
        position: "absolute",
        right: 8,
        top: "50%",
        transform: "translateY(-50%)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 16,
      }}>
        {[
          { icon: "❤️", value: clip.likes },
          { icon: "💬", value: clip.comments },
          { icon: "↗️", value: clip.shares },
        ].map(({ icon, value }) => (
          <div key={icon} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
            <span style={{ fontSize: 18, lineHeight: 1 }}>{icon}</span>
            <span style={{ color: "#fff", fontSize: 10, fontWeight: 600, textShadow: "0 1px 3px rgba(0,0,0,0.8)" }}>{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── Why / Features / Table helpers ────────────────────── */
function getWhyItems(lang: Lang) {
  return [
    {
      num: "01",
      title: lang === "pt" ? "Controle Total da Carreira" : lang === "de" ? "Totale Karrierekontrolle" : "Total Career Control",
      desc: lang === "pt"
        ? "Partidas, elenco, finanças, troféus, rivalidades e recordes — tudo num painel único e poderoso."
        : lang === "de"
        ? "Spiele, Kader, Finanzen, Trophäen, Rivalitäten und Rekorde — alles in einem starken Dashboard."
        : "Matches, squad, finances, trophies, rivalries and records — all in one powerful dashboard.",
      accent: "#7c5cfc", accentRgb: "124,92,252",
    },
    {
      num: "02",
      title: lang === "pt" ? "IA Que Entende Futebol" : lang === "de" ? "KI, Die Fußball Versteht" : "AI That Understands Football",
      desc: lang === "pt"
        ? "Notícias geradas automaticamente após cada jogo, Scanner IA de stats e GPT-4.1 para histórias épicas no Ultra."
        : lang === "de"
        ? "Automatisch generierte Nachrichten nach jedem Spiel, KI-Stat-Scanner und GPT-4.1 für epische Stories im Ultra."
        : "Automatically generated news after every match, AI stats scanner and GPT-4.1 for epic stories in Ultra.",
      accent: "#f59e0b", accentRgb: "245,158,11",
    },
    {
      num: "03",
      title: lang === "pt" ? "Comunidade Global de Coaches" : lang === "de" ? "Globale Trainer-Community" : "Global Coach Community",
      desc: lang === "pt"
        ? "Siga coaches do mundo todo, compartilhe momentos da sua carreira e inspire outros managers."
        : lang === "de"
        ? "Folge Trainern aus aller Welt, teile Karriere-Momente und inspiriere andere Manager."
        : "Follow coaches worldwide, share career moments and inspire other managers.",
      accent: "#00e5a0", accentRgb: "0,229,160",
    },
  ];
}

function get6Features(lang: Lang) {
  return [
    { num: "01", icon: "📊",
      title: lang === "pt" ? "Dashboard & Partidas" : lang === "de" ? "Dashboard & Spiele" : "Dashboard & Matches",
      desc: lang === "pt" ? "Forma, gols, vitórias, sequências e histórico completo de resultados." : lang === "de" ? "Form, Tore, Siege, Serien und vollständige Ergebnishistorie." : "Form, goals, wins, streaks and a complete results history.",
      accent: "#7c5cfc", accentRgb: "124,92,252" },
    { num: "02", icon: "👥",
      title: lang === "pt" ? "Elenco & Scanner IA" : lang === "de" ? "Kader & KI-Scanner" : "Squad & AI Scanner",
      desc: lang === "pt" ? "Importe o elenco real via API ou use o 📷 Scanner IA para capturar stats de screenshots." : lang === "de" ? "Importiere den echten Kader per API oder nutze den 📷 KI-Scanner für Screenshots." : "Import the real squad via API or use the 📷 AI Scanner to capture stats from screenshots.",
      accent: "#3d9cf5", accentRgb: "61,156,245" },
    { num: "03", icon: "💰",
      title: lang === "pt" ? "Finanças & Troféus" : lang === "de" ? "Finanzen & Trophäen" : "Finances & Trophies",
      desc: lang === "pt" ? "Orçamento, salários, receitas, transferências e vitrine completa de conquistas." : lang === "de" ? "Budget, Gehälter, Einnahmen, Transfers und vollständige Trophäenvitrine." : "Budget, salaries, revenue, transfers and a complete trophy cabinet.",
      accent: "#f59e0b", accentRgb: "245,158,11" },
    { num: "04", icon: "📰",
      title: lang === "pt" ? "Notícias IA" : lang === "de" ? "KI-Nachrichten" : "AI News",
      desc: lang === "pt" ? "Manchetes e reportagens geradas automaticamente em segundos após cada partida." : lang === "de" ? "Schlagzeilen und Berichte werden in Sekunden nach jedem Spiel automatisch generiert." : "Headlines and reports generated automatically in seconds after every match.",
      accent: "#00e5a0", accentRgb: "0,229,160" },
    { num: "05", icon: "🤝",
      title: lang === "pt" ? "Diretoria & Objetivos" : lang === "de" ? "Vorstand & Ziele" : "Board & Objectives",
      desc: lang === "pt" ? "Gerencie pressão da diretoria, objetivos da temporada e boatos do vestiário (Ultra)." : lang === "de" ? "Manage Vorstandsdruck, Saisonziele und Kabinen-Gerüchte (Ultra)." : "Manage board pressure, season objectives and locker room rumours (Ultra).",
      accent: "#7c5cfc", accentRgb: "124,92,252" },
    { num: "06", icon: "📸",
      title: lang === "pt" ? "Momentos & Rivalidades" : lang === "de" ? "Momente & Rivalitäten" : "Moments & Rivalries",
      desc: lang === "pt" ? "Registre fotos especiais, acompanhe rivais históricos, recordes e sequências inesquecíveis." : lang === "de" ? "Besondere Fotos festhalten, historische Rivalen, Rekorde und unvergessliche Serien verfolgen." : "Capture special photos, track historical rivals, records and unforgettable streaks.",
      accent: "#f59e0b", accentRgb: "245,158,11" },
  ];
}

function getFeatureTable(lang: Lang) {
  return [
    {
      title: lang === "pt" ? "Carreira & Gestão" : lang === "de" ? "Karriere & Management" : "Career & Management",
      accent: "#7c5cfc", accentRgb: "124,92,252",
      items: lang === "pt"
        ? ["Partidas & resultados", "Forma & sequências", "Elenco completo", "📷 Scanner IA de stats", "Transferências", "Finanças & orçamento", "Troféus & conquistas", "Rivalidades & recordes"]
        : lang === "de"
        ? ["Spiele & Ergebnisse", "Form & Serien", "Vollständiger Kader", "📷 KI-Statistik-Scanner", "Transfers", "Finanzen & Budget", "Trophäen & Errungenschaften", "Rivalitäten & Rekorde"]
        : ["Matches & results", "Form & streaks", "Full squad", "📷 AI stats scanner", "Transfers", "Finances & budget", "Trophies & achievements", "Rivalries & records"],
    },
    {
      title: lang === "pt" ? "IA & Análise" : lang === "de" ? "KI & Analyse" : "AI & Analysis",
      accent: "#f59e0b", accentRgb: "245,158,11",
      items: lang === "pt"
        ? ["Notícias IA pós-jogo", "Gemini Flash (Free & Pro)", "GPT-4.1 detalhado (Ultra)", "Notícias automáticas (Ultra)", "Boatos do vestiário (Ultra)", "Até 3 portais de notícias (Ultra)"]
        : lang === "de"
        ? ["KI-Nachrichten nach dem Spiel", "Gemini Flash (Free & Pro)", "GPT-4.1 detailliert (Ultra)", "Automatische Nachrichten (Ultra)", "Kabinen-Gerüchte (Ultra)", "Bis zu 3 Nachrichtenportale (Ultra)"]
        : ["AI news post-match", "Gemini Flash (Free & Pro)", "GPT-4.1 detailed (Ultra)", "Automatic news (Ultra)", "Locker room rumours (Ultra)", "Up to 3 news portals (Ultra)"],
    },
    {
      title: lang === "pt" ? "Comunidade & PWA" : lang === "de" ? "Community & PWA" : "Community & PWA",
      accent: "#00e5a0", accentRgb: "0,229,160",
      items: lang === "pt"
        ? ["Feed ao vivo de coaches", "Seguir outros managers", "Compartilhar momentos", "Diretoria colaborativa", "PWA nativo · sem App Store", "iOS & Android"]
        : lang === "de"
        ? ["Live-Coach-Feed", "Anderen Managern folgen", "Momente teilen", "Kollaborativer Vorstand", "Native PWA · kein App Store", "iOS & Android"]
        : ["Live coach feed", "Follow other managers", "Share moments", "Collaborative board", "Native PWA · no App Store", "iOS & Android"],
    },
  ];
}



/* ─── Magnetic CTA Button ────────────────────────────────── */
function MagneticButton({ onClick, label, style }: { onClick: () => void; label: string; style?: CSSProperties }) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [near, setNear] = useState(false);
  const RADIUS = 220;
  const STRENGTH = 0.32;

  const handleMouseMove = useCallback((e: MouseEvent) => {
    const btn = btnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < RADIUS) {
      const pull = 1 - dist / RADIUS;
      setOffset({ x: dx * STRENGTH * pull, y: dy * STRENGTH * pull });
      setNear(true);
    } else {
      setOffset({ x: 0, y: 0 });
      setNear(false);
    }
  }, []);

  useEffect(() => {
    window.addEventListener("mousemove", handleMouseMove);
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, [handleMouseMove]);

  return (
    <button
      ref={btnRef}
      data-cursor="ball"
      onClick={onClick}
      style={{
        ...style,
        transform: `translate(${offset.x}px, ${offset.y}px)`,
        boxShadow: near
          ? "0 0 50px rgba(124,92,252,0.75), 0 8px 32px rgba(124,92,252,0.55)"
          : "0 8px 32px rgba(124,92,252,0.45)",
        transition: "transform 0.4s cubic-bezier(0.23,1,0.32,1), box-shadow 0.3s",
        willChange: "transform",
      }}
    >
      {label}
    </button>
  );
}

/* ─── Desktop component (only mounts when viewport ≥ 768px) ─── */
/** Region-aware pricing labels for the landing page static pricing section. */
const REGION_PRICES = {
  brl: { free: "R$0", freeDec: "", pro: "R$14", proDec: ",90", ultra: "R$39", ultraDec: ",90" },
  eur: { free: "€0",  freeDec: "", pro: "€4",   proDec: ",99", ultra: "€9",   ultraDec: ",99" },
  usd: { free: "$0",  freeDec: "", pro: "$4",    proDec: ".99", ultra: "$9",   ultraDec: ".99" },
} as const;

function LandingPageDesktop({ onStart, onLogin, onStartWithPlan, lang, setLang }: LandingPageProps) {
  const { currency: regionCurrency } = useRegionCurrency(lang);
  const baseT = LP[lang];
  const prices = REGION_PRICES[regionCurrency];
  const t: Record<string, string> = useMemo(() => ({
    ...baseT,
    pricingFreePriceWhole: prices.free,
    pricingFreePriceDec:   prices.freeDec,
    pricingProPriceWhole:  prices.pro,
    pricingProPriceDec:    prices.proDec,
    pricingUltraPriceWhole: prices.ultra,
    pricingUltraPriceDec:   prices.ultraDec,
  }), [baseT, prices]);
  const AI_TEXTS_DATA = getAiTexts(lang);
  const faqItems = getFaqItems(lang);
  const whyItems = getWhyItems(lang);
  const features6 = get6Features(lang);
  const featureTable = getFeatureTable(lang);

  const containerRef  = useRef<HTMLDivElement>(null);
  const cursor1Ref    = useRef<HTMLDivElement>(null);
  const cursor2Ref    = useRef<HTMLDivElement>(null);
  const navbarRef     = useRef<HTMLDivElement>(null);

  const [activeClub, setActiveClub]           = useState(0);
  const [isMobile, setIsMobile]               = useState(() => typeof window !== "undefined" && window.innerWidth < 900);
  const [typedText, setTypedText]             = useState("");
  const [typingDone, setTypingDone]           = useState(false);
  const [aiTextIdx, setAiTextIdx]             = useState(0);
  const [faqOpen, setFaqOpen]                 = useState<number | null>(null);
  const [customClubInput, setCustomClubInput] = useState("");
  const [customClub, setCustomClub]           = useState<{ primary: string; secondary: string; accentRgb: string } | null>(null);
  const [customClubName, setCustomClubName]   = useState("");
  const [clubNotFound, setClubNotFound]       = useState(false);
  const [menuOpen,  setMenuOpen]              = useState(false);
  const [supportOpen, setSupportOpen]         = useState(false);
  const supportRef                            = useRef<HTMLDivElement>(null);

  const inputText = customClubInput.trim();
  const club = (() => {
    if (inputText.length >= 2) {
      if (customClub && customClubName) {
        return { ...CLUBS[activeClub], accent: customClub.primary, accentRgb: customClub.accentRgb, secondary: customClub.secondary, name: customClubName, league: "" };
      }
      const fb = hashAccent(inputText);
      return { ...CLUBS[activeClub], accent: fb.accent, accentRgb: fb.accentRgb, secondary: fb.secondary, name: inputText, league: "" };
    }
    return { ...CLUBS[activeClub], secondary: "#888899" };
  })();

  /* ── Close support dropdown on outside click ─── */
  useEffect(() => {
    if (!supportOpen) return;
    const handler = (e: MouseEvent) => {
      if (supportRef.current && !supportRef.current.contains(e.target as Node)) {
        setSupportOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [supportOpen]);

  /* ── Mobile detection ─── */
  useEffect(() => {
    const onResize = () => {
      const m = window.innerWidth < 900;
      setIsMobile(m);
      if (!m) setMenuOpen(false);
    };
    window.addEventListener("resize", onResize, { passive: true });
    return () => window.removeEventListener("resize", onResize);
  }, []);

  /* ── Context-aware cursor ─── */
  useEffect(() => {
    const m  = { x: 0, y: 0 };
    const p1 = { x: 0, y: 0 };
    const p2 = { x: 0, y: 0 };
    const onMove = (e: MouseEvent) => { m.x = e.clientX; m.y = e.clientY; };
    window.addEventListener("mousemove", onMove, { passive: true });

    let raf: number;
    const tick = () => {
      p1.x += (m.x - p1.x) * 0.18; p1.y += (m.y - p1.y) * 0.18;
      p2.x += (m.x - p2.x) * 0.08; p2.y += (m.y - p2.y) * 0.08;
      if (cursor1Ref.current) cursor1Ref.current.style.transform = `translate(${p1.x - 8}px,${p1.y - 8}px)`;
      if (cursor2Ref.current) cursor2Ref.current.style.transform = `translate(${p2.x - 22}px,${p2.y - 22}px)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => { window.removeEventListener("mousemove", onMove); cancelAnimationFrame(raf); };
  }, []);

  /* ── Scroll-reveal intersection observer ─── */
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const els = container.querySelectorAll<HTMLElement>(".lp-reveal, .lp-reveal-left, .lp-reveal-right");
    if (!els.length) return;
    const obs = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (e.isIntersecting) {
          (e.target as HTMLElement).classList.add("lp-visible");
          obs.unobserve(e.target);
        }
      });
    }, { threshold: 0, rootMargin: "0px 0px -40px 0px" });
    els.forEach(el => {
      if (!el.classList.contains("lp-visible")) obs.observe(el);
    });
    return () => obs.disconnect();
  }, [lang]);


  /* ── Parallax ─── */
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onScroll = () => {
      const y = container.scrollTop;
      const l1 = container.querySelector<HTMLElement>("#parallax-layer-1");
      const l2 = container.querySelector<HTMLElement>("#parallax-layer-2");
      if (l1) l1.style.transform = `translateY(${y * 0.18}px)`;
      if (l2) l2.style.transform = `translateY(${y * 0.09}px)`;
    };
    container.addEventListener("scroll", onScroll, { passive: true });
    return () => container.removeEventListener("scroll", onScroll);
  }, []);

  /* ── Typing effect (AI texts) ─── */
  useEffect(() => {
    const full = AI_TEXTS_DATA[aiTextIdx].headline + "\n\n" + AI_TEXTS_DATA[aiTextIdx].body;
    let i = 0;
    setTypedText("");
    setTypingDone(false);
    const interval = setInterval(() => {
      i++;
      setTypedText(full.slice(0, i));
      if (i >= full.length) { setTypingDone(true); clearInterval(interval); }
    }, 38);
    const rotateTimer = setTimeout(() => {
      setAiTextIdx(prev => (prev + 1) % AI_TEXTS_DATA.length);
    }, full.length * 38 + 3200);
    return () => { clearInterval(interval); clearTimeout(rotateTimer); };
  }, [aiTextIdx, lang]);

  /* ── Club color picker (400ms debounce) ─── */
  useEffect(() => {
    if (!customClubInput.trim()) { setCustomClub(null); setCustomClubName(""); setClubNotFound(false); return; }
    const timer = setTimeout(() => {
      const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const key = normalize(customClubInput.trim());
      const entry = Object.entries(CLUBS_DB).find(([name]) => normalize(name).includes(key));
      if (entry) {
        setCustomClub(entry[1]);
        setCustomClubName(entry[0].replace(/\b\w/g, c => c.toUpperCase()));
        setClubNotFound(false);
      } else {
        setCustomClub(null);
        setCustomClubName("");
        setClubNotFound(true);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [customClubInput]);

  const scrollTo = (id: string) => {
    const el = containerRef.current?.querySelector(`#${id}`);
    el?.scrollIntoView({ behavior: "smooth" });
    setMenuOpen(false);
  };

  return (
    <div ref={containerRef} className="font-dm" style={{ background: "#09090f", height: "100%", overflowY: "auto", overflowX: "hidden", scrollBehavior: "smooth", cursor: isMobile ? "auto" : "none" }}>

      {/* ── Custom cursors (desktop only) ─── */}
      {!isMobile && (
        <>
          <div ref={cursor1Ref} className="lp-cursor-dot" style={{ transform: "translate(-99px,-99px)" }}>
            <span className="lp-ball-icon">⚽</span>
            <span className="lp-ball-default" />
          </div>
          <div ref={cursor2Ref} className="lp-cursor-ring" style={{ transform: "translate(-99px,-99px)" }} />
        </>
      )}

      {/* ════════════════ NAVBAR ════════════════ */}
      <nav ref={navbarRef} className="lp-navbar" style={{ position: "sticky", top: 0, zIndex: 50, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 40px", borderBottom: "1px solid rgba(255,255,255,0.05)", backdropFilter: "blur(16px)", background: "rgba(9,9,15,0.85)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <img src="/logo.png" alt="FC Career Hub" style={{ width: 34, height: 34, objectFit: "contain" }} />
          <span className="font-bebas" style={{ color: "#f0f0ff", fontWeight: 700, fontSize: 18, letterSpacing: "0.02em" }}>FC CAREER HUB</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          {!isMobile && [
            { label: t.navFeatures, id: "funcionalidades" },
            { label: t.navAI, id: "ia" },
            { label: t.navClub, id: "clube" },
            { label: lang === "pt" ? "Planos" : lang === "de" ? "Preise" : "Pricing", id: "planos" },
          ].map(({ label, id }) => (
            <a key={id} href={`#${id}`} onClick={e => { e.preventDefault(); scrollTo(id); }} style={{ color: "#666688", fontSize: 13, textDecoration: "none", transition: "color 0.2s" }} onMouseEnter={e => (e.currentTarget.style.color = "#f0f0ff")} onMouseLeave={e => (e.currentTarget.style.color = "#666688")}>{label}</a>
          ))}

          {/* ── Language toggle ─── */}
          <LangToggle lang={lang} setLang={setLang} />

          {/* ── Hamburger (mobile only) ─── */}
          {isMobile && (
            <button
              aria-label="Menu"
              onClick={() => setMenuOpen(o => !o)}
              style={{ display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: 5, width: 44, height: 44, background: "transparent", border: "none", cursor: "pointer", padding: 0 }}
            >
              <span style={{ display: "block", width: 22, height: 2, background: "#f0f0ff", borderRadius: 2, transition: "transform 0.25s, opacity 0.25s", transform: menuOpen ? "translateY(7px) rotate(45deg)" : "none" }} />
              <span style={{ display: "block", width: 22, height: 2, background: "#f0f0ff", borderRadius: 2, transition: "opacity 0.25s", opacity: menuOpen ? 0 : 1 }} />
              <span style={{ display: "block", width: 22, height: 2, background: "#f0f0ff", borderRadius: 2, transition: "transform 0.25s, opacity 0.25s", transform: menuOpen ? "translateY(-7px) rotate(-45deg)" : "none" }} />
            </button>
          )}

          {/* ── Desktop login CTA ─── */}
          {!isMobile && (
            <button data-cursor="ball" onClick={onLogin} style={{ background: "linear-gradient(135deg,#7c5cfc,#5b3fd1)", color: "#fff", border: "none", borderRadius: 10, padding: "9px 20px", minHeight: 44, fontSize: 13, fontWeight: 600, cursor: isMobile ? "pointer" : "none", transition: "all 0.25s", boxShadow: "0 4px 20px rgba(124,92,252,0.3)" }} onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 0 30px rgba(124,92,252,0.6)"; (e.currentTarget as HTMLButtonElement).style.transform = "translateY(-1px) scale(1.03)"; }} onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 4px 20px rgba(124,92,252,0.3)"; (e.currentTarget as HTMLButtonElement).style.transform = "none"; }}>
              {t.navCta}
            </button>
          )}
        </div>
      </nav>

      {/* ── Mobile drawer ─── */}
      {isMobile && menuOpen && (
        <div style={{ position: "sticky", top: 57, zIndex: 49, background: "rgba(9,9,15,0.97)", borderBottom: "1px solid rgba(255,255,255,0.08)", backdropFilter: "blur(16px)", padding: "12px 24px 20px", display: "flex", flexDirection: "column", gap: 4 }}>
          {[
            { label: t.navFeatures, id: "funcionalidades" },
            { label: t.navAI, id: "ia" },
            { label: t.navClub, id: "clube" },
            { label: lang === "pt" ? "Planos" : lang === "de" ? "Preise" : "Pricing", id: "planos" },
          ].map(({ label, id }) => (
            <button key={id} onClick={() => scrollTo(id)} style={{ background: "transparent", border: "none", textAlign: "left", color: "#c0c0d8", fontSize: 16, padding: "12px 0", cursor: "pointer", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
              {label}
            </button>
          ))}
          <button onClick={() => { setMenuOpen(false); onLogin(); }} style={{ marginTop: 8, background: "linear-gradient(135deg,#7c5cfc,#5b3fd1)", color: "#fff", border: "none", borderRadius: 10, padding: "13px 0", fontSize: 15, fontWeight: 700, cursor: "pointer", width: "100%" }}>
            {t.navCta}
          </button>
        </div>
      )}

      {/* ════════════════ HERO ════════════════ */}
      <section className="lp-hero-section" style={{ position: "relative", minHeight: "100vh", display: "flex", alignItems: "center", overflow: "hidden", padding: "60px 40px" }}>
        <div id="parallax-layer-1" style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: 0.035 }}>
          <svg viewBox="0 0 1200 700" fill="none" stroke="white" strokeWidth={1} preserveAspectRatio="xMidYMid slice" style={{ width: "100%", height: "100%" }}>
            <rect x="100" y="50" width="1000" height="600" />
            <line x1="600" y1="50" x2="600" y2="650" />
            <circle cx="600" cy="350" r="90" />
            <circle cx="600" cy="350" r="4" fill="white" />
            <rect x="100" y="230" width="160" height="240" />
            <rect x="940" y="230" width="160" height="240" />
          </svg>
        </div>
        <div id="parallax-layer-2" style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: 0.028 }}>
          <svg viewBox="0 0 1200 700" fill="none" stroke="rgba(245,158,11,1)" strokeWidth={1.5} preserveAspectRatio="xMidYMid slice" style={{ width: "100%", height: "100%" }}>
            <line x1="600" y1="200" x2="600" y2="500" />
            <circle cx="600" cy="350" r="60" />
          </svg>
        </div>
        <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse 700px 550px at 65% 40%, rgba(124,92,252,0.09) 0%, transparent 70%), radial-gradient(ellipse 400px 300px at 22% 65%, rgba(245,158,11,0.04) 0%, transparent 60%)", pointerEvents: "none" }} />
        <ParticleCanvas />

        <div className="lp-hero-split lp-hero-gap" style={{ position: "relative", zIndex: 1, width: "100%", maxWidth: 1200, margin: "0 auto", display: "flex", alignItems: "center", gap: 60 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {/* PWA pill */}
            <div style={{ marginBottom: 20, animation: "landingFadeIn 0.7s ease 0.05s both" }}>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "rgba(0,229,160,0.07)", border: "1px solid rgba(0,229,160,0.18)", borderRadius: 100, padding: "6px 14px" }}>
                <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#00e5a0", boxShadow: "0 0 6px #00e5a0", animation: "pulse 1.5s ease-in-out infinite", flexShrink: 0 }} />
                <span style={{ color: "#00e5a0", fontSize: 11, fontWeight: 700, letterSpacing: "0.06em" }}>
                  PWA · iOS & Android · {lang === "pt" ? "Sem App Store" : lang === "de" ? "Kein App Store" : "No App Store"}
                </span>
              </div>
            </div>

            <div className="font-bebas" style={{ lineHeight: 0.85, marginBottom: 32, animation: "heroGlitch 0.35s ease 0.4s 1 both" }}>
              <div style={{ fontSize: "clamp(3.8rem,7.5vw,8rem)", color: "#f0f0ff", animation: "landingSlideUp 0.9s ease 0.1s both" }}>{t.heroLine1}</div>
              <div style={{ fontSize: "clamp(3.8rem,7.5vw,8rem)", background: "linear-gradient(135deg,#7c5cfc 30%,#f59e0b 100%)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", animation: "landingSlideUp 0.9s ease 0.35s both" }}>{t.heroLine2}</div>
            </div>

            <p style={{ color: "#7777a0", fontSize: 15, lineHeight: 1.8, maxWidth: 440, marginBottom: 36, animation: "landingFadeIn 1s ease 0.7s both" }}>
              {t.heroDesc}
            </p>

            <div className="lp-hero-ctas" style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 0, animation: "landingFadeIn 1s ease 0.9s both", flexWrap: "wrap" }}>
              <MagneticButton
                onClick={onLogin}
                label={t.heroCta}
                style={{ background: "linear-gradient(135deg,#7c5cfc,#5b3fd1)", color: "#fff", border: "none", borderRadius: 14, padding: "15px 36px", fontSize: 15, fontWeight: 700, cursor: isMobile ? "pointer" : "none", letterSpacing: "0.01em" }}
              />
              <button
                onClick={() => scrollTo("planos")}
                style={{ background: "transparent", color: "#666688", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 14, padding: "15px 28px", fontSize: 14, fontWeight: 600, cursor: isMobile ? "pointer" : "none", transition: "all 0.2s" }}
                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(124,92,252,0.4)"; (e.currentTarget as HTMLButtonElement).style.color = "#c4b5fd"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(255,255,255,0.1)"; (e.currentTarget as HTMLButtonElement).style.color = "#666688"; }}
              >
                {lang === "pt" ? "Ver planos" : lang === "de" ? "Pläne" : "View plans"}
              </button>
            </div>
          </div>

          <div className="lg-mockup" style={{ width: 380, flexShrink: 0, display: "flex", justifyContent: "center" }}>
            <HeroReelsMockup lang={lang} />
          </div>
        </div>
      </section>

      {/* ════════════════ FEATURES MARQUEE ════════════════ */}
      <div style={{ background: "#0b0b18", borderTop: "1px solid rgba(124,92,252,0.12)", borderBottom: "1px solid rgba(124,92,252,0.12)", padding: "13px 0", overflow: "hidden", position: "relative" }}>
        <div style={{ display: "flex", animation: "marqueeScroll 36s linear infinite", width: "max-content" }}>
          {[...FEATURES_MARQUEE, ...FEATURES_MARQUEE, ...FEATURES_MARQUEE].map((feat, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 28px", whiteSpace: "nowrap" }}>
              <span style={{ width: 3, height: 3, borderRadius: "50%", background: "rgba(124,92,252,0.5)", display: "inline-block" }} />
              <span style={{ color: "#4a4a6a", fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase" }}>{feat}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ════════════════ WHY FC CAREER HUB ════════════════ */}
      <section style={{ padding: "120px 0 80px", background: "#09090f", position: "relative", overflow: "hidden" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", padding: "0 40px" }}>
          <div className="lp-reveal" style={{ textAlign: "center", marginBottom: 80 }}>
            <p style={{ color: "#7c5cfc", fontSize: 11, fontWeight: 700, letterSpacing: "0.22em", textTransform: "uppercase", marginBottom: 0 }}>
              {lang === "pt" ? "POR QUE FC CAREER HUB" : lang === "de" ? "WARUM FC CAREER HUB" : "WHY FC CAREER HUB"}
            </p>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {whyItems.map((item, i) => (
              <div key={i} className="lp-reveal" style={{ position: "relative", padding: "52px 0", borderTop: "1px solid rgba(255,255,255,0.05)", display: "flex", alignItems: "flex-start", gap: 48, overflow: "hidden" }}>
                {/* Ghost number */}
                <div className="font-bebas" style={{ position: "absolute", right: -10, top: "50%", transform: "translateY(-50%)", fontSize: "clamp(120px,16vw,220px)", color: `rgba(${item.accentRgb},0.04)`, lineHeight: 1, pointerEvents: "none", userSelect: "none", letterSpacing: "-0.04em" }}>{item.num}</div>
                {/* Small number label */}
                <div className="font-bebas" style={{ fontSize: 13, color: item.accent, letterSpacing: "0.12em", minWidth: 28, paddingTop: 6, fontWeight: 700 }}>{item.num}</div>
                {/* Content */}
                <div style={{ flex: 1, position: "relative" }}>
                  <h3 className="font-bebas" style={{ fontSize: "clamp(2rem,4vw,3.5rem)", color: "#f0f0ff", lineHeight: 0.95, marginBottom: 18, letterSpacing: "-0.01em" }}>{item.title}</h3>
                  <p style={{ color: "#55556a", fontSize: 15, lineHeight: 1.75, maxWidth: 580 }}>{item.desc}</p>
                </div>
                {/* Accent line */}
                <div style={{ width: 3, height: 60, background: `rgba(${item.accentRgb},0.35)`, borderRadius: 2, alignSelf: "center", flexShrink: 0 }} />
              </div>
            ))}
            <div style={{ height: 1, background: "rgba(255,255,255,0.05)" }} />
          </div>
        </div>
      </section>

      {/* ════════════════ 6 FEATURES ════════════════ */}
      <section id="funcionalidades" style={{ padding: "100px 0", background: "#0a0a12" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto", padding: "0 40px" }}>
          <div className="lp-reveal" style={{ textAlign: "center", marginBottom: 64 }}>
            <p style={{ color: "#7c5cfc", fontSize: 11, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 14 }}>{t.featuresLabel}</p>
            <h2 className="font-bebas" style={{ fontSize: "clamp(2.5rem,5vw,4.5rem)", color: "#f0f0ff", lineHeight: 1 }}>{t.featuresTitle}</h2>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: 20 }}>
            {features6.map((f, i) => (
              <div key={i} className="lp-reveal" style={{ background: "#0d0d1a", borderRadius: 20, padding: "32px 28px", border: "1px solid rgba(255,255,255,0.05)", borderTop: `2px solid rgba(${f.accentRgb},0.4)`, position: "relative", overflow: "hidden", transition: "transform 0.3s, border-color 0.3s", cursor: "default" }}
                onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.transform = "translateY(-4px)"; (e.currentTarget as HTMLDivElement).style.borderTopColor = `rgba(${f.accentRgb},0.8)`; }}
                onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.transform = "none"; (e.currentTarget as HTMLDivElement).style.borderTopColor = `rgba(${f.accentRgb},0.4)`; }}
              >
                <div style={{ position: "absolute", top: 0, right: 0, width: "60%", height: "100%", background: `radial-gradient(ellipse at 80% 10%, rgba(${f.accentRgb},0.04) 0%, transparent 60%)`, pointerEvents: "none" }} />
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 20 }}>
                  <span style={{ fontSize: 32 }}>{f.icon}</span>
                  <span className="font-bebas" style={{ fontSize: 13, color: `rgba(${f.accentRgb},0.5)`, letterSpacing: "0.1em" }}>{f.num}</span>
                </div>
                <h3 style={{ color: "#e8e8f8", fontWeight: 700, fontSize: 16, marginBottom: 10, lineHeight: 1.3 }}>{f.title}</h3>
                <p style={{ color: "#555577", fontSize: 13, lineHeight: 1.7 }}>{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ════════════════ CLUB THEME ════════════════ */}
      <section id="clube" className="lp-section-v" style={{ position: "relative", overflow: "hidden", padding: "80px 0 64px", transition: "background 0.8s ease", background: `radial-gradient(ellipse 120% 100% at 50% 60%, rgba(${club.accentRgb},0.09) 0%, #09090f 55%)` }}>
        <div className="lp-section-inner" style={{ maxWidth: 1200, margin: "0 auto", padding: "0 40px" }}>
          <div className="text-center lp-reveal" style={{ marginBottom: 32 }}>
            <p style={{ color: club.accent, fontSize: 11, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 12, transition: "color 0.5s" }}>{t.customizationLabel}</p>
            <h2 className="font-bebas" style={{ fontSize: "clamp(2rem,4vw,3.2rem)", color: "#f0f0ff", lineHeight: 1 }}>{t.customizationTitle}</h2>
          </div>

          <div style={{ display: "flex", justifyContent: "center", gap: 10, marginBottom: 20, flexWrap: "wrap" }}>
            {CLUBS.map((c, i) => {
              const isActive = i === activeClub && !customClub;
              return (
                <button key={c.id} onClick={() => { setActiveClub(i); setCustomClub(null); setCustomClubName(""); setCustomClubInput(""); }}
                  style={{ padding: "10px 22px", borderRadius: 100, fontSize: 13, fontWeight: 600, cursor: isMobile ? "pointer" : "none", transition: "all 0.3s", background: isActive ? `rgba(${c.accentRgb},0.15)` : "rgba(255,255,255,0.05)", border: isActive ? `1px solid rgba(${c.accentRgb},0.5)` : "1px solid rgba(255,255,255,0.08)", color: isActive ? (c.textDark ? "#111" : c.accent) : "#666688", transform: isActive ? "scale(1.05)" : "scale(1)" }}>
                  <span style={{ display: "inline-block", width: 7, height: 7, borderRadius: "50%", background: c.accent, marginRight: 7, verticalAlign: "middle" }} />
                  {c.name}
                </button>
              );
            })}
          </div>

          <div style={{ display: "flex", justifyContent: "center", marginBottom: 28 }}>
            <div style={{ position: "relative", width: 280 }}>
              <input
                placeholder={t.clubInputPlaceholder}
                value={customClubInput}
                onChange={e => setCustomClubInput(e.target.value)}
                style={{ width: "100%", background: "rgba(255,255,255,0.04)", border: `1px solid ${customClub ? `rgba(${customClub.accentRgb},0.4)` : clubNotFound ? "rgba(239,68,68,0.3)" : "rgba(255,255,255,0.1)"}`, borderRadius: 100, padding: "10px 20px", color: "#f0f0ff", fontSize: 13, outline: "none", fontFamily: "DM Sans, sans-serif", transition: "all 0.3s", cursor: "text" }}
              />
              {customClub && (
                <span style={{ position: "absolute", right: 14, top: "50%", transform: "translateY(-50%)", width: 8, height: 8, borderRadius: "50%", background: customClub.primary, boxShadow: `0 0 8px ${customClub.primary}` }} />
              )}
              {clubNotFound && customClubInput.length > 2 && (
                <div style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, right: 0, background: "#1a1a2e", border: "1px solid rgba(239,68,68,0.2)", borderRadius: 8, padding: "8px 14px", fontSize: 11, color: "#666688" }}>
                  {t.clubNotFound}
                </div>
              )}
            </div>
          </div>

          <div style={{ position: "relative", maxWidth: 900, margin: "0 auto" }}>
            <div style={{ transition: "transform 0.4s cubic-bezier(0.34,1.56,0.64,1)" }} onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.transform = "scale(1.015)"; }} onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.transform = "scale(1)"; }}>
              <div className="mockup-glow-pulse" style={{ '--mg-rgb': club.accentRgb, borderRadius: 20, overflow: "hidden", transition: "box-shadow 0.6s ease" } as CSSProperties}>
                <div style={{ background: "#080810", padding: "10px 16px", display: "flex", alignItems: "center", gap: 8, borderBottom: `1px solid rgba(${club.accentRgb},0.12)` }}>
                  {[1,2,3].map(d => <span key={d} style={{ width: 12, height: 12, borderRadius: "50%", background: "#1a1a1a" }} />)}
                  <div style={{ flex: 1, height: 24, borderRadius: 6, background: "#111118", margin: "0 12px", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <span style={{ color: "#333355", fontSize: 11, fontFamily: "JetBrains Mono, monospace" }}>fc-career-manager.replit.app</span>
                  </div>
                  <div style={{ background: `rgba(${club.accentRgb},0.12)`, border: `1px solid rgba(${club.accentRgb},0.28)`, borderRadius: 6, padding: "3px 12px", display: "flex", alignItems: "center", gap: 6, transition: "all 0.5s" }}>
                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: club.accent, transition: "background 0.5s" }} />
                    <span style={{ color: club.accent, fontSize: 11, fontWeight: 600, transition: "color 0.5s" }}>{club.league || club.name}</span>
                  </div>
                </div>
                <ClubDemoMockup
                  clubName={club.name}
                  leagueName={club.league}
                  accent={club.accent}
                  accentRgb={club.accentRgb}
                  secondary={club.secondary}
                  lang={lang}
                />
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "center", gap: 12, marginTop: 20 }}>
              {CLUBS.map((c, i) => (
                <button key={c.id} onClick={() => { setActiveClub(i); setCustomClub(null); setCustomClubName(""); setCustomClubInput(""); }}
                  style={{ width: 12, height: 12, borderRadius: "50%", background: c.accent, cursor: isMobile ? "pointer" : "none", border: i === activeClub && !customClub ? `2px solid ${c.accent}` : "2px solid transparent", outline: i === activeClub && !customClub ? `3px solid rgba(${c.accentRgb},0.35)` : "none", transform: i === activeClub && !customClub ? "scale(1.4)" : "scale(1)", transition: "all 0.3s" }}
                  title={c.name} />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ════════════════ AI SECTION ════════════════ */}
      <section id="ia" className="lp-section" style={{ position: "relative", overflow: "hidden", padding: "100px 40px", background: "#0f0e0a" }}>
        <svg style={{ position: "absolute", width: 0, height: 0 }}>
          <filter id="paper-noise">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="4" stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
        </svg>
        <div style={{ position: "absolute", inset: 0, filter: "url(#paper-noise)", opacity: 0.04, pointerEvents: "none" }} />
        <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse 900px 280px at 50% -8%, rgba(255,210,80,0.07) 0%, transparent 60%)", pointerEvents: "none" }} />

        <div style={{ maxWidth: 1200, margin: "0 auto", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 80, alignItems: "flex-start" }} className="lp-ai-grid">
          <div className="lp-reveal-left">
            <p style={{ color: "#f59e0b", fontSize: 11, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 14 }}>{t.aiLabel}</p>
            <h2 className="font-bebas" style={{ fontSize: "clamp(2.2rem,4vw,3.6rem)", color: "#f0f0ff", lineHeight: 1.05, marginBottom: 28 }}>{t.aiTitle}</h2>
            <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: 16, marginBottom: 40 }}>
              {[t.aiPoint1, t.aiPoint2, t.aiPoint3, t.aiPoint4].map(item => (
                <li key={item} style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                  <span style={{ width: 18, height: 18, borderRadius: "50%", background: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.3)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 2 }}>
                    <svg viewBox="0 0 10 10" style={{ width: 8, height: 8 }}><path d="M1 5l3 3 5-6" stroke="#f59e0b" strokeWidth={1.5} fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </span>
                  <span style={{ color: "#888899", fontSize: 14, lineHeight: 1.65 }}>{item}</span>
                </li>
              ))}
            </ul>

            {/* Plan callout */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {[
                { label: "Free", desc: lang === "pt" ? "3 gerações · Gemini Flash" : lang === "de" ? "3 Generierungen · Gemini Flash" : "3 generations · Gemini Flash", color: "#444466", rgb: "68,68,102" },
                { label: "Pro", desc: lang === "pt" ? "20 gerações · Gemini Flash" : lang === "de" ? "20 Generierungen · Gemini Flash" : "20 generations · Gemini Flash", color: "#7c5cfc", rgb: "124,92,252" },
                { label: "Ultra", desc: lang === "pt" ? "Ilimitado · GPT-4.1 · Auto-news" : lang === "de" ? "Unbegrenzt · GPT-4.1 · Auto-News" : "Unlimited · GPT-4.1 · Auto-news", color: "#f59e0b", rgb: "245,158,11" },
              ].map(plan => (
                <div key={plan.label} style={{ display: "flex", alignItems: "center", gap: 12, background: `rgba(${plan.rgb},0.06)`, border: `1px solid rgba(${plan.rgb},0.15)`, borderRadius: 10, padding: "10px 16px" }}>
                  <span style={{ color: plan.color, fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", minWidth: 36 }}>{plan.label}</span>
                  <span style={{ color: "#666688", fontSize: 13 }}>{plan.desc}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lp-reveal-right">
            <div style={{ background: "#0a0a10", border: "1px solid rgba(245,158,11,0.2)", borderRadius: 18, overflow: "hidden", boxShadow: "0 32px 80px rgba(0,0,0,0.7), 0 0 40px rgba(245,158,11,0.05)" }}>
              <div style={{ background: "#111119", padding: "12px 20px", borderBottom: "1px solid rgba(255,255,255,0.05)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth={1.5} style={{ width: 15, height: 15 }}><path strokeLinecap="round" strokeLinejoin="round" d="M12 7.5h1.5m-1.5 3h1.5m-7.5 3h7.5m-7.5 3h7.5m3-9h3.375c.621 0 1.125.504 1.125 1.125V18a2.25 2.25 0 0 1-2.25 2.25M16.5 7.5V18a2.25 2.25 0 0 0 2.25 2.25M16.5 7.5V4.875c0-.621-.504-1.125-1.125-1.125H4.125C3.504 3.75 3 4.254 3 4.875V18a2.25 2.25 0 0 0 2.25 2.25h13.5M6 7.5h3v3H6v-3Z" /></svg>
                  <span style={{ color: "#f59e0b", fontSize: 12, fontWeight: 600, fontFamily: "JetBrains Mono, monospace" }}>{t.aiNewsMastheadTitle}</span>
                </div>
                <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#00e5a0", animation: "pulse 1.5s ease-in-out infinite" }} />
                  <span style={{ color: "#00e5a0", fontSize: 10 }}>{t.aiNewsLive}</span>
                </div>
              </div>
              <div style={{ padding: "24px 24px", minHeight: 220 }}>
                {typedText.split("\n\n").map((block, bi) => (
                  <p key={bi} style={{ color: bi === 0 ? "#f0f0ff" : "#777788", fontSize: bi === 0 ? 14 : 13, fontWeight: bi === 0 ? 700 : 400, lineHeight: bi === 0 ? 1.4 : 1.72, marginBottom: 14, textTransform: bi === 0 ? "uppercase" : "none", letterSpacing: bi === 0 ? "0.02em" : 0, fontFamily: bi === 0 ? '"Bebas Neue", Impact, sans-serif' : '"DM Sans", sans-serif' }}>{block}</p>
                ))}
                {!typingDone && <span style={{ display: "inline-block", width: 2, height: 15, background: "#f59e0b", animation: "typewriterBlink 0.8s ease-in-out infinite", verticalAlign: "middle" }} />}
              </div>
              <div style={{ padding: "12px 24px", borderTop: "1px solid rgba(255,255,255,0.04)", display: "flex", gap: 8 }}>
                {AI_TEXTS_DATA.map((_, i) => (
                  <div key={i} style={{ width: 7, height: 7, borderRadius: "50%", background: i === aiTextIdx ? "#f59e0b" : "rgba(255,255,255,0.1)", transition: "background 0.3s" }} />
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ════════════════ COMMUNITY ════════════════ */}
      <CommunityPreviewSection lang={lang} />

      {/* ════════════════ FEATURE TABLE ════════════════ */}
      <section style={{ padding: "100px 0", background: "#09090f" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", padding: "0 40px" }}>
          <div className="lp-reveal" style={{ textAlign: "center", marginBottom: 64 }}>
            <p style={{ color: "#7c5cfc", fontSize: 11, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 14 }}>
              {lang === "pt" ? "TUDO QUE ESTÁ INCLUÍDO" : lang === "de" ? "ALLES INKLUSIVE" : "EVERYTHING INCLUDED"}
            </p>
            <h2 className="font-bebas" style={{ fontSize: "clamp(2.5rem,5vw,4rem)", color: "#f0f0ff" }}>
              {lang === "pt" ? "Uma plataforma. Todas as ferramentas." : lang === "de" ? "Eine Plattform. Alle Werkzeuge." : "One platform. Every tool."}
            </h2>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)", gap: 20 }}>
            {featureTable.map((col, ci) => (
              <div key={ci} className="lp-reveal" style={{ background: "#0d0d1a", borderRadius: 20, padding: "32px 28px", border: "1px solid rgba(255,255,255,0.05)", borderTop: `2px solid rgba(${col.accentRgb},0.4)` }}>
                <h3 style={{ color: col.accent, fontSize: 13, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 24 }}>{col.title}</h3>
                <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
                  {col.items.map((item, ii) => (
                    <li key={ii} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, color: "#66667a", lineHeight: 1.5 }}>
                      <svg viewBox="0 0 12 12" fill="none" style={{ width: 14, height: 14, marginTop: 1, flexShrink: 0 }}>
                        <path d="M2 6l3 3 5-5" stroke={col.accent} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ════════════════ PRICING ════════════════ */}
      <section id="planos" className="lp-section" style={{ padding: "100px 40px", background: "#09090f" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          <div className="text-center lp-reveal" style={{ marginBottom: 64 }}>
            <p style={{ color: "#7c5cfc", fontSize: 11, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 14 }}>{t.pricingLabel}</p>
            <h2 className="font-bebas" style={{ fontSize: "clamp(2.5rem,5vw,4rem)", color: "#f0f0ff" }}>{t.pricingTitle}</h2>
          </div>
          <div className="lp-pricing-grid" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 24 }}>

            {/* Free */}
            <div className="lp-reveal lp-delay-1 lp-pricing-card" style={{ background: "#0d0d1a", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 22, padding: "36px 30px" }}>
              <p style={{ color: "#444466", fontSize: 11, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 16 }}>{t.pricingFreeForever}</p>
              <div className="font-bebas" style={{ fontSize: 52, color: "#f0f0ff", lineHeight: 1, marginBottom: 4 }}>{t.pricingFreePriceWhole}</div>
              <p style={{ color: "#444466", fontSize: 13, marginBottom: 24 }}>{t.pricingFreeForWho}</p>
              <button onClick={onLogin} style={{ width: "100%", padding: "13px 0", borderRadius: 12, fontWeight: 700, fontSize: 14, color: "#888899", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.09)", cursor: isMobile ? "pointer" : "none", transition: "all 0.2s" }} onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.08)"; (e.currentTarget as HTMLButtonElement).style.color = "#f0f0ff"; (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(255,255,255,0.16)"; }} onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.04)"; (e.currentTarget as HTMLButtonElement).style.color = "#888899"; (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(255,255,255,0.09)"; }}>
                {t.pricingFreeBtn}
              </button>
              <div style={{ height: 1, background: "rgba(255,255,255,0.05)", margin: "28px 0" }} />
              <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: 11 }}>
                {[t.freeFeat1, t.freeFeat2, t.freeFeat3, t.freeFeat4, t.freeFeat5, t.freeFeat6].map(f => (
                  <li key={f} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, color: "#66667a" }}>
                    <svg viewBox="0 0 12 12" fill="none" style={{ width: 14, height: 14, marginTop: 1, flexShrink: 0 }}><path d="M2 6l3 3 5-5" stroke="#00e5a0" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"/></svg>
                    {f}
                  </li>
                ))}
              </ul>
            </div>

            {/* Pro — levitating */}
            <div className="lp-reveal lp-delay-2 lp-pricing-card lp-pricing-pro" style={{ background: "#111120", border: "1px solid rgba(124,92,252,0.35)", borderRadius: 22, padding: "36px 30px", position: "relative", boxShadow: "0 32px 80px rgba(124,92,252,0.2), 0 0 0 1px rgba(124,92,252,0.12), inset 0 -2px 0 rgba(124,92,252,0.12)", transform: "translateY(-12px)" }}>
              <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: "55%", background: "linear-gradient(to top, rgba(124,92,252,0.09) 0%, transparent 100%)", borderRadius: "0 0 22px 22px", pointerEvents: "none" }} />
              <div style={{ position: "absolute", top: -13, left: "50%", transform: "translateX(-50%)", background: "linear-gradient(135deg,#7c5cfc,#5b3fd1)", borderRadius: 20, padding: "5px 18px", fontSize: 11, fontWeight: 800, color: "#fff", whiteSpace: "nowrap", letterSpacing: "0.04em", boxShadow: "0 4px 16px rgba(124,92,252,0.4)" }}>{t.pricingProBadge}</div>
              <p style={{ color: "#7c5cfc", fontSize: 11, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 16 }}>{t.pricingProForWho}</p>
              <div style={{ marginBottom: 4 }}>
                <span className="font-bebas" style={{ fontSize: 52, color: "#f0f0ff", lineHeight: 1 }}>{t.pricingProPriceWhole}</span>
                <span className="font-bebas" style={{ fontSize: 28, color: "#f0f0ff" }}>{t.pricingProPriceDec}</span>
              </div>
              <p style={{ color: "#444466", fontSize: 13, marginBottom: 24 }}>{t.pricingPerMonth}</p>
              <button data-cursor="ball" onClick={() => onStartWithPlan("pro")} style={{ width: "100%", padding: "13px 0", borderRadius: 12, fontWeight: 800, fontSize: 14, color: "#fff", background: "linear-gradient(135deg,#7c5cfc,#5b3fd1)", border: "none", cursor: isMobile ? "pointer" : "none", boxShadow: "0 4px 28px rgba(124,92,252,0.4)", transition: "all 0.2s", letterSpacing: "0.01em" }} onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 0 44px rgba(124,92,252,0.6), 0 4px 28px rgba(124,92,252,0.4)"; (e.currentTarget as HTMLButtonElement).style.transform = "translateY(-1px)"; }} onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 4px 28px rgba(124,92,252,0.4)"; (e.currentTarget as HTMLButtonElement).style.transform = "none"; }}>
                {t.pricingProBtn}
              </button>
              <div style={{ height: 1, background: "rgba(124,92,252,0.15)", margin: "28px 0" }} />
              <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: 11, position: "relative" }}>
                {[t.proFeat1, t.proFeat2, t.proFeat3, t.proFeat4, t.proFeat5, t.proFeat6].map(f => (
                  <li key={f} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, color: "#b0b0d0" }}>
                    <svg viewBox="0 0 12 12" fill="none" style={{ width: 14, height: 14, marginTop: 1, flexShrink: 0 }}><path d="M2 6l3 3 5-5" stroke="#7c5cfc" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"/></svg>
                    {f}
                  </li>
                ))}
              </ul>
            </div>

            {/* Ultra */}
            <div className="lp-reveal lp-delay-3 lp-pricing-card" style={{ background: "#0e0d0a", border: "1px solid rgba(245,158,11,0.18)", borderRadius: 22, padding: "36px 30px", position: "relative" }}>
              <p style={{ color: "#f59e0b", fontSize: 11, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 16 }}>{t.pricingUltraForWho}</p>
              <div style={{ marginBottom: 4 }}>
                <span className="font-bebas" style={{ fontSize: 52, color: "#f0f0ff", lineHeight: 1 }}>{t.pricingUltraPriceWhole}</span>
                <span className="font-bebas" style={{ fontSize: 28, color: "#f0f0ff" }}>{t.pricingUltraPriceDec}</span>
              </div>
              <p style={{ color: "#444466", fontSize: 13, marginBottom: 24 }}>{t.pricingPerMonth}</p>
              <button data-cursor="ball" onClick={() => onStartWithPlan("ultra")} style={{ width: "100%", padding: "13px 0", borderRadius: 12, fontWeight: 800, fontSize: 14, color: "#0d0c08", background: "linear-gradient(135deg,#f59e0b,#d97706)", border: "none", cursor: isMobile ? "pointer" : "none", boxShadow: "0 4px 28px rgba(245,158,11,0.3)", transition: "all 0.2s", letterSpacing: "0.01em" }} onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 0 44px rgba(245,158,11,0.5), 0 4px 28px rgba(245,158,11,0.3)"; (e.currentTarget as HTMLButtonElement).style.transform = "translateY(-1px)"; }} onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 4px 28px rgba(245,158,11,0.3)"; (e.currentTarget as HTMLButtonElement).style.transform = "none"; }}>
                {t.pricingUltraBtn}
              </button>
              <div style={{ height: 1, background: "rgba(245,158,11,0.1)", margin: "28px 0" }} />
              <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: 11 }}>
                {[t.ultraFeat1, t.ultraFeat2, t.ultraFeat3, t.ultraFeat4, t.ultraFeat5, t.ultraFeat6, t.ultraFeat7, t.ultraFeat8, t.ultraFeat9].map(f => (
                  <li key={f} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, color: "#88886a" }}>
                    <svg viewBox="0 0 12 12" fill="none" style={{ width: 14, height: 14, marginTop: 1, flexShrink: 0 }}><path d="M2 6l3 3 5-5" stroke="#f59e0b" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"/></svg>
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ════════════════ FAQ ════════════════ */}
      <section className="lp-section" style={{ padding: "100px 40px", background: "#09090f" }}>
        <div style={{ maxWidth: 780, margin: "0 auto" }}>
          <div className="text-center lp-reveal" style={{ marginBottom: 56 }}>
            <p style={{ color: "#7c5cfc", fontSize: 11, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 14 }}>{t.faqLabel}</p>
            <h2 className="font-bebas" style={{ fontSize: "clamp(2.5rem,5vw,4rem)", color: "#f0f0ff" }}>{t.faqTitle}</h2>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {faqItems.map((item, i) => {
              const open = faqOpen === i;
              return (
                <div key={i} className="lp-reveal" style={{ border: "1px solid rgba(255,255,255,0.07)", borderRadius: 14, overflow: "hidden", transition: "border-color 0.3s", borderColor: open ? "rgba(124,92,252,0.25)" : "rgba(255,255,255,0.07)" }}>
                  <button
                    onClick={() => setFaqOpen(open ? null : i)}
                    style={{ width: "100%", padding: "20px 24px", background: open ? "rgba(124,92,252,0.06)" : "transparent", border: "none", cursor: isMobile ? "pointer" : "none", display: "flex", justifyContent: "space-between", alignItems: "center", transition: "background 0.3s" }}>
                    <span style={{ color: "#f0f0ff", fontSize: 14, fontWeight: 600, textAlign: "left" }}>{item.q}</span>
                    <span style={{ color: "#7c5cfc", fontSize: 18, fontWeight: 300, transition: "transform 0.3s", transform: open ? "rotate(45deg)" : "none", flexShrink: 0, marginLeft: 16 }}>+</span>
                  </button>
                  <div style={{ maxHeight: open ? 200 : 0, overflow: "hidden", transition: "max-height 0.35s ease" }}>
                    <p style={{ padding: "0 24px 20px", color: "#777788", fontSize: 14, lineHeight: 1.75 }}>{item.a}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ════════════════ CTA FINAL ════════════════ */}
      <section className="lp-cta-section" style={{ position: "relative", overflow: "hidden", padding: "130px 40px 120px", textAlign: "center", background: "#09090f" }}>
        {/* Stadium SVG background */}
        <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
          <svg viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" style={{ width: "100%", height: "100%", animation: "stadiumZoom 22s ease-in-out infinite alternate", opacity: 0.14 }}>
            <ellipse cx="600" cy="380" rx="560" ry="220" fill="none" stroke="rgba(124,92,252,0.4)" strokeWidth={2} />
            <ellipse cx="600" cy="380" rx="420" ry="165" fill="none" stroke="rgba(124,92,252,0.3)" strokeWidth={1.5} />
            <rect x="200" y="240" width="800" height="280" rx="20" fill="none" stroke="rgba(124,92,252,0.2)" strokeWidth={1} />
            <rect x="260" y="280" width="680" height="200" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={1} />
            <line x1="600" y1="280" x2="600" y2="480" stroke="rgba(255,255,255,0.06)" strokeWidth={1} />
            <circle cx="600" cy="380" r="55" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={1} />
            <circle cx="600" cy="380" r="3" fill="rgba(255,255,255,0.15)" />
            {Array.from({ length: 18 }, (_, i) => (
              <line key={i} x1={220 + i * 42} y1="240" x2={200 + i * 46} y2="180" stroke="rgba(124,92,252,0.1)" strokeWidth={0.8} />
            ))}
            {Array.from({ length: 18 }, (_, i) => (
              <line key={i} x1={220 + i * 42} y1="520" x2={200 + i * 46} y2="560" stroke="rgba(124,92,252,0.1)" strokeWidth={0.8} />
            ))}
            <ellipse cx="600" cy="380" rx="450" ry="180" fill="url(#stadiumGlow2)" />
            <defs>
              <radialGradient id="stadiumGlow2" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(124,92,252,0.05)" />
                <stop offset="100%" stopColor="rgba(0,0,0,0)" />
              </radialGradient>
            </defs>
          </svg>
        </div>
        <div style={{ position: "absolute", inset: 0, background: "rgba(9,9,15,0.82)", pointerEvents: "none" }} />
        <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse 700px 500px at 50% 55%, rgba(124,92,252,0.1) 0%, transparent 65%)", pointerEvents: "none" }} />

        <div style={{ position: "relative", zIndex: 1 }}>
          <div className="lp-reveal">
            {/* Eyebrow */}
            <p style={{ color: "#7c5cfc", fontSize: 11, fontWeight: 700, letterSpacing: "0.22em", textTransform: "uppercase", marginBottom: 28 }}>{t.ctaLabel}</p>

            {/* Headline */}
            <h2 className="font-bebas" style={{ fontSize: "clamp(3.6rem,8vw,7.2rem)", color: "#f0f0ff", lineHeight: 0.9, marginBottom: 14 }}>
              {t.ctaLine1}
            </h2>
            <h2 className="font-bebas" style={{ fontSize: "clamp(3.6rem,8vw,7.2rem)", background: "linear-gradient(135deg,#7c5cfc 30%,#f59e0b 100%)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", lineHeight: 0.9, marginBottom: 48 }}>
              {t.ctaLine2}
            </h2>

            {/* CTA buttons */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, flexWrap: "wrap", marginBottom: 28 }}>
              <button
                data-cursor="ball"
                onClick={onLogin}
                style={{ background: "linear-gradient(135deg,#7c5cfc,#5b3fd1)", color: "#fff", border: "none", borderRadius: 16, padding: "18px 52px", fontSize: 16, fontWeight: 700, cursor: isMobile ? "pointer" : "none", boxShadow: "0 12px 48px rgba(124,92,252,0.45)", transition: "all 0.25s", letterSpacing: "0.01em" }}
                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 0 60px rgba(124,92,252,0.7), 0 12px 48px rgba(124,92,252,0.5)"; (e.currentTarget as HTMLButtonElement).style.transform = "translateY(-4px) scale(1.04)"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 12px 48px rgba(124,92,252,0.45)"; (e.currentTarget as HTMLButtonElement).style.transform = "none"; }}
              >
                {t.ctaBtn}
              </button>
              <button
                onClick={() => scrollTo("planos")}
                style={{ background: "transparent", color: "#888899", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 16, padding: "18px 36px", fontSize: 15, fontWeight: 600, cursor: isMobile ? "pointer" : "none", transition: "all 0.2s", letterSpacing: "0.01em" }}
                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(124,92,252,0.4)"; (e.currentTarget as HTMLButtonElement).style.color = "#c4b5fd"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(255,255,255,0.12)"; (e.currentTarget as HTMLButtonElement).style.color = "#888899"; }}
              >
                {lang === "pt" ? "Ver planos" : lang === "de" ? "Pläne ansehen" : "View plans"}
              </button>
            </div>

            {/* Free badge */}
            <p style={{ color: "#444466", fontSize: 12, marginBottom: 56 }}>
              {lang === "pt" ? "✓ Grátis para começar · Sem cartão de crédito" : lang === "de" ? "✓ Kostenlos starten · Keine Kreditkarte" : "✓ Free to start · No credit card required"}
            </p>

            {/* Stats strip */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 40, flexWrap: "wrap" }}>
              {[
                { value: "50+", label: lang === "pt" ? "Ligas" : lang === "de" ? "Ligen" : "Leagues" },
                { value: "3",   label: lang === "pt" ? "Idiomas" : lang === "de" ? "Sprachen" : "Languages" },
                { value: "PWA", label: lang === "pt" ? "iOS & Android" : "iOS & Android" },
                { value: "AI",  label: lang === "pt" ? "Notícias automáticas" : lang === "de" ? "Auto-News" : "Auto news" },
              ].map(({ value, label }) => (
                <div key={label} style={{ textAlign: "center" }}>
                  <div className="font-bebas" style={{ fontSize: 32, color: "rgba(124,92,252,0.55)", lineHeight: 1 }}>{value}</div>
                  <div style={{ fontSize: 11, color: "#333355", letterSpacing: "0.06em", marginTop: 2 }}>{label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ════════════════ FOOTER ════════════════ */}
      <footer className="lp-footer" style={{ background: "#09090f", borderTop: "1px solid rgba(255,255,255,0.05)", padding: "32px 40px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <img src="/logo.png" alt="FC Career Hub" style={{ width: 22, height: 22, objectFit: "contain", opacity: 0.7 }} />
          <span style={{ color: "#444466", fontSize: 13, fontWeight: 600 }}>FC Career Hub</span>
        </div>
        <div style={{ display: "flex", gap: 28, alignItems: "center" }}>
          {[t.footerTerms, t.footerPrivacy].map(l => (
            <a key={l} href="#" style={{ color: "#444466", fontSize: 12, textDecoration: "none" }} onMouseEnter={e => (e.currentTarget.style.color = "#888899")} onMouseLeave={e => (e.currentTarget.style.color = "#444466")}>{l}</a>
          ))}
          <div ref={supportRef} style={{ position: "relative" }}>
            <button
              onClick={() => setSupportOpen(o => !o)}
              style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: supportOpen ? "#888899" : "#444466", fontSize: 12, fontFamily: "inherit" }}
              onMouseEnter={e => (e.currentTarget.style.color = "#888899")}
              onMouseLeave={e => { if (!supportOpen) e.currentTarget.style.color = "#444466"; }}
            >
              {t.footerSupport}
            </button>
            {supportOpen && (
              <div style={{ position: "absolute", bottom: "calc(100% + 10px)", left: "50%", transform: "translateX(-50%)", background: "#13111f", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, padding: "12px 16px", whiteSpace: "nowrap", boxShadow: "0 8px 32px rgba(0,0,0,0.5)", zIndex: 100 }}>
                <div style={{ position: "absolute", bottom: -6, left: "50%", transform: "translateX(-50%)", width: 10, height: 10, background: "#13111f", border: "1px solid rgba(255,255,255,0.1)", borderTop: "none", borderLeft: "none", rotate: "45deg" }} />
                <p style={{ color: "#666688", fontSize: 10, margin: "0 0 6px", textTransform: "uppercase", letterSpacing: "0.1em" }}>
                  {lang === "pt" ? "Entre em contato" : "Contact us"}
                </p>
                <a
                  href="https://mail.google.com/mail/?view=cm&to=fccareermanager1@gmail.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setSupportOpen(false)}
                  style={{ display: "flex", alignItems: "center", gap: 8, color: "#c4b5fd", fontSize: 13, textDecoration: "none", fontWeight: 500, transition: "color 0.2s" }}
                  onMouseEnter={e => (e.currentTarget.style.color = "#a78bfa")}
                  onMouseLeave={e => (e.currentTarget.style.color = "#c4b5fd")}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    <rect width="20" height="16" x="2" y="4" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </svg>
                  fccareermanager1@gmail.com
                </a>
              </div>
            )}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <img src="/logo.png" alt="" style={{ width: 16, height: 16, objectFit: "contain", opacity: 0.5 }} />
          <p style={{ color: "#333355", fontSize: 12, margin: 0 }}>© {new Date().getFullYear()} FC Career Hub. {t.footerRights}</p>
        </div>
      </footer>
    </div>
  );
}

/* ─── Public export ─────────────────────────────────────────
   LandingPageDesktop handles all breakpoints internally via its
   isMobile < 900px flag and hamburger drawer.
────────────────────────────────────────────────────────────── */
export function LandingPage(props: LandingPageProps) {
  return <LandingPageDesktop {...props} />;
}
