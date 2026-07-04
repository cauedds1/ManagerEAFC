// Shared plan catalog for the Player and Total plans (the Manager plans keep
// their existing copy — we only append a courtesy line to them). Consumed by
// the landing pricing section and the signup plan selector so both stay in sync.

export type PlanMode = "manager" | "player" | "total";
export type Tier = "free" | "pro" | "ultra";
type Region = "brl" | "eur" | "usd";

const L = (pt: string, en: string, de: string, es: string): Record<string, string> => ({ pt, en, de, es });
function pick(m: Record<string, string>, lang: string): string { return m[lang] ?? m.pt; }

export interface PriceLabel { whole: string; dec: string; }

// whole/dec split matches the landing's font treatment (big whole, small dec).
const PRICES: Record<Exclude<PlanMode, "manager">, Record<Tier, Record<Region, PriceLabel>>> = {
  player: {
    free:  { brl: { whole: "R$0", dec: "" }, eur: { whole: "€0", dec: "" }, usd: { whole: "$0", dec: "" } },
    pro:   { brl: { whole: "R$9",  dec: ",90" }, eur: { whole: "€3",  dec: ",49" }, usd: { whole: "$3",  dec: ".49" } },
    ultra: { brl: { whole: "R$24", dec: ",90" }, eur: { whole: "€6",  dec: ",99" }, usd: { whole: "$6",  dec: ".99" } },
  },
  total: {
    free:  { brl: { whole: "R$0", dec: "" }, eur: { whole: "€0", dec: "" }, usd: { whole: "$0", dec: "" } },
    pro:   { brl: { whole: "R$22", dec: ",90" }, eur: { whole: "€7",  dec: ",99" }, usd: { whole: "$7",  dec: ".99" } },
    ultra: { brl: { whole: "R$59", dec: ",90" }, eur: { whole: "€15", dec: ",99" }, usd: { whole: "$15", dec: ".99" } },
  },
};

export interface PlanCardData {
  tier: Tier;
  scope: PlanMode;
  forWho: string;
  price: PriceLabel;
  badge?: string;
  accent: "green" | "amber" | "purple";
  features: string[];
  ctaLabel: string;
}

function priceFor(scope: "player" | "total", tier: Tier, region: Region): PriceLabel {
  return PRICES[scope][tier][region] ?? PRICES[scope][tier].usd;
}

const MOST_POPULAR = L("Mais popular", "Most popular", "Am beliebtesten", "Más popular");

