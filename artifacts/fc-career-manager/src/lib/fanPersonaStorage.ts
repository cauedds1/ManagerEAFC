export interface FanPersona {
  username: string;
  displayName: string;
  personality: string;
  trait: string;
  recentComment?: string;
  recentPostTitle?: string;
}

const personaStorageKey = (careerId: string) => `fc-fan-personas-${careerId}`;

const PERSONA_ARCHETYPES: Omit<FanPersona, "recentComment" | "recentPostTitle">[] = [
  { username: "@torcedorfiel99",    displayName: "Ricardo Mota",     personality: "leal",       trait: "Defende o clube e o técnico em qualquer situação. Nunca abandona o time, mesmo nas piores fases." },
  { username: "@corneteiro_fc",     displayName: "Marcos Andrade",   personality: "critico",    trait: "Cobra resultados sempre. Exigente, impaciente, nunca totalmente satisfeito." },
  { username: "@analistadavaranda", displayName: "Felipe Borges",    personality: "analitico",  trait: "Usa táticas e dados para comentar. Tom equilibrado e racional. Raramente se emociona." },
  { username: "@ironiconatorcida",  displayName: "Fernanda Lopes",   personality: "ironico",    trait: "Irônica e sarcástica. Zoeira inteligente, nunca celebra demais — sempre tem um alfinete." },
  { username: "@eterno_otimista",   displayName: "Bruno Carvalho",   personality: "otimista",   trait: "Sempre vê o lado positivo. Até na derrota encontra motivos de esperança e confiança." },
  { username: "@saudosista_fiel",   displayName: "José Almeida",     personality: "saudosista", trait: "Veterano de 60 anos de torcida. Compara tudo com o passado do clube, sempre com saudade." },
  { username: "@pressaodatorcida",  displayName: "Camila Ramos",     personality: "pessimista", trait: "Sempre espera o pior. Desconfiada de promessas e do técnico. Nunca acredita até ver." },
  { username: "@zeroquatorze_",     displayName: "Gabriel Santos",   personality: "zoeiro",     trait: "Humor e memes. Transforma qualquer situação em piada. Nunca leva nada muito a sério." },
  { username: "@menina_do_futebol", displayName: "Leticia Vieira",   personality: "apaixonada", trait: "Apaixonada pelo clube acima de tudo. Eufórica nas vitórias, arrasada nas derrotas." },
  { username: "@analista_externo",  displayName: "Paulo Henrique",   personality: "neutro",     trait: "Segue vários clubes. Analisa sem paixão, com contexto de campeonato e mercado." },
];

export function getFanPersonas(careerId: string): FanPersona[] {
  try {
    const raw = localStorage.getItem(personaStorageKey(careerId));
    if (raw) {
      const stored = JSON.parse(raw) as FanPersona[];
      return PERSONA_ARCHETYPES.map((archetype) => {
        const found = stored.find((s) => s.username === archetype.username);
        return found
          ? { ...archetype, recentComment: found.recentComment, recentPostTitle: found.recentPostTitle }
          : { ...archetype };
      });
    }
    return PERSONA_ARCHETYPES.map((a) => ({ ...a }));
  } catch {
    return PERSONA_ARCHETYPES.map((a) => ({ ...a }));
  }
}

export function updatePersonaComment(
  careerId: string,
  username: string,
  comment: string,
  postTitle: string,
): void {
  try {
    const personas = getFanPersonas(careerId);
    const updated = personas.map((p) =>
      p.username === username
        ? { ...p, recentComment: comment.slice(0, 160), recentPostTitle: postTitle.slice(0, 80) }
        : p,
    );
    localStorage.setItem(personaStorageKey(careerId), JSON.stringify(updated));
  } catch {}
}
