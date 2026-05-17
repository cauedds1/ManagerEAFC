import { Router } from "express";

const router = Router();

// Countries that use EUR as official currency (eurozone + closely tied territories)
const EUROZONE_COUNTRIES = new Set([
  "AD", "AT", "BE", "CY", "EE", "FI", "FR", "DE", "GR", "IE",
  "IT", "LV", "LT", "LU", "MC", "ME", "MT", "NL", "PT", "SM",
  "SK", "SI", "ES", "VA", "XK",
]);

type Currency = "brl" | "eur" | "usd";

function countryToCurrency(countryCode: string): Currency {
  const code = countryCode.toUpperCase();
  if (code === "BR") return "brl";
  if (EUROZONE_COUNTRIES.has(code)) return "eur";
  return "usd";
}

// Simple in-memory cache: IP → { currency, expiresAt }
const ipCache = new Map<string, { currency: Currency; expiresAt: number }>();
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

function getClientIp(req: Parameters<typeof router.get>[1] extends (req: infer R, ...args: unknown[]) => unknown ? R : never): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (forwarded) {
    const first = Array.isArray(forwarded) ? forwarded[0] : forwarded.split(",")[0];
    return first.trim();
  }
  return req.ip ?? "unknown";
}

router.get("/region/currency", async (req, res) => {
  try {
    const ip = getClientIp(req as Parameters<typeof router.get>[1] extends (req: infer R, ...args: unknown[]) => unknown ? R : never);

    // Serve from cache if available
    const cached = ipCache.get(ip);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json({ currency: cached.currency, cached: true });
    }

    // Skip geolocation for localhost/private IPs
    const isLocal =
      ip === "unknown" ||
      ip === "::1" ||
      ip === "127.0.0.1" ||
      ip.startsWith("192.168.") ||
      ip.startsWith("10.") ||
      ip.startsWith("172.16.") ||
      ip.startsWith("::ffff:127.");

    if (isLocal) {
      return res.json({ currency: "usd", local: true });
    }

    // Call ipapi.co — free tier, no API key, 1000 req/day
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);

    let currency: Currency = "usd";
    try {
      const geoRes = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/country/`, {
        signal: controller.signal,
        headers: { "User-Agent": "fc-career-manager/1.0" },
      });
      clearTimeout(timeout);
      if (geoRes.ok) {
        const countryCode = (await geoRes.text()).trim().toUpperCase();
        if (countryCode.length === 2) {
          currency = countryToCurrency(countryCode);
        }
      }
    } catch {
      clearTimeout(timeout);
      // Geolocation failed — return usd as safe fallback
    }

    // Cache the result
    ipCache.set(ip, { currency, expiresAt: Date.now() + CACHE_TTL_MS });

    // Prevent unbounded cache growth
    if (ipCache.size > 10_000) {
      const now = Date.now();
      for (const [key, val] of ipCache) {
        if (val.expiresAt < now) ipCache.delete(key);
      }
    }

    return res.json({ currency });
  } catch (err) {
    console.error("GET /region/currency error:", err);
    return res.json({ currency: "usd" });
  }
});

export default router;