// ── Player Mode plans ───────────────────────────────────────────────────────
export function playerCards(lang: string, region: Region): PlanCardData[] {
  return [
    {
      tier: "free", scope: "player", accent: "green",
      forWho: pick(L("Grátis para sempre", "Free forever", "Für immer gratis", "Gratis para siempre"), lang),
      price: priceFor("player", "free", region),
      ctaLabel: pick(L("Criar meu jogador", "Create my player", "Spieler erstellen", "Crear mi jugador"), lang),
      features: [
        pick(L("1 carreira de jogador", "1 player career", "1 Spielerkarriere", "1 carrera de jugador"), lang),
        pick(L("3 gerações de IA por dia (Gemini Flash)", "3 AI generations per day (Gemini Flash)", "3 KI-Generierungen/Tag (Gemini Flash)", "3 generaciones de IA por día (Gemini Flash)"), lang),
        pick(L("Registro de partidas com stats detalhados", "Match logging with detailed stats", "Spielerfassung mit Detailstats", "Registro de partidos con stats detalladas"), lang),
        pick(L("Atributos, evolução e conquistas", "Attributes, growth and awards", "Attribute, Entwicklung und Erfolge", "Atributos, evolución y logros"), lang),
        pick(L("Notícias, redes sociais e agente com IA", "AI news, social feed and agent", "KI-News, Social-Feed und Agent", "Noticias, redes y agente con IA"), lang),
        pick(L("PWA · iOS & Android · sem loja", "PWA · iOS & Android · no App Store", "PWA · iOS & Android · ohne Store", "PWA · iOS & Android · sin tienda"), lang),
      ],
    },
    {
      tier: "pro", scope: "player", accent: "green", badge: pick(MOST_POPULAR, lang),
      forWho: pick(L("Para quem leva a sério", "For those who take it seriously", "Für Ambitionierte", "Para quien va en serio"), lang),
      price: priceFor("player", "pro", region),
      ctaLabel: pick(L("Quero o Jogador Pro →", "Get Player Pro →", "Spieler Pro holen →", "Quiero Jugador Pro →"), lang),
      features: [
        pick(L("Até 5 carreiras de jogador", "Up to 5 player careers", "Bis zu 5 Spielerkarrieren", "Hasta 5 carreras de jugador"), lang),
        pick(L("20 gerações de IA por dia (Gemini Flash)", "20 AI generations per day (Gemini Flash)", "20 KI-Generierungen/Tag (Gemini Flash)", "20 generaciones de IA por día (Gemini Flash)"), lang),
        pick(L("Portais de notícias personalizados", "Custom news portals", "Eigene News-Portale", "Portales de noticias personalizados"), lang),
        pick(L("Feed de redes sociais reagindo a você", "Social feed reacting to you", "Social-Feed, der auf dich reagiert", "Feed social que reacciona a ti"), lang),
        pick(L("Agente, técnico e vestiário com IA", "AI agent, coach and locker room", "KI-Agent, Trainer und Kabine", "Agente, entrenador y vestuario con IA"), lang),
        pick(L("Recordes, clubes e histórico completo", "Records, clubs and full history", "Rekorde, Vereine und Verlauf", "Récords, clubes e historial completo"), lang),
        pick(L("Tudo do Free incluso", "Everything in Free included", "Alles aus Free enthalten", "Todo lo del Free incluido"), lang),
        pick(L("🎁 Cortesia no Modo Treinador: 2 carreiras + 6 IA/dia", "🎁 Manager Mode courtesy: 2 careers + 6 AI/day", "🎁 Trainer-Modus-Bonus: 2 Karrieren + 6 KI/Tag", "🎁 Cortesía Modo Entrenador: 2 carreras + 6 IA/día"), lang),
      ],
    },
    {
      tier: "ultra", scope: "player", accent: "amber",
      forWho: pick(L("Para os obcecados", "For the obsessed", "Für die Besessenen", "Para los obsesionados"), lang),
      price: priceFor("player", "ultra", region),
      ctaLabel: pick(L("Quero o Jogador Ultra →", "Get Player Ultra →", "Spieler Ultra holen →", "Quiero Jugador Ultra →"), lang),
      features: [
        pick(L("Carreiras de jogador ilimitadas", "Unlimited player careers", "Unbegrenzte Spielerkarrieren", "Carreras de jugador ilimitadas"), lang),
        pick(L("IA ilimitada · GPT-4.1 (mais detalhada)", "Unlimited AI · GPT-4.1 (more detailed)", "Unbegrenzte KI · GPT-4.1 (detaillierter)", "IA ilimitada · GPT-4.1 (más detallada)"), lang),
        pick(L("Notícias e redes mais ricas e dramáticas", "Richer, more dramatic news and social", "Reichere, dramatischere News und Social", "Noticias y redes más ricas y dramáticas"), lang),
        pick(L("Portais de notícias personalizados", "Custom news portals", "Eigene News-Portale", "Portales de noticias personalizados"), lang),
        pick(L("Agente, técnico e vestiário premium", "Premium agent, coach and locker room", "Premium-Agent, Trainer und Kabine", "Agente, entrenador y vestuario premium"), lang),
        pick(L("Recordes, clubes e prêmios completos", "Full records, clubs and awards", "Vollständige Rekorde, Vereine, Titel", "Récords, clubes y premios completos"), lang),
        pick(L("📷 Scanner de stats por foto", "📷 AI stats scanner from photos", "📷 KI-Statistik-Scanner per Foto", "📷 Escáner de stats por foto"), lang),
        pick(L("Tudo do Pro incluso", "Everything in Pro included", "Alles aus Pro enthalten", "Todo lo del Pro incluido"), lang),
        pick(L("🎁 Cortesia no Modo Treinador: 3 carreiras + 10 IA/dia", "🎁 Manager Mode courtesy: 3 careers + 10 AI/day", "🎁 Trainer-Modus-Bonus: 3 Karrieren + 10 KI/Tag", "🎁 Cortesía Modo Entrenador: 3 carreras + 10 IA/día"), lang),
      ],
    },
  ];
}

