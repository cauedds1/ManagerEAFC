import { eq, sql } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { getTodayDateString } from "./planLimits";

export type PlanTier = "free" | "pro" | "ultra";

export interface PlayerPlanLimits {
  maxPlayerCareers: number;
  aiGenerationsPerDay: number;
  maxCustomPortals: number;
  aiModel: string;
}

// Full player-mode plans (bought as "Jogador" or "Total").
const PLAYER_PLAN_LIMITS: Record<PlanTier, PlayerPlanLimits> = {
  free:  { maxPlayerCareers: 1,        aiGenerationsPerDay: 3,        maxCustomPortals: 0, aiModel: "gemini-flash" },
  pro:   { maxPlayerCareers: 5,        aiGenerationsPerDay: 20,       maxCustomPortals: 3, aiModel: "gemini-flash" },
  ultra: { maxPlayerCareers: Infinity, aiGenerationsPerDay: Infinity, maxCustomPortals: 3, aiModel: "gpt-4.1" },
};

// Courtesy granted to a MANAGER subscriber inside Player Mode: better than free,
// but deliberately below the paid Jogador plans (never unlocks gpt-4.1 or
// unlimited). Only manager pro/ultra grant courtesy.
const MANAGER_COURTESY: Record<"pro" | "ultra", PlayerPlanLimits> = {
  pro:   { maxPlayerCareers: 2, aiGenerationsPerDay: 6,  maxCustomPortals: 0, aiModel: "gemini-flash" },
  ultra: { maxPlayerCareers: 3, aiGenerationsPerDay: 10, maxCustomPortals: 3, aiModel: "gemini-flash" },
};

function normTier(p: string | null | undefined): PlanTier {
  return p === "pro" || p === "ultra" ? p : "free";
}

// Effective player limits = the best of the paid player plan and the courtesy
// granted by the manager plan (dimension by dimension).
export function getEffectivePlayerLimits(playerPlan: string | null | undefined, managerPlan: string | null | undefined): PlayerPlanLimits {
  const base = PLAYER_PLAN_LIMITS[normTier(playerPlan)];
  const mgr = normTier(managerPlan);
  const courtesy = mgr === "pro" || mgr === "ultra" ? MANAGER_COURTESY[mgr] : null;
  if (!courtesy) return base;
  return {
    maxPlayerCareers: Math.max(base.maxPlayerCareers, courtesy.maxPlayerCareers),
    aiGenerationsPerDay: Math.max(base.aiGenerationsPerDay, courtesy.aiGenerationsPerDay),
    maxCustomPortals: Math.max(base.maxCustomPortals, courtesy.maxCustomPortals),
    // gpt-4.1 only from a real player-ultra plan, never from courtesy.
    aiModel: normTier(playerPlan) === "ultra" ? "gpt-4.1" : "gemini-flash",
  };
}

export interface PlayerPlanState {
  playerPlan: PlanTier;
  managerPlan: PlanTier;
  limits: PlayerPlanLimits;
  aiUsageToday: number;
}

export async function getPlayerPlanState(userId: number): Promise<PlayerPlanState> {
  const [u] = await db
    .select({ plan: usersTable.plan, playerPlan: usersTable.playerPlan, count: usersTable.playerAiUsageCount, resetDate: usersTable.playerAiUsageResetDate })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  const managerPlan = normTier(u?.plan);
  const playerPlan = normTier(u?.playerPlan);
  const today = getTodayDateString();
  const aiUsageToday = u && u.resetDate === today ? u.count : 0;
  return { playerPlan, managerPlan, limits: getEffectivePlayerLimits(playerPlan, managerPlan), aiUsageToday };
}

export interface QuotaResult {
  ok: boolean;
  limit: number;
  used: number;
  aiModel: string;
  plan: PlanTier;
}

// Check (and reset if a new day) the player AI quota. Does NOT increment — call
// incrementPlayerAiUsage after a successful generation so failed calls don't
// burn quota.
export async function checkPlayerAiQuota(userId: number): Promise<QuotaResult> {
  const [u] = await db
    .select({ plan: usersTable.plan, playerPlan: usersTable.playerPlan, count: usersTable.playerAiUsageCount, resetDate: usersTable.playerAiUsageResetDate })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  const managerPlan = normTier(u?.plan);
  const playerPlan = normTier(u?.playerPlan);
  const limits = getEffectivePlayerLimits(playerPlan, managerPlan);
  const today = getTodayDateString();
  let used = u?.count ?? 0;
  if (u && u.resetDate !== today) {
    await db.update(usersTable).set({ playerAiUsageCount: 0, playerAiUsageResetDate: today }).where(eq(usersTable.id, userId));
    used = 0;
  }
  const ok = limits.aiGenerationsPerDay === Infinity || used < limits.aiGenerationsPerDay;
  return { ok, limit: limits.aiGenerationsPerDay, used, aiModel: limits.aiModel, plan: playerPlan };
}

// Maps the effective AI model to the "plan" string that callNewsWithPlan /
// callDiretoriaChatWithPlan expect for model selection (ultra → gpt-4.1).
export function modelPlanFor(aiModel: string): "ultra" | "pro" {
  return aiModel === "gpt-4.1" ? "ultra" : "pro";
}

export async function incrementPlayerAiUsage(userId: number): Promise<void> {
  const today = getTodayDateString();
  // Single atomic statement — concurrent generations must not lose increments
  // (read-modify-write across two round-trips undercounted under load).
  await db.update(usersTable).set({
    playerAiUsageCount: sql`CASE WHEN ${usersTable.playerAiUsageResetDate} = ${today} THEN ${usersTable.playerAiUsageCount} + 1 ELSE 1 END`,
    playerAiUsageResetDate: today,
  }).where(eq(usersTable.id, userId));
}
