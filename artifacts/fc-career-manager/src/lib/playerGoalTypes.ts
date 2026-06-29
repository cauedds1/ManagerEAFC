import { type Lang, getGoalTypeLabel } from "@/lib/i18n";
import { GOAL_TYPE_ICONS, type GoalType } from "@/types/match";

// The full goal-type set, matching the manager exactly.
export const PLAYER_GOAL_TYPES: GoalType[] = [
  "normal", "cabeca", "bicicleta", "voleio", "fora_area", "falta", "penalti", "contra_ataque", "rebote", "solo",
];

export { GOAL_TYPE_ICONS, getGoalTypeLabel };
export type { GoalType };

// Short description of what each goal type means (shown in the picker).
const DESC: Record<Lang, Record<GoalType, string>> = {
  pt: {
    normal: "Finalização comum, geralmente dentro da área.",
    cabeca: "Gol marcado de cabeça.",
    bicicleta: "Gol acrobático de bicicleta (costas para o gol).",
    voleio: "Gol de primeira, com a bola no ar, sem deixá-la quicar.",
    fora_area: "Chute forte de fora da grande área.",
    falta: "Gol direto de cobrança de falta.",
    penalti: "Gol marcado em cobrança de pênalti.",
    contra_ataque: "Gol em jogada rápida de contra-ataque.",
    rebote: "Gol aproveitando o rebote do goleiro ou da trave.",
    solo: "Gol em jogada individual, driblando a defesa.",
  },
  en: {
    normal: "Standard finish, usually inside the box.",
    cabeca: "Headed goal.",
    bicicleta: "Acrobatic bicycle/overhead kick.",
    voleio: "First-time volley, struck before the ball bounces.",
    fora_area: "Long-range strike from outside the box.",
    falta: "Direct free-kick goal.",
    penalti: "Goal scored from a penalty kick.",
    contra_ataque: "Goal from a fast counter-attack.",
    rebote: "Goal from a keeper or post rebound.",
    solo: "Solo goal, dribbling past the defence.",
  },
  de: {
    normal: "Normaler Abschluss, meist im Strafraum.",
    cabeca: "Kopfballtor.",
    bicicleta: "Akrobatischer Fallrückzieher.",
    voleio: "Direktabnahme aus der Luft, ohne Aufspringen.",
    fora_area: "Distanzschuss von außerhalb des Strafraums.",
    falta: "Direkter Freistoßtreffer.",
    penalti: "Tor per Elfmeter.",
    contra_ataque: "Tor aus einem schnellen Konter.",
    rebote: "Tor nach Abpraller vom Torwart oder Pfosten.",
    solo: "Solotor mit Dribbling durch die Abwehr.",
  },
  es: {
    normal: "Remate normal, normalmente dentro del área.",
    cabeca: "Gol de cabeza.",
    bicicleta: "Gol acrobático de chilena.",
    voleio: "Volea de primera, sin dejar botar el balón.",
    fora_area: "Disparo lejano desde fuera del área.",
    falta: "Gol directo de tiro libre.",
    penalti: "Gol de penalti.",
    contra_ataque: "Gol en un contraataque rápido.",
    rebote: "Gol aprovechando el rebote del portero o el poste.",
    solo: "Gol en jugada individual, regateando a la defensa.",
  },
};

export function getGoalTypeDesc(lang: Lang, type: string): string {
  return (DESC[lang] ?? DESC.pt)[type as GoalType] ?? "";
}