// ── Total plans (both modes) ────────────────────────────────────────────────
export function totalCards(lang: string, region: Region): PlanCardData[] {
  return [
    {
      tier: "free", scope: "total", accent: "green",
      forWho: pick(L("Grátis para sempre", "Free forever", "Für immer gratis", "Gratis para siempre"), lang),
      price: priceFor("total", "free", region),
      ctaLabel: pick(L("Começar grátis", "Start free", "Kostenlos starten", "Empezar gratis"), lang),
      features: [
        pick(L("1 carreira em cada modo", "1 career in each mode", "1 Karriere pro Modus", "1 carrera en cada modo"), lang),
        pick(L("3 gerações de IA por dia em cada modo", "3 AI generations per day in each mode", "3 KI-Generierungen/Tag pro Modus", "3 generaciones de IA por día en cada modo"), lang),
        pick(L("Modo Treinador: elenco, finanças, troféus", "Manager Mode: squad, finances, trophies", "Trainer-Modus: Kader, Finanzen, Titel", "Modo Entrenador: plantilla, finanzas, trofeos"), lang),
        pick(L("Modo Jogador: partidas, atributos, evolução", "Player Mode: matches, attributes, growth", "Spieler-Modus: Spiele, Attribute, Entwicklung", "Modo Jugador: partidos, atributos, evolución"), lang),
        pick(L("Notícias e IA básicas nos dois modos", "Basic news and AI in both modes", "Basis-News und KI in beiden Modi", "Noticias e IA básicas en ambos modos"), lang),
        pick(L("PWA · iOS & Android · sem loja", "PWA · iOS & Android · no App Store", "PWA · iOS & Android · ohne Store", "PWA · iOS & Android · sin tienda"), lang),
      ],
    },
    {
      tier: "pro", scope: "total", accent: "green", badge: pick(MOST_POPULAR, lang),
      forWho: pick(L("Os dois modos, um preço", "Both modes, one price", "Beide Modi, ein Preis", "Ambos modos, un precio"), lang),
      price: priceFor("total", "pro", region),
      ctaLabel: pick(L("Quero o Total Pro →", "Get Total Pro →", "Total Pro holen →", "Quiero Total Pro →"), lang),
      features: [
        pick(L("Modo Treinador Pro completo", "Full Manager Pro", "Voller Trainer Pro", "Modo Entrenador Pro completo"), lang),
        pick(L("Modo Jogador Pro completo", "Full Player Pro", "Voller Spieler Pro", "Modo Jugador Pro completo"), lang),
        pick(L("Até 5 carreiras em cada modo", "Up to 5 careers in each mode", "Bis zu 5 Karrieren pro Modus", "Hasta 5 carreras en cada modo"), lang),
        pick(L("20 gerações de IA por dia em cada modo", "20 AI generations per day in each mode", "20 KI-Generierungen/Tag pro Modus", "20 generaciones de IA por día en cada modo"), lang),
        pick(L("Diretoria (treinador) + portais (jogador)", "Board (manager) + portals (player)", "Vorstand (Trainer) + Portale (Spieler)", "Directiva (entrenador) + portales (jugador)"), lang),
        pick(L("Momentos · 200MB de armazenamento", "Moments · 200MB storage", "Momente · 200MB Speicher", "Momentos · 200MB de almacenamiento"), lang),
        pick(L("Notícias, redes e agentes com IA nos 2 modos", "AI news, social and agents in both modes", "KI-News, Social und Agenten in beiden Modi", "Noticias, redes y agentes con IA en los 2 modos"), lang),
        pick(L("💚 Mais barato que assinar os dois separados", "💚 Cheaper than subscribing to both separately", "💚 Günstiger als beide einzeln", "💚 Más barato que suscribir ambos por separado"), lang),
      ],
    },
    {
      tier: "ultra", scope: "total", accent: "purple",
      forWho: pick(L("Tudo, sem limites", "Everything, no limits", "Alles, ohne Grenzen", "Todo, sin límites"), lang),
      price: priceFor("total", "ultra", region),
      ctaLabel: pick(L("Quero o Total Ultra →", "Get Total Ultra →", "Total Ultra holen →", "Quiero Total Ultra →"), lang),
      features: [
        pick(L("Modo Treinador Ultra completo", "Full Manager Ultra", "Voller Trainer Ultra", "Modo Entrenador Ultra completo"), lang),
        pick(L("Modo Jogador Ultra completo", "Full Player Ultra", "Voller Spieler Ultra", "Modo Jugador Ultra completo"), lang),
        pick(L("Carreiras ilimitadas nos dois modos", "Unlimited careers in both modes", "Unbegrenzte Karrieren in beiden Modi", "Carreras ilimitadas en ambos modos"), lang),
        pick(L("IA ilimitada · GPT-4.1 nos dois modos", "Unlimited AI · GPT-4.1 in both modes", "Unbegrenzte KI · GPT-4.1 in beiden Modi", "IA ilimitada · GPT-4.1 en ambos modos"), lang),
        pick(L("Notícias automáticas + rumores (treinador)", "Automatic news + rumours (manager)", "Auto-News + Gerüchte (Trainer)", "Noticias automáticas + rumores (entrenador)"), lang),
        pick(L("Portais de notícias personalizados nos 2 modos", "Custom news portals in both modes", "Eigene News-Portale in beiden Modi", "Portales personalizados en los 2 modos"), lang),
        pick(L("📷 Scanner de stats por foto", "📷 AI stats scanner from photos", "📷 KI-Statistik-Scanner per Foto", "📷 Escáner de stats por foto"), lang),
        pick(L("Momentos · 500MB de armazenamento", "Moments · 500MB storage", "Momente · 500MB Speicher", "Momentos · 500MB de almacenamiento"), lang),
        pick(L("👑 Melhor custo-benefício — tudo desbloqueado", "👑 Best value — everything unlocked", "👑 Bestes Preis-Leistungs-Verhältnis", "👑 Mejor relación calidad-precio"), lang),
      ],
    },
  ];
}

