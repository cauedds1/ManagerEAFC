import { playerApiFetch } from "@/lib/playerApi";

// Client-side view of the user's effective Player Mode plan. The server is the
// source of truth (GET /player/plan); these mirrors are only for display and
// optimistic UI.

export type PlanTier = "free" | "pro" | "ultra";

export interface PlayerPlanInfo {
  playerPlan: PlanTier;
  managerPlan: PlanTier;
  maxPlayerCareers: number | null; // null = unlimited
  aiGenerationsPerDay: number | null; // null = unlimited
  maxCustomPortals: number;
  aiModel: string;
  aiUsageToday: number;
  careerCount: number;
}

export async function fetchPlayerPlan(): Promise<PlayerPlanInfo | null> {
  try {
    return await playerApiFetch<PlayerPlanInfo>("/player/plan");
  } catch {
    return null;
  }
}

export function playerPlanLabel(info: Pick<PlayerPlanInfo, "playerPlan" | "managerPlan">, lang: string): string {
  if (info.playerPlan === "ultra") return "Jogador Ultra";
  if (info.playerPlan === "pro") return "Jogador Pro";
  // No paid player plan — show the courtesy source if any.
  if (info.managerPlan === "ultra") return lang === "pt" ? "Cortesia Ultra" : "Ultra courtesy";
  if (info.managerPlan === "pro") return lang === "pt" ? "Cortesia Pro" : "Pro courtesy";
  return "Free";
}

// Is the user on a paid PLAYER plan (Jogador/Total), vs only courtesy/free?
export function hasPaidPlayerPlan(info: Pick<PlayerPlanInfo, "playerPlan">): boolean {
  return info.playerPlan === "pro" || info.playerPlan === "ultra";
}
