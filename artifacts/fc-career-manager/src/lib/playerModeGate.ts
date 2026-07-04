// Player Mode launch gate. Flip to false when the mode goes live (plans,
// quotas and Stripe products wired). While true, every entry point renders a
// locked "coming soon" state and the session-restore path skips player mode —
// except for the tester allowlist below, which sees the mode unlocked.
export const PLAYER_MODE_COMING_SOON = true;

const PLAYER_MODE_TESTERS = new Set(["cauedalberto2@gmail.com"]);

// True when the CURRENT logged-in user should see Player Mode locked.
export function playerModeLocked(): boolean {
  if (!PLAYER_MODE_COMING_SOON) return false;
  try {
    const raw = sessionStorage.getItem("fc_impersonation_user") ?? localStorage.getItem("fc_auth_user");
    if (!raw) return true;
    const u = JSON.parse(raw) as { email?: string };
    return !PLAYER_MODE_TESTERS.has((u.email ?? "").trim().toLowerCase());
  } catch {
    return true;
  }
}

export const PLAYER_MODE_SOON_LABEL: Record<string, string> = {
  pt: "Em breve",
  en: "Coming soon",
  de: "Demnächst",
  es: "Próximamente",
};
