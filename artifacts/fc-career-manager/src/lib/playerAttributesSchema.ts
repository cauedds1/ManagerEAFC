import type { Lang } from "@/lib/i18n";

export interface AttrDef {
  key: string;
  abbr: string;
  label: Record<Lang, string>;
  desc: Record<Lang, string>;
}

export interface AttrCategory {
  id: string;
  color: string;
  rgb: string;
  label: Record<Lang, string>;
  attrs: AttrDef[];
}

const L = (pt: string, en: string, de: string, es: string): Record<Lang, string> => ({ pt, en, de, es });

export const ATTR_CATEGORIES: AttrCategory[] = [
  {
    id: "conducao", color: "#22d3ee", rgb: "34,211,238",
    label: L("Condução", "Dribbling", "Dribbling", "Regate"),
    attrs: [
      { key: "agility", abbr: "AGI", label: L("Agilidade", "Agility", "Agilität", "Agilidad"), desc: L("Velocidade para mudar de direção.", "Speed at changing direction.", "Tempo beim Richtungswechsel.", "Velocidad para cambiar de dirección.") },
      { key: "balance", abbr: "EQU", label: L("Equilíbrio", "Balance", "Balance", "Equilibrio"), desc: L("Estabilidade ao disputar a bola.", "Stability when challenged.", "Stabilität im Zweikampf.", "Estabilidad al disputar.") },
      { key: "reactions", abbr: "REA", label: L("Reação", "Reactions", "Reaktion", "Reacción"), desc: L("Rapidez para reagir a lances.", "How fast you react to play.", "Reaktionsschnelligkeit.", "Rapidez para reaccionar.") },
      { key: "ballControl", abbr: "CDB", label: L("Contr. bola", "Ball control", "Ballkontrolle", "Control balón"), desc: L("Domínio ao receber a bola.", "Control when receiving.", "Kontrolle bei Annahme.", "Control al recibir.") },
      { key: "dribbling", abbr: "COND", label: L("Condução", "Dribbling", "Dribbling", "Conducción"), desc: L("Controle com a bola nos pés.", "Control while dribbling.", "Kontrolle beim Dribbeln.", "Control en conducción.") },
      { key: "composure", abbr: "FRI", label: L("Frieza", "Composure", "Nervenstärke", "Serenidad"), desc: L("Calma sob pressão.", "Calm under pressure.", "Ruhe unter Druck.", "Calma bajo presión.") },
    ],
  },
  {
    id: "finalizacao", color: "#f87171", rgb: "248,113,113",
    label: L("Finalização", "Shooting", "Schießen", "Tiro"),
    attrs: [
      { key: "attPosition", abbr: "POS", label: L("Pos. ataque", "Att. position", "Stellungsspiel", "Posición at."), desc: L("Posicionamento no ataque.", "Attacking positioning.", "Offensive Positionierung.", "Posicionamiento ofensivo.") },
      { key: "finishing", abbr: "FIN", label: L("Finalização", "Finishing", "Abschluss", "Definición"), desc: L("Precisão ao finalizar.", "Accuracy when finishing.", "Genauigkeit beim Abschluss.", "Precisión al definir.") },
      { key: "shotPower", abbr: "FCH", label: L("F. do chute", "Shot power", "Schusskraft", "Potencia"), desc: L("Força aplicada no chute.", "Power behind shots.", "Schusskraft.", "Potencia del tiro.") },
      { key: "longShots", abbr: "LON", label: L("Ch. de longe", "Long shots", "Distanzschuss", "Tiros lejos"), desc: L("Precisão em chutes de longe.", "Accuracy from distance.", "Genauigkeit aus Distanz.", "Precisión a distancia.") },
      { key: "volleys", abbr: "VOL", label: L("Voleio", "Volleys", "Volleys", "Voleas"), desc: L("Finalização sem deixar quicar.", "Striking the ball in the air.", "Direktabnahme.", "Golpeo al aire.") },
      { key: "penalties", abbr: "PEN", label: L("Pênaltis", "Penalties", "Elfmeter", "Penaltis"), desc: L("Precisão em pênaltis.", "Penalty accuracy.", "Elfmetergenauigkeit.", "Precisión en penaltis.") },
    ],
  },
  {
    id: "passe", color: "#34d399", rgb: "52,211,153",
    label: L("Passe", "Passing", "Passen", "Pase"),
    attrs: [
      { key: "vision", abbr: "VIS", label: L("Visão", "Vision", "Übersicht", "Visión"), desc: L("Leitura de jogo para passes.", "Reading play for passes.", "Spielübersicht.", "Lectura de pases.") },
      { key: "crossing", abbr: "CRU", label: L("Cruzamento", "Crossing", "Flanken", "Centros"), desc: L("Precisão nos cruzamentos.", "Crossing accuracy.", "Flankengenauigkeit.", "Precisión en centros.") },
      { key: "freeKick", abbr: "FAL", label: L("Cobr. falta", "FK acc.", "Freistöße", "Tiros libres"), desc: L("Precisão em faltas.", "Free-kick accuracy.", "Freistoßgenauigkeit.", "Precisión en libres.") },
      { key: "shortPass", abbr: "PAC", label: L("Passe curto", "Short pass", "Kurzpass", "Pase corto"), desc: L("Precisão em passes curtos.", "Short passing accuracy.", "Kurzpassgenauigkeit.", "Precisión pase corto.") },
      { key: "longPass", abbr: "LAN", label: L("Lançamento", "Long pass", "Langpass", "Pase largo"), desc: L("Precisão em passes longos.", "Long passing accuracy.", "Langpassgenauigkeit.", "Precisión pase largo.") },
      { key: "curve", abbr: "CRV", label: L("Curva", "Curve", "Effet", "Efecto"), desc: L("Efeito aplicado na bola.", "Curve applied to the ball.", "Effet am Ball.", "Efecto al balón.") },
    ],
  },
  {
    id: "defesa", color: "#60a5fa", rgb: "96,165,250",
    label: L("Defesa", "Defending", "Verteidigung", "Defensa"),
    attrs: [
      { key: "interceptions", abbr: "INT", label: L("Intercept.", "Interceptions", "Abfangen", "Intercep."), desc: L("Capacidade de interceptar.", "Reading interceptions.", "Abfangverhalten.", "Capacidad de interceptar.") },
      { key: "heading", abbr: "CAB", label: L("Cabeceio", "Heading", "Kopfball", "Cabeceo"), desc: L("Precisão de cabeça.", "Heading accuracy.", "Kopfballgenauigkeit.", "Precisión de cabeza.") },
      { key: "defAwareness", abbr: "NOC", label: L("Noção def.", "Def. aware.", "Abwehrverh.", "Marcaje"), desc: L("Posicionamento defensivo.", "Defensive awareness.", "Defensives Stellungsspiel.", "Posición defensiva.") },
      { key: "standingTackle", abbr: "DIV", label: L("Div. em pé", "Stand. tackle", "Stehtackling", "Entrada"), desc: L("Eficácia de divididas em pé.", "Standing tackle skill.", "Stehtackling.", "Entradas de pie.") },
      { key: "slidingTackle", abbr: "CAR", label: L("Carrinho", "Slide tackle", "Grätsche", "Barrida"), desc: L("Eficácia de carrinhos.", "Sliding tackle skill.", "Grätschen.", "Barridas.") },
    ],
  },
  {
    id: "ritmo", color: "#a78bfa", rgb: "167,139,250",
    label: L("Ritmo", "Pace", "Tempo", "Ritmo"),
    attrs: [
      { key: "acceleration", abbr: "ACE", label: L("Aceleração", "Acceleration", "Antritt", "Aceleración"), desc: L("Rapidez para atingir velocidade.", "How fast you reach top speed.", "Antrittsschnelligkeit.", "Rapidez para acelerar.") },
      { key: "sprintSpeed", abbr: "PIQ", label: L("Pique", "Sprint speed", "Sprint", "Velocidad"), desc: L("Velocidade máxima.", "Top sprint speed.", "Höchstgeschwindigkeit.", "Velocidad máxima.") },
    ],
  },
  {
    id: "fisico", color: "#fbbf24", rgb: "251,191,36",
    label: L("Físico", "Physical", "Physis", "Físico"),
    attrs: [
      { key: "jumping", abbr: "IMP", label: L("Impulsão", "Jumping", "Sprungkraft", "Salto"), desc: L("Altura e força do salto.", "Jumping height and power.", "Sprungkraft.", "Salto.") },
      { key: "strength", abbr: "FRC", label: L("Força", "Strength", "Stärke", "Fuerza"), desc: L("Força física nos duelos.", "Physical strength in duels.", "Körperkraft.", "Fuerza física.") },
      { key: "stamina", abbr: "FOL", label: L("Fôlego", "Stamina", "Ausdauer", "Resistencia"), desc: L("Resistência ao longo do jogo.", "Endurance over the match.", "Ausdauer.", "Resistencia.") },
      { key: "aggression", abbr: "COM", label: L("Combativ.", "Aggression", "Aggressivität", "Agresividad"), desc: L("Intensidade na disputa.", "Intensity in challenges.", "Zweikampfintensität.", "Intensidad al disputar.") },
    ],
  },
];

