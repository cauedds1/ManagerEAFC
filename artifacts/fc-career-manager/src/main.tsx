import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { prefetchLeagueLogos } from "./lib/footballApiMap";
import { tryChunkReload } from "./lib/chunkReload";
import { installStorageQuotaGuard } from "./lib/safeLocalStorage";

// A full localStorage must never blank the page (see installStorageQuotaGuard).
installStorageQuotaGuard();

// After a deploy, lazy chunks from the previous build 404 for sessions that
// stayed open — Vite fires this event when a dynamic import fails. Reload once
// to pick up the new build instead of leaving the user on a dead screen.
window.addEventListener("vite:preloadError", (event) => {
  if (tryChunkReload()) event.preventDefault();
});

prefetchLeagueLogos().catch(() => {});

createRoot(document.getElementById("root")!).render(<App />);
