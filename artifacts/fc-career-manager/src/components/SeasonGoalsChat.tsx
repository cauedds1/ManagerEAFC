import { useState, useRef, useEffect } from "react";
import { useLang } from "@/hooks/useLang";
import { getAiHeaders } from "@/lib/apiStorage";
import {
  getSeasonObjectives, saveSeasonObjectives, generateObjectiveId,
  type SeasonObjective, type ObjectiveType,
} from "@/lib/seasonObjectivesStorage";

/**
 * Setting the season's objectives by talking to the coaching staff.
 *
 * The objectives already existed, but the only way to get one was a form: the
 * user typed a target per competition and nobody argued. An assistant manager
 * who never disagrees is not an assistant manager, and a target nobody
 * questioned is not really a target.
 *
 * ── Nothing is saved behind the user's back ──
 *
 * The staff proposes; the user accepts. The board judges the manager on these
 * objectives and docks its patience when one fails, so an objective that
 * appeared on its own — from a conversation the user was only thinking out
 * loud in — would be a penalty they never agreed to.
 *
 * Proposals arrive already checked by the server against the competitions the
 * season holds and the vocabulary the objective engine can evaluate, so
 * anything shown here is something the app can actually follow.
 */

interface ProposedGoal {
  type: ObjectiveType;
  competition?: string;
  target: string;
}

interface Message {
  role: "user" | "staff";
  content: string;
  /** Proposals that arrived with this reply, and whether they were taken. */
  proposals?: ProposedGoal[];
  accepted?: boolean;
}

const COPY = {
  pt: {
    title: "Metas da temporada",
    subtitle: "Converse com a comissão técnica sobre o que esta temporada deve ser",
    placeholder: "O que você espera desta temporada?",
    send: "Enviar",
    thinking: "Pensando…",
    proposalsTitle: "Metas propostas",
    accept: "Definir estas metas",
    accepted: "Metas definidas",
    discarded: (n: number) => n === 1
      ? "1 meta mencionada não pôde ser cadastrada (competição ou alvo fora do que o sistema acompanha)."
      : `${n} metas mencionadas não puderam ser cadastradas (competição ou alvo fora do que o sistema acompanha).`,
    current: "Metas atuais",
    none: "Nenhuma meta definida ainda.",
    failed: "Não consegui falar com a comissão técnica. Tente de novo.",
    replaces: "Isto substitui as metas atuais desta temporada.",
    empty: "Comece dizendo o que você quer desta temporada — ou pergunte o que seria realista.",
  },
  en: {
    title: "Season objectives",
    subtitle: "Talk to your coaching staff about what this season should be",
    placeholder: "What do you expect from this season?",
    send: "Send",
    thinking: "Thinking…",
    proposalsTitle: "Proposed objectives",
    accept: "Set these objectives",
    accepted: "Objectives set",
    discarded: (n: number) => n === 1
      ? "1 objective mentioned could not be set up (competition or target outside what the app tracks)."
      : `${n} objectives mentioned could not be set up (competition or target outside what the app tracks).`,
    current: "Current objectives",
    none: "No objectives set yet.",
    failed: "I could not reach the coaching staff. Try again.",
    replaces: "This replaces the current objectives for this season.",
    empty: "Start by saying what you want from this season — or ask what would be realistic.",
  },
  de: {
    title: "Saisonziele",
    subtitle: "Sprich mit deinem Trainerstab darüber, was diese Saison werden soll",
    placeholder: "Was erwartest du von dieser Saison?",
    send: "Senden",
    thinking: "Denkt nach…",
    proposalsTitle: "Vorgeschlagene Ziele",
    accept: "Diese Ziele festlegen",
    accepted: "Ziele festgelegt",
    discarded: (n: number) => n === 1
      ? "1 genanntes Ziel konnte nicht angelegt werden (Wettbewerb oder Vorgabe außerhalb dessen, was die App verfolgt)."
      : `${n} genannte Ziele konnten nicht angelegt werden (Wettbewerb oder Vorgabe außerhalb dessen, was die App verfolgt).`,
    current: "Aktuelle Ziele",
    none: "Noch keine Ziele festgelegt.",
    failed: "Ich konnte den Trainerstab nicht erreichen. Versuch es noch einmal.",
    replaces: "Das ersetzt die aktuellen Ziele dieser Saison.",
    empty: "Sag zuerst, was du von dieser Saison willst — oder frag, was realistisch wäre.",
  },
  es: {
    title: "Objetivos de la temporada",
    subtitle: "Habla con tu cuerpo técnico sobre lo que debe ser esta temporada",
    placeholder: "¿Qué esperas de esta temporada?",
    send: "Enviar",
    thinking: "Pensando…",
    proposalsTitle: "Objetivos propuestos",
    accept: "Fijar estos objetivos",
    accepted: "Objetivos fijados",
    discarded: (n: number) => n === 1
      ? "1 objetivo mencionado no se pudo registrar (competición u objetivo fuera de lo que la app sigue)."
      : `${n} objetivos mencionados no se pudieron registrar (competición u objetivo fuera de lo que la app sigue).`,
    current: "Objetivos actuales",
    none: "Aún no hay objetivos fijados.",
    failed: "No pude hablar con el cuerpo técnico. Inténtalo de nuevo.",
    replaces: "Esto sustituye los objetivos actuales de esta temporada.",
    empty: "Empieza diciendo qué quieres de esta temporada — o pregunta qué sería realista.",
  },
} as const;