export interface StarDef { key: string; label: Record<Lang, string>; }
export const STAR_ATTRS: StarDef[] = [
  { key: "skillMoves", label: L("Finta", "Skill moves", "Skill-Moves", "Filigranas") },
  { key: "weakFoot", label: L("Perna ruim", "Weak foot", "Schwacher Fuß", "Pierna mala") },
];

export const ALL_ATTR_KEYS: string[] = ATTR_CATEGORIES.flatMap((c) => c.attrs.map((a) => a.key));

export type AttrValues = Record<string, number>;

export function parseAttributes(json: string | undefined): AttrValues {
  if (!json) return {};
  try { return JSON.parse(json) as AttrValues; } catch { return {}; }
}

export const ATTR_BASE = 50;

/** True once the player has any saved detailed attributes. */
export function hasAttributes(json: string | undefined): boolean {
  return Object.keys(parseAttributes(json)).length > 0;
}

/** Overall = average of every attribute (missing ones default to ATTR_BASE),
 * matching the badge shown in the Atributos tab. */
export function computeOverall(json: string | undefined): number {
  const values = parseAttributes(json);
  if (ALL_ATTR_KEYS.length === 0) return 0;
  const nums = ALL_ATTR_KEYS.map((k) => values[k] ?? ATTR_BASE);
  return Math.round(nums.reduce((s, n) => s + n, 0) / nums.length);
}

export function attrColor(v: number): string {
  if (v >= 85) return "#22c55e";
  if (v >= 75) return "#84cc16";
  if (v >= 65) return "#eab308";
  if (v >= 50) return "#f97316";
  return "#ef4444";
}
