const PROXY_HOSTS = [
  "media.api-sports.io",
  "v3.football.api-sports.io",
  "cdn.sofifa.net",
];

/**
 * Routes images from external CDNs that block direct browser requests
 * (hotlink protection / CORS) through the backend proxy.
 *
 * Usage: <img src={proxyImageUrl(logoUrl)} />
 */
export function proxyImageUrl(url: string | null | undefined): string {
  if (!url) return "";
  try {
    const u = new URL(url);
    if (PROXY_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith("." + h))) {
      return `/api/proxy/image?url=${encodeURIComponent(url)}`;
    }
  } catch {
    // relative URL or invalid — return as-is
  }
  return url;
}
