import { useState } from "react";
import { getAiHeaders } from "@/lib/apiStorage";
import { useLang } from "@/hooks/useLang";

/** What the server read out of the club's moment (see api-server lib/clubMoment.ts). */
export interface ClubMomentResult {
  boardMood: number;
  boardReason: string;
  fanMood: number;
  fanReason: string;
  pressure: "baixa" | "media" | "alta";
  expectation: string;
  mediaTone: string;
  summary: string;
  /** The background line every writer (news, fans, board) receives. */
  backstory: string;
}

const COPY = {
  pt: {
    title: "Momento do clube",
    desc: "Opcional. Conte como o clube chega a esta temporada: a torcida, a diretoria e a imprensa vão começar a carreira sabendo disso.",
    placeholder: "Ex.: O Inter acabou de ser rebaixado para a Série B. A torcida está revoltada com a diretoria e o objetivo é voltar à Série A logo.",
    analyze: "Analisar momento",
    analyzing: "Analisando...",
    error: "Não foi possível analisar agora. Tente de novo ou siga sem.",
    board: "Diretoria",
    fans: "Torcida",
    pressure: "Pressão",
    expectation: "Expectativa",
    media: "Imprensa",
    clear: "Remover",
    adjust: "Ajuste as barras se quiser. O humor começa entre 25 e 75; depois, os resultados mandam.",
    p: { baixa: "baixa", media: "média", alta: "alta" },
    templates: [
      ["Rebaixado", "O clube acabou de ser rebaixado. A torcida está revoltada e a diretoria pressionada; o objetivo é voltar à divisão de cima na primeira tentativa."],
      ["Campeão", "O clube foi campeão na temporada passada. A torcida está em festa e a expectativa é repetir o título."],
      ["Crise financeira", "O clube vive uma crise financeira, com salários atrasados e pouco dinheiro para contratar. A torcida desconfia da diretoria."],
      ["Projeto novo", "Diretoria nova e técnico novo. Há esperança na torcida, mas também desconfiança depois de anos sem conquistas."],
      ["Recém-promovido", "O clube acabou de subir de divisão. A torcida está animada e o objetivo é se manter."],
    ],
  },
  en: {
    title: "Club moment",
    desc: "Optional. Describe how the club arrives at this season: fans, board and press will start the career knowing it.",
    placeholder: "E.g.: We were just relegated. The fans are furious with the board and the goal is to bounce straight back.",
    analyze: "Analyse moment",
    analyzing: "Analysing...",
    error: "Couldn't analyse it now. Try again or continue without it.",
    board: "Board",
    fans: "Fans",
    pressure: "Pressure",
    expectation: "Expectation",
    media: "Press",
    clear: "Remove",
    adjust: "Adjust the bars if you like. Moods start between 25 and 75; then results take over.",
    p: { baixa: "low", media: "medium", alta: "high" },
    templates: [
      ["Relegated", "The club was just relegated. The fans are furious and the board is under pressure; the goal is to go straight back up."],
      ["Champions", "The club won the title last season. The fans are celebrating and expect another one."],
      ["Financial crisis", "The club is in a financial crisis, with late wages and little money to sign players. The fans distrust the board."],
      ["New project", "New board and new manager. The fans are hopeful but wary after years without trophies."],
      ["Just promoted", "The club was just promoted. The fans are excited and the goal is to stay up."],
    ],
  },
} as const;

function Bar({ label, value, reason, onChange }: { label: string; value: number; reason: string; onChange: (v: number) => void }) {
  const color = value >= 60 ? "#22c55e" : value >= 40 ? "#eab308" : "#ef4444";
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between items-center">
        <span className="text-white/60 text-xs font-semibold uppercase tracking-wide">{label}</span>
        <span className="text-white font-bold text-sm tabular-nums">{value}/100</span>
      </div>
      <input
        type="range" min={25} max={75} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-2 rounded-full appearance-none cursor-pointer"
        style={{ background: `linear-gradient(to right, ${color} 0%, ${color} ${(value - 25) * 2}%, rgba(255,255,255,0.08) ${(value - 25) * 2}%, rgba(255,255,255,0.08) 100%)` }}
      />
      {reason && <p className="text-white/45 text-[11px] leading-snug italic">{reason}</p>}
    </div>
  );
}

