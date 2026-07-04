// Player Mode launch gate. False = live for everyone (plans, quotas and
// Stripe wiring shipped). Flip back to true to re-lock every entry point
// behind the "coming soon" state (the tester allowlist below keeps access).
export const PLAYER_MODE_COMING_SOON = false;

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
