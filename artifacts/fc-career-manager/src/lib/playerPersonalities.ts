import type { Lang } from "@/lib/i18n";

export type PersonalityId = "diligente" | "alma" | "rebelde";

export interface Personality {
  id: PersonalityId;
  emoji: string;
  color: string;
  rgb: string;
  name: Record<Lang, string>;
  desc: Record<Lang, string>;
  recommended: string[];
}

export const PERSONALITIES: Personality[] = [
  {
    id: "diligente",
    emoji: "🟣",
    color: "#ff2d9b",
    rgb: "255,45,155",
    name: { pt: "Diligente", en: "Diligent", de: "Fleißig", es: "Diligente" },
    desc: {
      pt: "Atletas Diligentes se destacam pela sua habilidade, inteligência e foco no desempenho, usando seu talento para mudar o rumo das partidas. Sua personalidade é humilde, preferindo dedicar o dinheiro e influência obtidos de forma mais eficiente.",
      en: "Diligent athletes stand out for their skill, intelligence and focus on performance, using their talent to change the course of matches. Humble by nature, they prefer to use the money and influence they earn more efficiently.",
      de: "Fleißige Spieler zeichnen sich durch Können, Intelligenz und Leistungsfokus aus und nutzen ihr Talent, um Spiele zu drehen. Sie sind bescheiden und setzen Geld und Einfluss lieber effizient ein.",
      es: "Los atletas Diligentes destacan por su habilidad, inteligencia y enfoque en el rendimiento, usando su talento para cambiar el rumbo de los partidos. Humildes por naturaleza, prefieren usar el dinero y la influencia de forma más eficiente.",
    },
    recommended: ["MC", "ME", "MD", "LD", "LE", "ZAG"],
  },
  {
    id: "alma",
    emoji: "🔵",
    color: "#22cdf5",
    rgb: "34,205,245",
    name: { pt: "Alma do time", en: "Team Player", de: "Teamseele", es: "Alma del equipo" },
    desc: {
      pt: "Atletas Alma do time são como o coração de uma equipe. Sua personalidade é altruísta, deixando as conquistas pessoais de lado em prol do sucesso coletivo, tentando ao máximo ajudar o time a conquistar títulos. Seu dinheiro e influência muitas vezes são usados para fins solidários.",
      en: "Team Player athletes are the heart of a squad. Altruistic by nature, they put personal glory aside for the collective, doing everything to help the team win titles. Their money and influence often go to charitable causes.",
      de: "Teamseele-Spieler sind das Herz der Mannschaft. Sie sind selbstlos, stellen persönlichen Ruhm hinten an und tun alles, um dem Team zu Titeln zu verhelfen. Geld und Einfluss fließen oft in wohltätige Zwecke.",
      es: "Los atletas Alma del equipo son el corazón del grupo. Altruistas por naturaleza, dejan la gloria personal de lado por el colectivo, haciendo todo para ayudar al equipo a ganar títulos. Su dinero e influencia suelen ir a causas solidarias.",
    },
    recommended: ["MC", "ZAG", "PE", "PD", "VOL", "MEI"],
  },
  {
    id: "rebelde",
    emoji: "🟢",
    color: "#c4f000",
    rgb: "196,240,0",
    name: { pt: "Rebelde", en: "Maverick", de: "Rebell", es: "Rebelde" },
    desc: {
      pt: "Atletas Rebeldes estão sempre buscando balançar a rede a todo custo e agem por instinto, tentando se destacar dentro e fora de campo. Sua personalidade é mais individualista e ambiciosa, com ênfase nas conquistas pessoais e na manutenção de um estilo de vida mais luxuoso.",
      en: "Maverick athletes always look to hit the back of the net at any cost and act on instinct, standing out on and off the pitch. Individualistic and ambitious, they emphasize personal achievements and a more lavish lifestyle.",
      de: "Rebell-Spieler wollen um jeden Preis treffen und handeln aus dem Instinkt, um auf und neben dem Platz aufzufallen. Sie sind individualistisch und ehrgeizig, mit Fokus auf persönliche Erfolge und einen luxuriösen Lebensstil.",
      es: "Los atletas Rebeldes buscan marcar a toda costa y actúan por instinto, destacando dentro y fuera del campo. Individualistas y ambiciosos, ponen énfasis en los logros personales y en un estilo de vida más lujoso.",
    },
    recommended: ["MEI", "ATA", "PE", "PD", "ME", "MD"],
  },
];

export function getPersonality(id: string | undefined | null): Personality | null {
  return PERSONALITIES.find((p) => p.id === id) ?? null;
}
