import { getToken } from "./storage";

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? "https://managereafc-production.up.railway.app";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiFetch<T>(
  path: string,
  opts: RequestInit & { auth?: boolean } = {},
): Promise<T> {
  const { auth = false, ...fetchOpts } = opts;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(fetchOpts.headers as Record<string, string> | undefined),
  };

  if (auth) {
    const token = await getToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${BASE_URL}/api${path}`, {
    ...fetchOpts,
    headers,
  });

  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {}
    throw new ApiError(message, res.status);
  }

  return res.json() as Promise<T>;
}

/** Route external images (api-sports.io, sofifa, etc.) through the server proxy
 *  to avoid hotlink protection that causes blank images on mobile. */
export function proxyImageUrl(url: string | null | undefined): string {
  if (!url) return "";
  return `${BASE_URL}/api/proxy/image?url=${encodeURIComponent(url)}`;
}
