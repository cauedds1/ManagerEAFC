import { useState, useEffect, useRef, useCallback, useMemo, type CSSProperties } from "react";
import { ClubDemoMockup } from "./ClubDemoMockup";
import { LangToggle } from "./LangToggle";
import { LP, getAiTexts, getFaqItems, type Lang } from "@/lib/i18n";
import { getPreviewPosts } from "@/lib/community";
import { useRegionCurrency } from "@/lib/useRegionCurrency";
import { playerCards, totalCards, managerCourtesyLine, planModeTabs, type PlanMode, type PlanCardData } from "@/lib/planCatalog";
import type { CommunityPost } from "@/types/community";

function CommunityPreviewSection({ lang }: { lang: Lang }) {
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  useEffect(() => { getPreviewPosts().then(setPosts).catch(() => {}); }, []);
  if (posts.length === 0) return null;

  const tickerItems = posts.slice(0, 8).map((p) => `${p.coachName ?? "—"} · @${p.username ?? "anon"} · ${p.clubName}`);
  const tickerText = tickerItems.join("   ◆   ");

  const copy = {
    eyebrow: lang === "en" ? "LIVE" : lang === "de" ? "LIVE" : lang === "es" ? "EN VIVO" : "AO VIVO",
    title:   lang === "en" ? "Live Community" : lang === "de" ? "Live-Community" : lang === "es" ? "Comunidad en Vivo" : "Comunidade ao Vivo",
    sub:     lang === "en" ? "Real coaches, real careers, real moments shared every day."
           : lang === "de" ? "Echte Trainer, echte Karrieren, echte Momente täglich geteilt."
           : lang === "es" ? "Entrenadores reales, carreras reales, momentos reales compartidos cada día."
           : "Treinadores reais, carreiras reais, momentos reais compartilhados todo dia.",
    cta:     lang === "en" ? "Join the community" : lang === "de" ? "Community beitreten" : lang === "es" ? "Unirse a la comunidad" : "Entrar na comunidade",
  };

  return (
    <section style={{
      padding: "88px 0 80px",
      background: "linear-gradient(180deg, #0a0f0a 0%, #0b0d0b 100%)",
      borderTop: "1px solid rgba(0,230,118,0.1)",
      position: "relative",
      overflow: "hidden",
    }}>
      {/* Subtle radial glow */}
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse 800px 400px at 50% 0%, rgba(0,230,118,0.04) 0%, transparent 70%)", pointerEvents: "none" }} />

      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "0 40px", position: "relative" }}>

        {/* Header */}
        <div style={{ textAlign: "center", marginBottom: 48 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "rgba(0,230,118,0.07)", border: "1px solid rgba(0,230,118,0.18)", borderRadius: 100, padding: "5px 14px", marginBottom: 18 }}>
            <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#00e676", boxShadow: "0 0 6px #00e676", animation: "pulse 1.5s ease-in-out infinite", flexShrink: 0 }} />
            <span style={{ color: "#00e676", fontSize: 10, fontWeight: 700, letterSpacing: "0.16em", textTransform: "uppercase" }}>{copy.eyebrow}</span>
          </div>
          <h2 className="font-bebas" style={{ fontSize: "clamp(2.2rem,4.5vw,3.6rem)", color: "#f0f0ff", lineHeight: 1, marginBottom: 12 }}>{copy.title}</h2>
          <p style={{ color: "#555577", fontSize: 14, maxWidth: 480, margin: "0 auto" }}>{copy.sub}</p>
        </div>

        {/* Ticker */}
        <div style={{ overflow: "hidden", marginBottom: 36, borderRadius: 10, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(0,230,118,0.08)", padding: "11px 0" }}>
          <div style={{ display: "inline-flex", whiteSpace: "nowrap", animation: "marqueeScroll 45s linear infinite" }}>
            {[tickerText, "   ◆   ", tickerText, "   ◆   ", tickerText].map((seg, i) => (
              <span key={i} style={{ color: "#444466", fontSize: 11.5, fontWeight: 500, letterSpacing: "0.03em" }}>{seg}</span>
            ))}
          </div>
        </div>

        {/* Cards grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16, marginBottom: 40 }}>
          {posts.slice(0, 5).map((p) => {
            const accent = p.clubPrimary ?? "#00e676";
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
            style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "rgba(0,230,118,0.07)", border: "1px solid rgba(0,230,118,0.2)", borderRadius: 12, padding: "12px 26px", fontSize: 13, fontWeight: 600, color: "#4ade80", cursor: "pointer", transition: "all 0.2s" }}
            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(0,230,118,0.14)"; (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(0,230,118,0.4)"; }}
            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(0,230,118,0.07)"; (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(0,230,118,0.2)"; }}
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
  onStartWithPlan: (plan: "pro" | "ultra", scope?: PlanMode) => void;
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
        ctx.fillStyle = p.gold ? "rgba(245,158,11,0.65)" : "rgba(0,230,118,0.55)";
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
              : `rgba(0,230,118,${alpha})`;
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
        <p style={{ color: "#00e676", fontSize: 10, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 6 }}>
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
        boxShadow: "0 0 0 1px rgba(0,0,0,0.8), inset 0 0 0 1px rgba(255,255,255,0.04), 0 40px 80px rgba(0,0,0,0.9), 0 0 40px rgba(0,230,118,0.07)",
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
                      background: "linear-gradient(90deg, #00e676, #4ade80)",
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

/* ─── Why / Features helpers ─── */
function getWhyItems(lang: Lang) {
  return [
    {
      num: "01",
      title: lang === "pt" ? "CHEGA DE ANOTAÇÃO NO PAPEL" : lang === "de" ? "SCHLUSS MIT TABELLEN" : lang === "es" ? "ADIÓS A LAS HOJAS DE CÁLCULO" : "NO MORE SPREADSHEETS",
      desc: lang === "pt"
        ? "Partidas, elenco, finanças, troféus, rivalidades e recordes — tudo num painel único. Sua carreira, organizada do jeito que merece."
        : lang === "de"
        ? "Spiele, Kader, Finanzen, Trophäen, Rivalitäten und Rekorde — alles in einem Dashboard. Deine Karriere, wie sie es verdient."
        : lang === "es"
        ? "Partidos, plantilla, finanzas, trofeos, rivalidades y récords — todo en un panel. Tu carrera, organizada como se merece."
        : "Matches, squad, finances, trophies, rivalries and records — all in one dashboard. Your career, organized the way it deserves.",
    },
    {
      num: "02",
      title: lang === "pt" ? "IA QUE ENTENDE FUTEBOL" : lang === "de" ? "KI, DIE FUSSBALL VERSTEHT" : lang === "es" ? "IA QUE ENTIENDE EL FÚTBOL" : "AI THAT UNDERSTANDS FOOTBALL",
      desc: lang === "pt"
        ? "Notícias geradas automaticamente após cada jogo. Scanner IA de stats por foto. GPT-4.1 para histórias épicas no Ultra."
        : lang === "de"
        ? "Automatisch generierte Nachrichten nach jedem Spiel. KI-Stat-Scanner per Foto. GPT-4.1 für epische Stories im Ultra-Plan."
        : lang === "es"
        ? "Noticias generadas automáticamente tras cada partido. Escáner IA de estadísticas por foto. GPT-4.1 para historias épicas en Ultra."
        : "Automatically generated news after every match. AI stats scanner from photos. GPT-4.1 for epic stories in the Ultra plan.",
    },
    {
      num: "03",
      title: lang === "pt" ? "COMUNIDADE GLOBAL DE COACHES" : lang === "de" ? "GLOBALE TRAINER-COMMUNITY" : lang === "es" ? "COMUNIDAD GLOBAL DE ENTRENADORES" : "GLOBAL COACH COMMUNITY",
      desc: lang === "pt"
        ? "Siga coaches do mundo todo, compartilhe momentos da sua carreira e veja o que outros managers estão vivendo — em tempo real."
        : lang === "de"
        ? "Folge Trainern aus aller Welt, teile Karriere-Momente und sieh, was andere Manager erleben — in Echtzeit."
        : lang === "es"
        ? "Sigue entrenadores de todo el mundo, comparte momentos de tu carrera y ve lo que otros managers están viviendo — en tiempo real."
        : "Follow coaches worldwide, share career moments and see what other managers are experiencing — in real time.",
    },
  ];
}

function get3Cols(lang: Lang) {
  return [
    {
      num: "01",
      title: lang === "pt" ? "CARREIRA & PARTIDAS" : lang === "de" ? "KARRIERE & SPIELE" : lang === "es" ? "CARRERA & PARTIDOS" : "CAREER & MATCHES",
      items: lang === "pt"
        ? ["Registre partidas e resultados", "Forma e sequências do time", "Rivalidades e recordes históricos", "Finanças, orçamento e salários", "Troféus e conquistas da carreira", "Objetivos e pressão da diretoria", "Momentos especiais com fotos", "Histórico completo de partidas"]
        : lang === "de"
        ? ["Spiele und Ergebnisse eintragen", "Form und Serien des Teams", "Rivalitäten und historische Rekorde", "Finanzen, Budget und Gehälter", "Trophäen und Karriere-Errungenschaften", "Ziele und Vorstandsdruck", "Besondere Momente mit Fotos", "Vollständige Spielhistorie"]
        : lang === "es"
        ? ["Registra partidos y resultados", "Forma y rachas del equipo", "Rivalidades y récords históricos", "Finanzas, presupuesto y salarios", "Trofeos y logros de la carrera", "Objetivos y presión de la directiva", "Momentos especiales con fotos", "Historial completo de partidos"]
        : ["Log matches and results", "Team form and streaks", "Rivalries and historical records", "Finances, budget and salaries", "Career trophies and achievements", "Objectives and board pressure", "Special moments with photos", "Full match history"],
    },
    {
      num: "02",
      title: lang === "pt" ? "ELENCO & SCANNER IA" : lang === "de" ? "KADER & KI-SCANNER" : lang === "es" ? "PLANTILLA & ESCÁNER IA" : "SQUAD & AI SCANNER",
      items: lang === "pt"
        ? ["Elenco completo com fotos reais", "📷 Scanner IA de stats por foto", "Número de camisa e posição", "Busca em 50+ ligas globais", "Importação automática via API", "Atualização semanal do elenco", "Foto HD e dados completos", "Transferências rastreadas"]
        : lang === "de"
        ? ["Vollständiger Kader mit echten Fotos", "📷 KI-Stat-Scanner per Foto", "Trikotnummer und Position", "Suche in 50+ globalen Ligen", "Automatischer API-Import", "Wöchentliche Kaderaktualisierung", "HD-Foto und vollständige Daten", "Transfers verfolgt"]
        : lang === "es"
        ? ["Plantilla completa con fotos reales", "📷 Escáner IA de estadísticas por foto", "Número de camiseta y posición", "Búsqueda en 50+ ligas globales", "Importación automática via API", "Actualización semanal de la plantilla", "Foto HD y datos completos", "Transferencias rastreadas"]
        : ["Full squad with real photos", "📷 AI stats scanner from photos", "Shirt number and position", "Search across 50+ global leagues", "Auto API import", "Weekly squad updates", "HD photo and full data", "Transfers tracked"],
    },
    {
      num: "03",
      title: lang === "pt" ? "IA & COMUNIDADE" : lang === "de" ? "KI & COMMUNITY" : lang === "es" ? "IA & COMUNIDAD" : "AI & COMMUNITY",
      items: lang === "pt"
        ? ["Notícias IA após cada partida", "Gemini Flash (Free e Pro)", "GPT-4.1 dramático e detalhado (Ultra)", "Auto-news sem precisar pedir (Ultra)", "Boatos do vestiário (Ultra)", "Feed ao vivo de coaches", "Seguir outros managers", "PWA · iOS & Android · sem App Store"]
        : lang === "de"
        ? ["KI-Nachrichten nach jedem Spiel", "Gemini Flash (Free und Pro)", "GPT-4.1 dramatisch und detailliert (Ultra)", "Auto-News ohne Anfrage (Ultra)", "Kabinen-Gerüchte (Ultra)", "Live-Coach-Feed", "Anderen Managern folgen", "PWA · iOS & Android · kein App Store"]
        : lang === "es"
        ? ["Noticias IA tras cada partido", "Gemini Flash (Free y Pro)", "GPT-4.1 dramático y detallado (Ultra)", "Auto-noticias sin pedirlo (Ultra)", "Rumores del vestuario (Ultra)", "Feed en vivo de entrenadores", "Seguir otros managers", "PWA · iOS & Android · sin App Store"]
        : ["AI news after every match", "Gemini Flash (Free & Pro)", "GPT-4.1 dramatic & detailed (Ultra)", "Auto news without asking (Ultra)", "Locker room rumours (Ultra)", "Live coach feed", "Follow other managers", "PWA · iOS & Android · no App Store"],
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
          ? "0 0 40px rgba(0,230,118,0.45), 0 8px 28px rgba(0,230,118,0.3)"
          : "0 8px 28px rgba(0,230,118,0.18)",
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
  // Pricing section mode toggle: Manager (existing) / Player / Total. Total is
  // the flagship, so it opens selected.
  const [planMode, setPlanMode] = useState<PlanMode>("total");
  const modeTabs = planModeTabs(lang);
  const catalogCards: PlanCardData[] = planMode === "player" ? playerCards(lang, regionCurrency) : planMode === "total" ? totalCards(lang, regionCurrency) : [];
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
  const cols3 = get3Cols(lang);

  const containerRef  = useRef<HTMLDivElement>(null);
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
    <div ref={containerRef} className="font-dm" style={{ background: "#0b0d0b", height: "100%", overflowY: "auto", overflowX: "hidden", scrollBehavior: "smooth" }}>

      {/* ════════════════ NAVBAR ════════════════ */}
      <nav ref={navbarRef} className="lp-navbar" style={{ position: "sticky", top: 0, zIndex: 50, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 48px", height: 62, borderBottom: "1px solid rgba(255,255,255,0.06)", backdropFilter: "blur(16px)", background: "rgba(11,13,11,0.93)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <img src="/logo.png" alt="FC Career Hub" style={{ width: 30, height: 30, objectFit: "contain" }} />
          <span className="font-bebas" style={{ color: "#ffffff", fontSize: 17, letterSpacing: "0.03em" }}>FC CAREER HUB</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 10 : 28 }}>
          {!isMobile && [
            { label: t.navFeatures, id: "funcionalidades" },
            { label: t.navAI,       id: "ia"              },
            { label: t.navClub,     id: "clube"           },
            { label: lang === "pt" ? "Planos" : lang === "de" ? "Preise" : lang === "es" ? "Planes" : "Pricing", id: "planos" },
          ].map(({ label, id }) => (
            <a key={id} href={`#${id}`} onClick={e => { e.preventDefault(); scrollTo(id); }}
              style={{ color: "#6b7280", fontSize: 13, textDecoration: "none", transition: "color 0.2s" }}
              onMouseEnter={e => (e.currentTarget.style.color = "#fff")}
              onMouseLeave={e => (e.currentTarget.style.color = "#6b7280")}>
              {label}
            </a>
          ))}
          <LangToggle lang={lang} setLang={setLang} />
          {isMobile ? (
            <button aria-label="Menu" onClick={() => setMenuOpen(o => !o)}
              style={{ display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: 5, width: 40, height: 40, background: "transparent", border: "none", cursor: "pointer", padding: 0 }}>
              <span style={{ display: "block", width: 20, height: 2, background: "#fff", borderRadius: 1, transition: "transform 0.25s", transform: menuOpen ? "translateY(7px) rotate(45deg)" : "none" }} />
              <span style={{ display: "block", width: 20, height: 2, background: "#fff", borderRadius: 1, transition: "opacity 0.25s", opacity: menuOpen ? 0 : 1 }} />
              <span style={{ display: "block", width: 20, height: 2, background: "#fff", borderRadius: 1, transition: "transform 0.25s", transform: menuOpen ? "translateY(-7px) rotate(-45deg)" : "none" }} />
            </button>
          ) : (
            <>
              <button onClick={onLogin}
                style={{ background: "transparent", color: "#00e676", border: "1px solid rgba(0,230,118,0.35)", borderRadius: 6, padding: "8px 18px", fontSize: 13, fontWeight: 600, cursor: "pointer", transition: "all 0.2s" }}
                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "#00e676"; (e.currentTarget as HTMLButtonElement).style.background = "rgba(0,230,118,0.08)"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(0,230,118,0.35)"; (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}>
                {lang === "pt" ? "Entrar" : lang === "de" ? "Anmelden" : lang === "es" ? "Entrar" : "Sign in"}
              </button>
              <button onClick={onStart}
                style={{ background: "#00e676", color: "#000", border: "none", borderRadius: 6, padding: "8px 18px", fontSize: 13, fontWeight: 700, cursor: "pointer", transition: "background 0.2s" }}
                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "#00c853"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "#00e676"; }}>
                {lang === "pt" ? "Começar grátis" : lang === "de" ? "Kostenlos starten" : lang === "es" ? "Empezar gratis" : "Get started free"}
              </button>
            </>
          )}
        </div>
      </nav>

      {/* Mobile drawer */}
      {isMobile && menuOpen && (
        <div style={{ position: "sticky", top: 62, zIndex: 49, background: "rgba(11,13,11,0.98)", borderBottom: "1px solid rgba(255,255,255,0.06)", backdropFilter: "blur(16px)", padding: "12px 24px 20px", display: "flex", flexDirection: "column", gap: 4 }}>
          {[
            { label: t.navFeatures, id: "funcionalidades" },
            { label: t.navAI,       id: "ia"              },
            { label: t.navClub,     id: "clube"           },
            { label: lang === "pt" ? "Planos" : lang === "de" ? "Preise" : lang === "es" ? "Planes" : "Pricing", id: "planos" },
          ].map(({ label, id }) => (
            <button key={id} onClick={() => scrollTo(id)}
              style={{ background: "transparent", border: "none", textAlign: "left", color: "#c0c0c0", fontSize: 16, padding: "12px 0", cursor: "pointer", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
              {label}
            </button>
          ))}
          <button onClick={() => { setMenuOpen(false); onStart(); }}
            style={{ marginTop: 8, background: "#00e676", color: "#000", border: "none", borderRadius: 6, padding: "13px 0", fontSize: 15, fontWeight: 700, cursor: "pointer", width: "100%" }}>
            {lang === "pt" ? "Começar grátis" : lang === "de" ? "Kostenlos starten" : lang === "es" ? "Empezar gratis" : "Get started free"}
          </button>
        </div>
      )}

      {/* ════════════════ HERO ════════════════ */}
      <section className="lp-hero-section" style={{ position: "relative", minHeight: isMobile ? "auto" : "100vh", display: "flex", alignItems: "flex-start", overflow: "hidden", padding: isMobile ? "56px 24px 40px" : "72px 60px 48px" }}>
        <div style={{ position: "absolute", top: "25%", right: "22%", width: 700, height: 700, background: "radial-gradient(circle, rgba(0,230,118,0.04) 0%, transparent 65%)", pointerEvents: "none" }} />

        <div className="lp-hero-split lp-hero-gap" style={{ position: "relative", zIndex: 1, width: "100%", maxWidth: 1300, margin: "0 auto", display: "flex", alignItems: "center", gap: 40 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {/* Big stacked headline */}
            <div className="font-bebas" style={{ lineHeight: 0.88, marginBottom: 20 }}>
              <div style={{ fontSize: "clamp(3.5rem,7vw,8rem)", color: "#ffffff", animation: "landingSlideUp 0.9s ease 0.1s both", letterSpacing: "-0.01em" }}>
                {lang === "pt" ? "VOCÊ LEMBRA DO" : lang === "de" ? "DU ERINNERST DICH" : lang === "es" ? "RECUERDAS EL" : "YOU REMEMBER THE"}
              </div>
              <div style={{ fontSize: "clamp(3.5rem,7vw,8rem)", color: "#00e676", animation: "landingSlideUp 0.9s ease 0.25s both", letterSpacing: "-0.01em" }}>
                {lang === "pt" ? "TÍTULO." : lang === "de" ? "TITEL." : lang === "es" ? "TÍTULO." : "TROPHY."}
              </div>
              <div style={{ fontSize: "clamp(2rem,4.5vw,5rem)", color: "#ffffff", animation: "landingSlideUp 0.9s ease 0.4s both", letterSpacing: "-0.01em" }}>
                {lang === "pt" ? "A GENTE TAMBÉM." : lang === "de" ? "WIR AUCH." : lang === "es" ? "NOSOTROS TAMBIÉN." : "SO DO WE."}
              </div>
            </div>

            <p style={{ color: "#6b7280", fontSize: 15, lineHeight: 1.7, maxWidth: 440, marginBottom: 24, animation: "landingFadeIn 1s ease 0.7s both" }}>{t.heroDesc}</p>

            <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", animation: "landingFadeIn 1s ease 0.9s both" }}>
              <button onClick={onStart}
                style={{ background: "#00e676", color: "#0b0d0b", border: "none", borderRadius: 6, padding: "14px 32px", fontSize: 15, fontWeight: 700, cursor: "pointer", transition: "all 0.2s", letterSpacing: "0.01em" }}
                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "#00c853"; (e.currentTarget as HTMLButtonElement).style.transform = "translateY(-1px)"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "#00e676"; (e.currentTarget as HTMLButtonElement).style.transform = "none"; }}>
                {lang === "pt" ? "Iniciar carreira →" : lang === "de" ? "Karriere starten →" : lang === "es" ? "Iniciar carrera →" : "Start career →"}
              </button>
              <button onClick={() => scrollTo("planos")}
                style={{ background: "transparent", color: "#6b7280", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 6, padding: "14px 24px", fontSize: 14, fontWeight: 600, cursor: "pointer", transition: "all 0.2s" }}
                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(0,230,118,0.35)"; (e.currentTarget as HTMLButtonElement).style.color = "#00e676"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(255,255,255,0.12)"; (e.currentTarget as HTMLButtonElement).style.color = "#6b7280"; }}>
                {lang === "pt" ? "Ver planos" : lang === "de" ? "Pläne ansehen" : lang === "es" ? "Ver planes" : "View plans"}
              </button>
            </div>

            {/* ── Feature chips — mobile only ── */}
            {isMobile && (
              <div style={{ marginTop: 28, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, animation: "landingFadeIn 1s ease 1.1s both" }}>
                {([
                  { icon: "⚽", label: lang === "pt" ? "Registrar partidas" : lang === "de" ? "Spiele erfassen" : "Log matches" },
                  { icon: "📊", label: lang === "pt" ? "Stats & histórico"  : lang === "de" ? "Stats & Verlauf"  : "Stats & history" },
                  { icon: "🤖", label: lang === "pt" ? "Notícias por IA"    : lang === "de" ? "KI-Nachrichten"   : "AI-powered news" },
                  { icon: "🏆", label: lang === "pt" ? "Troféus & legado"   : lang === "de" ? "Trophäen"         : "Trophies & legacy" },
                ] as { icon: string; label: string }[]).map((chip) => (
                  <div key={chip.label} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderRadius: 10, background: "rgba(0,230,118,0.05)", border: "1px solid rgba(0,230,118,0.12)" }}>
                    <span style={{ fontSize: 16 }}>{chip.icon}</span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: "rgba(255,255,255,0.55)", lineHeight: 1.3 }}>{chip.label}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg-mockup" style={{ width: 320, flexShrink: 0, display: "flex", justifyContent: "center" }}>
            <HeroReelsMockup lang={lang} />
          </div>
        </div>
      </section>

      {/* ════════════════ COUNTER STRIP ════════════════ */}
      <div style={{ background: "#111311", borderTop: "1px solid rgba(255,255,255,0.06)", borderBottom: "1px solid rgba(255,255,255,0.06)", padding: "32px 60px" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", display: "grid", gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(4,1fr)", gap: 24 }}>
          {[
            { value: "2.4K+", label: lang === "pt" ? "Coaches ativos" : lang === "de" ? "Aktive Coaches" : lang === "es" ? "Entrenadores activos" : "Active coaches" },
            { value: "12K+",  label: lang === "pt" ? "Partidas registradas" : lang === "de" ? "Spiele registriert" : lang === "es" ? "Partidos registrados" : "Matches logged" },
            { value: "50+",   label: lang === "pt" ? "Ligas suportadas" : lang === "de" ? "Ligen unterstützt" : lang === "es" ? "Ligas disponibles" : "Leagues supported" },
            { value: "4",     label: lang === "pt" ? "Idiomas" : lang === "de" ? "Sprachen" : lang === "es" ? "Idiomas" : "Languages" },
          ].map(({ value, label }) => (
            <div key={label} style={{ textAlign: "center" }}>
              <div className="font-bebas" style={{ fontSize: "clamp(2rem,3.5vw,3rem)", color: "#00e676", lineHeight: 1 }}>{value}</div>
              <div style={{ fontSize: 12, color: "#6b7280", marginTop: 5, letterSpacing: "0.02em" }}>{label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* ════════════════ MARQUEE ════════════════ */}
      <div style={{ background: "#0b0d0b", borderBottom: "1px solid rgba(255,255,255,0.05)", padding: "12px 0", overflow: "hidden", position: "relative" }}>
        <div style={{ display: "flex", animation: "marqueeScroll 36s linear infinite", width: "max-content" }}>
          {[...FEATURES_MARQUEE, ...FEATURES_MARQUEE, ...FEATURES_MARQUEE].map((feat, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 24px", whiteSpace: "nowrap" }}>
              <span style={{ width: 4, height: 4, borderRadius: "50%", background: "#00e676", display: "inline-block", opacity: 0.7 }} />
              <span style={{ color: "rgba(255,255,255,0.18)", fontSize: 11, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase" }}>{feat}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ════════════════ WHY 01/02/03 ════════════════ */}
      <section style={{ padding: isMobile ? "72px 24px" : "100px 60px", background: "#0b0d0b" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          <p className="lp-reveal" style={{ color: "#6b7280", fontSize: 11, fontWeight: 700, letterSpacing: "0.22em", textTransform: "uppercase", marginBottom: 64 }}>
            {lang === "pt" ? "POR QUE O FC CAREER HUB" : lang === "de" ? "WARUM FC CAREER HUB" : lang === "es" ? "POR QUÉ FC CAREER HUB" : "WHY FC CAREER HUB"}
          </p>
          {whyItems.map((item, i) => (
            <div key={i} className="lp-reveal">
              <div style={{ height: 1, background: "rgba(255,255,255,0.07)", marginBottom: 36 }} />
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "100px 1fr", gap: isMobile ? 10 : 48, alignItems: "flex-start", paddingBottom: 36 }}>
                <div className="font-bebas" style={{ fontSize: "clamp(2.8rem,5vw,4.5rem)", color: "#00e676", lineHeight: 1 }}>{item.num}</div>
                <div>
                  <h3 className="font-bebas" style={{ fontSize: "clamp(1.6rem,2.8vw,2.6rem)", color: "#ffffff", lineHeight: 1, marginBottom: 14 }}>{item.title}</h3>
                  <p style={{ color: "#6b7280", fontSize: 15, lineHeight: 1.8, maxWidth: 580 }}>{item.desc}</p>
                </div>
              </div>
            </div>
          ))}
          <div style={{ height: 1, background: "rgba(255,255,255,0.07)" }} />
        </div>
      </section>

      {/* ════════════════ FEATURES 3-COL ════════════════ */}
      <section id="funcionalidades" style={{ background: "#111311", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto" }}>
          <div className="lp-reveal" style={{ padding: isMobile ? "48px 24px 32px" : "56px 60px 40px" }}>
            <p style={{ color: "#6b7280", fontSize: 11, fontWeight: 700, letterSpacing: "0.22em", textTransform: "uppercase", marginBottom: 14 }}>{t.featuresLabel}</p>
            <h2 className="font-bebas" style={{ fontSize: "clamp(2.5rem,5vw,4.5rem)", color: "#ffffff", lineHeight: 1 }}>{t.featuresTitle}</h2>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)" }}>
            {cols3.map((col, ci) => (
              <div key={ci} className="lp-reveal" style={{ padding: isMobile ? "24px 24px 40px" : "40px 48px 56px", borderTop: "1px solid rgba(255,255,255,0.06)", borderRight: ci < 2 && !isMobile ? "1px solid rgba(255,255,255,0.06)" : "none" }}>
                <p style={{ color: "#6b7280", fontSize: 10, fontWeight: 700, letterSpacing: "0.22em", textTransform: "uppercase", marginBottom: 14 }}>{col.num}</p>
                <h3 className="font-bebas" style={{ fontSize: "clamp(1.4rem,2.2vw,2rem)", color: "#ffffff", marginBottom: 28, lineHeight: 1.05 }}>{col.title}</h3>
                <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: 11 }}>
                  {col.items.map((item: string, ii: number) => (
                    <li key={ii} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, color: "#6b7280", lineHeight: 1.55 }}>
                      <span style={{ color: "#00e676", fontWeight: 700, flexShrink: 0, marginTop: 1 }}>•</span>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ════════════════ CLUB THEME ════════════════ */}
      <section id="clube" className="lp-section-v" style={{ position: "relative", overflow: "hidden", padding: "80px 0 64px", transition: "background 0.8s ease", background: `radial-gradient(ellipse 120% 100% at 50% 60%, rgba(${club.accentRgb},0.09) 0%, #0b0d0b 55%)` }}>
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
                  style={{ padding: "10px 22px", borderRadius: 100, fontSize: 13, fontWeight: 600, cursor: "pointer", transition: "all 0.3s", background: isActive ? `rgba(${c.accentRgb},0.15)` : "rgba(255,255,255,0.05)", border: isActive ? `1px solid rgba(${c.accentRgb},0.5)` : "1px solid rgba(255,255,255,0.08)", color: isActive ? (c.textDark ? "#111" : c.accent) : "#666688", transform: isActive ? "scale(1.05)" : "scale(1)" }}>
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
                  style={{ width: 12, height: 12, borderRadius: "50%", background: c.accent, cursor: "pointer", border: i === activeClub && !customClub ? `2px solid ${c.accent}` : "2px solid transparent", outline: i === activeClub && !customClub ? `3px solid rgba(${c.accentRgb},0.35)` : "none", transform: i === activeClub && !customClub ? "scale(1.4)" : "scale(1)", transition: "all 0.3s" }}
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
                { label: "Free", desc: lang === "pt" ? "3 gerações · Gemini Flash" : lang === "de" ? "3 Generierungen · Gemini Flash" : lang === "es" ? "3 generaciones · Gemini Flash" : "3 generations · Gemini Flash", color: "#444466", rgb: "68,68,102" },
                { label: "Pro", desc: lang === "pt" ? "20 gerações · Gemini Flash" : lang === "de" ? "20 Generierungen · Gemini Flash" : lang === "es" ? "20 generaciones · Gemini Flash" : "20 generations · Gemini Flash", color: "#00e676", rgb: "0,230,118" },
                { label: "Ultra", desc: lang === "pt" ? "Ilimitado · GPT-4.1 · Auto-news" : lang === "de" ? "Unbegrenzt · GPT-4.1 · Auto-News" : lang === "es" ? "Ilimitado · GPT-4.1 · Auto-noticias" : "Unlimited · GPT-4.1 · Auto-news", color: "#f59e0b", rgb: "245,158,11" },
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

      {/* ════════════════ PRICING ════════════════ */}
      <section id="planos" className="lp-section" style={{ padding: isMobile ? "72px 24px" : "100px 60px", background: "#0b0d0b" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          <div className="lp-reveal" style={{ marginBottom: 56 }}>
            <p style={{ color: "#6b7280", fontSize: 11, fontWeight: 700, letterSpacing: "0.22em", textTransform: "uppercase", marginBottom: 16 }}>{t.pricingLabel}</p>
            <h2 className="font-bebas" style={{ fontSize: "clamp(2.5rem,6vw,5rem)", color: "#ffffff", lineHeight: 0.95 }}>
              {lang === "pt" ? "SIMPLES E DIRETO." : lang === "de" ? "EINFACH UND DIREKT." : lang === "es" ? "SIMPLE Y DIRECTO." : "SIMPLE AND DIRECT."}
            </h2>
          </div>

          {/* Mode toggle: Manager / Player / Total */}
          <div className="lp-reveal" style={{ display: "flex", justifyContent: "center", marginBottom: 32 }}>
            <div style={{ display: "inline-flex", gap: 4, padding: 5, borderRadius: 14, background: "#111311", border: "1px solid rgba(255,255,255,0.08)", flexWrap: "wrap", justifyContent: "center" }}>
              {modeTabs.map((tab) => {
                const active = planMode === tab.id;
                return (
                  <button key={tab.id} onClick={() => setPlanMode(tab.id)}
                    style={{ display: "flex", alignItems: "center", gap: 7, padding: isMobile ? "9px 13px" : "10px 20px", borderRadius: 10, cursor: "pointer", fontSize: isMobile ? 12 : 13.5, fontWeight: 700, transition: "all 0.2s",
                      background: active ? "#00e676" : "transparent", color: active ? "#04150b" : "#8a8a8a", border: "none" }}>
                    <span>{tab.icon}</span> {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lp-pricing-grid" style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)", gap: 20 }}>

            {planMode === "manager" && (<>
            {/* FREE */}
            <div className="lp-reveal lp-delay-1 lp-pricing-card" style={{ background: "#111311", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, padding: "32px 28px" }}>
              <p style={{ color: "#6b7280", fontSize: 10, fontWeight: 700, letterSpacing: "0.16em", textTransform: "uppercase", marginBottom: 20 }}>{t.pricingFreeForever}</p>
              <div className="font-bebas" style={{ fontSize: 52, color: "#ffffff", lineHeight: 1, marginBottom: 4 }}>{t.pricingFreePriceWhole}</div>
              <p style={{ color: "#6b7280", fontSize: 13, marginBottom: 24 }}>{t.pricingFreeForWho}</p>
              <button onClick={onStart}
                style={{ width: "100%", padding: "12px 0", borderRadius: 6, fontWeight: 700, fontSize: 14, color: "#6b7280", background: "transparent", border: "1px solid rgba(255,255,255,0.12)", cursor: "pointer", transition: "all 0.2s" }}
                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(255,255,255,0.28)"; (e.currentTarget as HTMLButtonElement).style.color = "#fff"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(255,255,255,0.12)"; (e.currentTarget as HTMLButtonElement).style.color = "#6b7280"; }}>
                {t.pricingFreeBtn}
              </button>
              <div style={{ height: 1, background: "rgba(255,255,255,0.07)", margin: "24px 0" }} />
              <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                {[t.freeFeat1, t.freeFeat2, t.freeFeat3, t.freeFeat4, t.freeFeat5, t.freeFeat6].map(f => (
                  <li key={f} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, color: "#6b7280", lineHeight: 1.45 }}>
                    <span style={{ color: "#00e676", fontWeight: 700, flexShrink: 0, fontSize: 14 }}>→</span>
                    {f}
                  </li>
                ))}
              </ul>
            </div>

            {/* PRO */}
            <div className="lp-reveal lp-delay-2 lp-pricing-card" style={{ background: "#111311", border: "1px solid #00e676", borderRadius: 8, padding: "32px 28px", position: "relative" }}>
              <div style={{ position: "absolute", top: -13, left: "50%", transform: "translateX(-50%)", background: "#00e676", borderRadius: 20, padding: "4px 16px", fontSize: 10, fontWeight: 800, color: "#000", whiteSpace: "nowrap", letterSpacing: "0.06em" }}>{t.pricingProBadge}</div>
              <p style={{ color: "#00e676", fontSize: 10, fontWeight: 700, letterSpacing: "0.16em", textTransform: "uppercase", marginBottom: 20 }}>{t.pricingProForWho}</p>
              <div style={{ marginBottom: 4 }}>
                <span className="font-bebas" style={{ fontSize: 52, color: "#ffffff", lineHeight: 1 }}>{t.pricingProPriceWhole}</span>
                <span className="font-bebas" style={{ fontSize: 28, color: "#ffffff" }}>{t.pricingProPriceDec}</span>
              </div>
              <p style={{ color: "#6b7280", fontSize: 13, marginBottom: 24 }}>{t.pricingPerMonth}</p>
              <button onClick={() => onStartWithPlan("pro")}
                style={{ width: "100%", padding: "12px 0", borderRadius: 6, fontWeight: 700, fontSize: 14, color: "#000", background: "#00e676", border: "none", cursor: "pointer", transition: "background 0.2s" }}
                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "#00c853"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "#00e676"; }}>
                {t.pricingProBtn}
              </button>
              <div style={{ height: 1, background: "rgba(0,230,118,0.15)", margin: "24px 0" }} />
              <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                {[t.proFeat1, t.proFeat2, t.proFeat3, t.proFeat4, t.proFeat5, t.proFeat6].map(f => (
                  <li key={f} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, color: "#c0c0c0", lineHeight: 1.45 }}>
                    <span style={{ color: "#00e676", fontWeight: 700, flexShrink: 0, fontSize: 14 }}>→</span>
                    {f}
                  </li>
                ))}
                <li style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, color: "#00e676", lineHeight: 1.45, fontWeight: 600 }}>
                  <span style={{ flexShrink: 0, fontSize: 14 }}>🎁</span>
                  {managerCourtesyLine("pro", lang).replace(/^🎁\s*/, "")}
                </li>
              </ul>
            </div>

            {/* ULTRA */}
            <div className="lp-reveal lp-delay-3 lp-pricing-card" style={{ background: "#111311", border: "1px solid rgba(245,158,11,0.3)", borderRadius: 8, padding: "32px 28px", position: "relative" }}>
              <p style={{ color: "#f59e0b", fontSize: 10, fontWeight: 700, letterSpacing: "0.16em", textTransform: "uppercase", marginBottom: 20 }}>{t.pricingUltraForWho}</p>
              <div style={{ marginBottom: 4 }}>
                <span className="font-bebas" style={{ fontSize: 52, color: "#ffffff", lineHeight: 1 }}>{t.pricingUltraPriceWhole}</span>
                <span className="font-bebas" style={{ fontSize: 28, color: "#ffffff" }}>{t.pricingUltraPriceDec}</span>
              </div>
              <p style={{ color: "#6b7280", fontSize: 13, marginBottom: 24 }}>{t.pricingPerMonth}</p>
              <button onClick={() => onStartWithPlan("ultra")}
                style={{ width: "100%", padding: "12px 0", borderRadius: 6, fontWeight: 700, fontSize: 14, color: "#0b0d0b", background: "linear-gradient(135deg,#f59e0b,#d97706)", border: "none", cursor: "pointer", transition: "opacity 0.2s" }}
                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.opacity = "0.88"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.opacity = "1"; }}>
                {t.pricingUltraBtn}
              </button>
              <div style={{ height: 1, background: "rgba(245,158,11,0.12)", margin: "24px 0" }} />
              <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                {[t.ultraFeat1, t.ultraFeat2, t.ultraFeat3, t.ultraFeat4, t.ultraFeat5, t.ultraFeat6, t.ultraFeat7, t.ultraFeat8, t.ultraFeat9].map(f => (
                  <li key={f} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, color: "#88886a", lineHeight: 1.45 }}>
                    <span style={{ color: "#f59e0b", fontWeight: 700, flexShrink: 0, fontSize: 14 }}>→</span>
                    {f}
                  </li>
                ))}
                <li style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, color: "#f59e0b", lineHeight: 1.45, fontWeight: 600 }}>
                  <span style={{ flexShrink: 0, fontSize: 14 }}>🎁</span>
                  {managerCourtesyLine("ultra", lang).replace(/^🎁\s*/, "")}
                </li>
              </ul>
            </div>
            </>)}

            {/* ── Player / Total plans (from the shared catalog) ── */}
            {planMode !== "manager" && catalogCards.map((card, idx) => {
              const A = card.accent === "amber"
                ? { main: "#f59e0b", cta: "linear-gradient(135deg,#f59e0b,#d97706)", ctaText: "#0b0d0b", border: "rgba(245,158,11,0.3)", divider: "rgba(245,158,11,0.12)", feat: "#a2946f" }
                : card.accent === "purple"
                ? { main: "#c084fc", cta: "linear-gradient(135deg,#a855f7,#7c3aed)", ctaText: "#ffffff", border: "rgba(168,85,247,0.35)", divider: "rgba(168,85,247,0.15)", feat: "#a99bc0" }
                : { main: "#00e676", cta: "#00e676", ctaText: "#000000", border: card.badge ? "#00e676" : "rgba(255,255,255,0.08)", divider: "rgba(0,230,118,0.15)", feat: card.tier === "free" ? "#6b7280" : "#c0c0c0" };
              const isFree = card.tier === "free";
              return (
                <div key={`${card.scope}-${card.tier}`} className={`lp-reveal lp-delay-${idx + 1} lp-pricing-card`} style={{ background: "#111311", border: `1px solid ${A.border}`, borderRadius: 8, padding: "32px 28px", position: "relative" }}>
                  {card.badge && (
                    <div style={{ position: "absolute", top: -13, left: "50%", transform: "translateX(-50%)", background: A.main, borderRadius: 20, padding: "4px 16px", fontSize: 10, fontWeight: 800, color: "#000", whiteSpace: "nowrap", letterSpacing: "0.06em" }}>{card.badge}</div>
                  )}
                  <p style={{ color: A.main, fontSize: 10, fontWeight: 700, letterSpacing: "0.16em", textTransform: "uppercase", marginBottom: 20 }}>{card.forWho}</p>
                  <div style={{ marginBottom: 4 }}>
                    <span className="font-bebas" style={{ fontSize: 52, color: "#ffffff", lineHeight: 1 }}>{card.price.whole}</span>
                    {card.price.dec && <span className="font-bebas" style={{ fontSize: 28, color: "#ffffff" }}>{card.price.dec}</span>}
                  </div>
                  <p style={{ color: "#6b7280", fontSize: 13, marginBottom: 24 }}>{isFree ? "" : t.pricingPerMonth}</p>
                  {isFree ? (
                    <button onClick={onStart}
                      style={{ width: "100%", padding: "12px 0", borderRadius: 6, fontWeight: 700, fontSize: 14, color: "#6b7280", background: "transparent", border: "1px solid rgba(255,255,255,0.12)", cursor: "pointer", transition: "all 0.2s" }}
                      onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(255,255,255,0.28)"; (e.currentTarget as HTMLButtonElement).style.color = "#fff"; }}
                      onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(255,255,255,0.12)"; (e.currentTarget as HTMLButtonElement).style.color = "#6b7280"; }}>
                      {card.ctaLabel}
                    </button>
                  ) : (
                    <button onClick={() => onStartWithPlan(card.tier as "pro" | "ultra", card.scope)}
                      style={{ width: "100%", padding: "12px 0", borderRadius: 6, fontWeight: 700, fontSize: 14, color: A.ctaText, background: A.cta, border: "none", cursor: "pointer", transition: "opacity 0.2s" }}
                      onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.opacity = "0.88"; }}
                      onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.opacity = "1"; }}>
                      {card.ctaLabel}
                    </button>
                  )}
                  <div style={{ height: 1, background: A.divider, margin: "24px 0" }} />
                  <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                    {card.features.map((f) => {
                      const gift = f.startsWith("🎁");
                      return (
                        <li key={f} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, color: gift ? A.main : A.feat, lineHeight: 1.45, fontWeight: gift ? 600 : 400 }}>
                          <span style={{ color: gift ? undefined : A.main, fontWeight: 700, flexShrink: 0, fontSize: 14 }}>{gift ? "🎁" : "→"}</span>
                          {gift ? f.replace(/^🎁\s*/, "") : f}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}

          </div>
        </div>
      </section>

      {/* ════════════════ FAQ ════════════════ */}
      <section className="lp-section" style={{ padding: "100px 40px", background: "#0b0d0b" }}>
        <div style={{ maxWidth: 780, margin: "0 auto" }}>
          <div className="text-center lp-reveal" style={{ marginBottom: 56 }}>
            <p style={{ color: "#00e676", fontSize: 11, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 14 }}>{t.faqLabel}</p>
            <h2 className="font-bebas" style={{ fontSize: "clamp(2.5rem,5vw,4rem)", color: "#f0f0ff" }}>{t.faqTitle}</h2>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {faqItems.map((item, i) => {
              const open = faqOpen === i;
              return (
                <div key={i} className="lp-reveal" style={{ border: "1px solid rgba(255,255,255,0.07)", borderRadius: 14, overflow: "hidden", transition: "border-color 0.3s", borderColor: open ? "rgba(0,230,118,0.25)" : "rgba(255,255,255,0.07)" }}>
                  <button
                    onClick={() => setFaqOpen(open ? null : i)}
                    style={{ width: "100%", padding: "20px 24px", background: open ? "rgba(0,230,118,0.06)" : "transparent", border: "none", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", transition: "background 0.3s" }}>
                    <span style={{ color: "#f0f0ff", fontSize: 14, fontWeight: 600, textAlign: "left" }}>{item.q}</span>
                    <span style={{ color: "#00e676", fontSize: 18, fontWeight: 300, transition: "transform 0.3s", transform: open ? "rotate(45deg)" : "none", flexShrink: 0, marginLeft: 16 }}>+</span>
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
      <section className="lp-cta-section" style={{ position: "relative", overflow: "hidden", padding: isMobile ? "80px 24px" : "120px 60px", textAlign: "center", background: "#0b0d0b" }}>
        <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse 700px 500px at 50% 55%, rgba(0,230,118,0.04) 0%, transparent 65%)", pointerEvents: "none" }} />
        <div style={{ position: "relative", zIndex: 1 }}>
          <div className="lp-reveal">
            <p style={{ color: "#6b7280", fontSize: 11, fontWeight: 700, letterSpacing: "0.22em", textTransform: "uppercase", marginBottom: 28 }}>{t.ctaLabel}</p>
            <h2 className="font-bebas" style={{ fontSize: "clamp(3.5rem,8vw,7.5rem)", color: "#ffffff", lineHeight: 0.9, marginBottom: 12 }}>{t.ctaLine1}</h2>
            <h2 className="font-bebas" style={{ fontSize: "clamp(3.5rem,8vw,7.5rem)", color: "#00e676", lineHeight: 0.9, marginBottom: 48 }}>{t.ctaLine2}</h2>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, flexWrap: "wrap", marginBottom: 24 }}>
              <button onClick={onStart}
                style={{ background: "#00e676", color: "#0b0d0b", border: "none", borderRadius: 6, padding: "16px 48px", fontSize: 16, fontWeight: 700, cursor: "pointer", transition: "all 0.2s", letterSpacing: "0.01em" }}
                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "#00c853"; (e.currentTarget as HTMLButtonElement).style.transform = "translateY(-2px)"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "#00e676"; (e.currentTarget as HTMLButtonElement).style.transform = "none"; }}>
                {t.ctaBtn}
              </button>
              <button onClick={() => scrollTo("planos")}
                style={{ background: "transparent", color: "#6b7280", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 6, padding: "16px 32px", fontSize: 14, fontWeight: 600, cursor: "pointer", transition: "all 0.2s" }}
                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(0,230,118,0.35)"; (e.currentTarget as HTMLButtonElement).style.color = "#00e676"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(255,255,255,0.12)"; (e.currentTarget as HTMLButtonElement).style.color = "#6b7280"; }}>
                {lang === "pt" ? "Ver planos" : lang === "de" ? "Pläne ansehen" : lang === "es" ? "Ver planes" : "View plans"}
              </button>
            </div>
            <p style={{ color: "#3a3a52", fontSize: 12 }}>
              {lang === "pt" ? "✓ Grátis para começar · Sem cartão de crédito" : lang === "de" ? "✓ Kostenlos starten · Keine Kreditkarte erforderlich" : lang === "es" ? "✓ Gratis para empezar · Sin tarjeta de crédito" : "✓ Free to start · No credit card required"}
            </p>
          </div>
        </div>
      </section>

      {/* ════════════════ FOOTER ════════════════ */}
      <footer className="lp-footer" style={{ background: "#0b0d0b", borderTop: "1px solid rgba(255,255,255,0.05)", padding: "32px 40px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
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
                  {lang === "pt" ? "Entre em contato" : lang === "es" ? "Contáctanos" : "Contact us"}
                </p>
                <a
                  href="https://mail.google.com/mail/?view=cm&to=fccareermanager1@gmail.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setSupportOpen(false)}
                  style={{ display: "flex", alignItems: "center", gap: 8, color: "#4ade80", fontSize: 13, textDecoration: "none", fontWeight: 500, transition: "color 0.2s" }}
                  onMouseEnter={e => (e.currentTarget.style.color = "#22c55e")}
                  onMouseLeave={e => (e.currentTarget.style.color = "#4ade80")}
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
