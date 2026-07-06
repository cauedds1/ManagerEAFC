// Per-career toggle for the automatic post-match news engine (default ON).
// Sent to the server as ?autoNews=0 on match registration when disabled.

const key = (careerId: number) => `fc_player_auto_news_${careerId}`;

export function getPlayerAutoNewsEnabled(careerId: number): boolean {
  try { return localStorage.getItem(key(careerId)) !== "0"; } catch { return true; }
}

export function setPlayerAutoNewsEnabled(careerId: number, on: boolean): void {
  try { localStorage.setItem(key(careerId), on ? "1" : "0"); } catch { /* ignore */ }
}