export function ClubMomentCard({ clubName, league, season, value, onChange }: {
  clubName: string;
  league?: string;
  season?: string;
  value: ClubMomentResult | null;
  onChange: (m: ClubMomentResult | null) => void;
}) {
  const [lang] = useLang();
  const t = lang === "en" ? COPY.en : COPY.pt;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const analyze = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/careers/analyze-club-moment", {
        method: "POST",
        headers: getAiHeaders(),
        body: JSON.stringify({ description: text.trim(), clubName, league, season, lang }),
      });
      if (!res.ok) throw new Error(String(res.status));
      onChange(await res.json() as ClubMomentResult);
    } catch {
      setError(t.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl p-4 glass">
      <div className="flex items-start gap-2 mb-3">
        <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5" style={{ background: "rgba(var(--club-primary-rgb),0.15)" }}>
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="var(--club-primary)" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        </div>
        <div className="flex-1">
          <h3 className="text-white font-bold text-sm">{t.title}</h3>
          <p className="text-white/35 text-xs mt-0.5 leading-relaxed">{t.desc}</p>
        </div>
      </div>

      {value ? (
        <div className="flex flex-col gap-3">
          <p className="text-white/75 text-sm leading-relaxed">{value.summary}</p>
          <Bar label={t.board} value={value.boardMood} reason={value.boardReason} onChange={(v) => onChange({ ...value, boardMood: v })} />
          <Bar label={t.fans} value={value.fanMood} reason={value.fanReason} onChange={(v) => onChange({ ...value, fanMood: v })} />
          <div className="grid gap-1 text-xs text-white/55">
            <p><span className="text-white/35">{t.pressure}:</span> {t.p[value.pressure]}</p>
            {value.expectation && <p><span className="text-white/35">{t.expectation}:</span> {value.expectation}</p>}
            {value.mediaTone && <p><span className="text-white/35">{t.media}:</span> {value.mediaTone}</p>}
          </div>
          <div className="flex items-center justify-between gap-2">
            <p className="text-white/30 text-[11px]">{t.adjust}</p>
            <button onClick={() => onChange(null)} className="text-xs text-white/45 hover:text-white px-2 py-1 rounded-lg glass glass-hover">{t.clear}</button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {t.templates.map(([label, tpl]) => (
              <button key={label} onClick={() => setText(tpl)}
                className="text-xs px-2.5 py-1 rounded-full transition-all hover:scale-105 active:scale-95"
                style={{ background: "rgba(var(--club-primary-rgb),0.08)", border: "1px solid rgba(var(--club-primary-rgb),0.18)", color: "var(--club-primary)" }}>
                {label}
              </button>
            ))}
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t.placeholder}
            rows={3}
            className="w-full rounded-xl px-3 py-2.5 text-sm text-white resize-none outline-none placeholder-white/20"
            style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", lineHeight: 1.6 }}
          />
          <div className="mt-2 flex items-center gap-2">
            <button onClick={analyze} disabled={busy || !text.trim()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-50"
              style={{ background: "rgba(var(--club-primary-rgb),0.15)", border: "1px solid rgba(var(--club-primary-rgb),0.3)", color: "var(--club-primary)" }}>
              {busy && <div className="w-3 h-3 rounded-full border-2 border-current/30 border-t-current animate-spin" />}
              {busy ? t.analyzing : t.analyze}
            </button>
            {error && <p className="text-red-400 text-xs">{error}</p>}
          </div>
        </>
      )}
    </div>
  );
}