export interface SeasonGoalsChatProps {
  seasonId: string;
  /** The same object the boardroom sends to every AI route. */
  context: Record<string, unknown>;
  competitions: string[];
  staffName?: string;
  staffRole?: string;
  onClose: () => void;
}

export function SeasonGoalsChat({
  seasonId, context, competitions, staffName, staffRole, onClose,
}: SeasonGoalsChatProps) {
  const [lang] = useLang();
  const c = COPY[lang as keyof typeof COPY] ?? COPY.pt;

  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [discarded, setDiscarded] = useState(0);
  const [goals, setGoals] = useState<SeasonObjective[]>(() => getSeasonObjectives(seasonId));
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  const send = async () => {
    const text = draft.trim();
    if (!text || busy) return;

    setDraft("");
    setError("");
    setBusy(true);
    // The user's line goes up immediately; waiting for the round trip to show
    // it makes the window feel broken on a slow connection.
    const history = messages.map((m) => ({
      role: m.role === "user" ? ("user" as const) : ("character" as const),
      content: m.content,
    }));
    setMessages((prev) => [...prev, { role: "user", content: text }]);

    try {
      const res = await fetch("/api/diretoria/season-goals", {
        method: "POST",
        headers: getAiHeaders(),
        body: JSON.stringify({
          message: text,
          history,
          context,
          competitions,
          staffName,
          staffRole,
          existingGoals: goals.map((g) => ({ type: g.type, competition: g.competition, target: g.target })),
          lang,
        }),
      });
      if (!res.ok) throw new Error("goals_failed");

      const data = await res.json() as {
        reply: string;
        proposals?: ProposedGoal[];
        discarded?: number;
      };

      setDiscarded(data.discarded ?? 0);
      setMessages((prev) => [...prev, {
        role: "staff",
        content: data.reply,
        proposals: data.proposals && data.proposals.length > 0 ? data.proposals : undefined,
      }]);
    } catch {
      setError(c.failed);
    } finally {
      setBusy(false);
    }
  };

  /**
   * Takes the proposals of one reply.
   *
   * The season's objectives are replaced rather than appended to: two targets
   * for the same competition contradict each other, and the engine would mark
   * both. The button says so.
   */
  const accept = (index: number) => {
    const proposals = messages[index]?.proposals;
    if (!proposals) return;

    const next: SeasonObjective[] = proposals.map((p) => ({
      id: generateObjectiveId(),
      type: p.type,
      competition: p.competition,
      target: p.target,
      status: "pending",
    }));

    saveSeasonObjectives(seasonId, next);
    setGoals(next);
    setMessages((prev) => prev.map((m, i) => (i === index ? { ...m, accepted: true } : m)));
  };

  return (
    <div className="flex flex-col h-full">
      <div className="px-5 py-4 flex items-start justify-between gap-3" style={{ borderBottom: "1px solid var(--surface-border)" }}>
        <div>
          <h3 className="text-white font-bold text-base">{c.title}</h3>
          <p className="text-white/40 text-xs mt-0.5">{c.subtitle}</p>
        </div>
        <button
          onClick={onClose}
          className="text-white/40 hover:text-white/80 transition-colors flex-shrink-0 p-1"
          aria-label="Fechar"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* What the season is committed to right now, so the conversation has a
          starting point the user can see. */}
      <div className="px-5 py-3" style={{ borderBottom: "1px solid var(--surface-border)" }}>
        <p className="text-xs text-white/35 font-semibold uppercase tracking-wider mb-2">{c.current}</p>
        {goals.length === 0 ? (
          <p className="text-white/30 text-xs">{c.none}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {goals.map((g) => (
              <span
                key={g.id}
                className="text-xs px-2.5 py-1 rounded-lg text-white/70"
                style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)" }}
              >
                {g.competition ? `${g.competition}: ` : ""}{g.target}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
        {messages.length === 0 && (
          <p className="text-white/30 text-sm text-center py-8">{c.empty}</p>
        )}

        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div className="max-w-[85%] space-y-2">
              <div
                className="rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap"
                style={m.role === "user"
                  ? { background: "var(--club-gradient)", color: "#fff" }
                  : { background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.85)" }}
              >
                {m.content}
              </div>

              {m.proposals && (
                <div
                  className="rounded-xl p-3 space-y-2"
                  style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(var(--club-primary-rgb),0.25)" }}
                >
                  <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--club-primary)" }}>
                    {c.proposalsTitle}
                  </p>
                  <ul className="space-y-1">
                    {m.proposals.map((p, j) => (
                      <li key={j} className="text-white/75 text-sm">
                        • {p.competition ? `${p.competition}: ` : ""}<strong>{p.target}</strong>
                      </li>
                    ))}
                  </ul>
                  {m.accepted ? (
                    <p className="text-xs font-semibold" style={{ color: "var(--club-primary)" }}>✓ {c.accepted}</p>
                  ) : (
                    <>
                      <p className="text-white/35 text-[11px] leading-snug">{c.replaces}</p>
                      <button
                        onClick={() => accept(i)}
                        className="w-full py-2 rounded-lg text-xs font-bold text-white transition-all hover:opacity-90 active:scale-[0.98]"
                        style={{ background: "var(--club-gradient)" }}
                      >
                        {c.accept}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {/* Said once, under the latest reply: the staff talked about something
            the app cannot follow, and silently showing fewer goals than the
            text promised would look like a bug. */}
        {discarded > 0 && !busy && (
          <p className="text-white/35 text-xs text-center">{c.discarded(discarded)}</p>
        )}

        {busy && <p className="text-white/35 text-sm">{c.thinking}</p>}
        {error && <p className="text-red-300/80 text-sm">{error}</p>}
        <div ref={endRef} />
      </div>

      <div className="px-5 py-4 flex gap-2" style={{ borderTop: "1px solid var(--surface-border)" }}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
          placeholder={c.placeholder}
          disabled={busy}
          className="flex-1 px-3 py-3 rounded-xl text-white text-sm placeholder-white/20 focus:outline-none glass disabled:opacity-50"
          style={{ border: "1px solid var(--surface-border)", background: "rgba(255,255,255,0.05)" }}
        />
        <button
          onClick={() => void send()}
          disabled={busy || !draft.trim()}
          className="px-5 py-3 rounded-xl text-sm font-bold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-30 disabled:cursor-not-allowed"
          style={{ background: "var(--club-gradient)" }}
        >
          {c.send}
        </button>
      </div>
    </div>
  );
}

export default SeasonGoalsChat;
