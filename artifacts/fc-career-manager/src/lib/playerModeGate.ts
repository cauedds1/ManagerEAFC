// Player Mode launch gate. Flip to false when the mode goes live (plans,
// quotas and Stripe products wired). While true, every entry point renders a
// locked "coming soon" state and the session-restore path skips player mode.
export const PLAYER_MODE_COMING_SOON = true;

export const PLAYER_MODE_SOON_LABEL: Record<string, string> = {
  pt: "Em breve",
  en: "Coming soon",
  de: "Demnächst",
  es: "Próximamente",
};