// Courtesy line appended to the EXISTING manager plan cards (their own copy is
// left untouched — this is the only addition).
export function managerCourtesyLine(tier: "pro" | "ultra", lang: string): string {
  return tier === "pro"
    ? pick(L("🎁 Cortesia no Modo Jogador: 2 carreiras + 6 IA/dia", "🎁 Player Mode courtesy: 2 careers + 6 AI/day", "🎁 Spieler-Modus-Bonus: 2 Karrieren + 6 KI/Tag", "🎁 Cortesía Modo Jugador: 2 carreras + 6 IA/día"), lang)
    : pick(L("🎁 Cortesia no Modo Jogador: 3 carreiras + 10 IA/dia", "🎁 Player Mode courtesy: 3 careers + 10 AI/day", "🎁 Spieler-Modus-Bonus: 3 Karrieren + 10 KI/Tag", "🎁 Cortesía Modo Jugador: 3 carreras + 10 IA/día"), lang);
}

export interface ModeTab { id: PlanMode; label: string; icon: string; }
export function planModeTabs(lang: string): ModeTab[] {
  return [
    { id: "manager", icon: "🧑‍💼", label: pick(L("Modo Treinador", "Manager Mode", "Trainer-Modus", "Modo Entrenador"), lang) },
    { id: "player",  icon: "🎮", label: pick(L("Modo Jogador", "Player Mode", "Spieler-Modus", "Modo Jugador"), lang) },
    { id: "total",   icon: "⭐", label: pick(L("Total", "Total", "Total", "Total"), lang) },
  ];
}
