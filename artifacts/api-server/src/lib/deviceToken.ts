import { randomBytes, createHash, timingSafeEqual } from "node:crypto";

/**
 * Credentials for the desktop capture client.
 *
 * The client runs on a user's own PC and has to call the API without a browser
 * session, so it needs a credential of its own. It cannot hold the account
 * password, and it cannot be given the thirty-day login JWT: that token is the
 * account, it cannot be revoked once issued, and the client keeps its config in
 * a plain JSON file on disk.
 *
 * So a device token is a separate, revocable credential with a narrow reach.
 * Three properties matter, and each one is here because of how this kind of
 * credential usually leaks.
 *
 * ── It is recognisable without a database lookup ──
 *
 * The prefix lets the auth middleware tell a device token from a JWT before
 * verifying anything. Without it, every failed JWT verification would have to
 * fall through to a database query, so an attacker could make the server do one
 * lookup per guess.
 *
 * ── Only the hash is stored ──
 *
 * The plaintext is shown once, when it is created, and never again — not to the
 * user, not in a listing, not in a log. A dump of the table hands out nothing.
 * SHA-256 with no salt is the right choice here, unlike for a password: the
 * token is 256 bits of randomness, so there is no dictionary to try, and the
 * single deterministic hash is what makes the lookup a single indexed query
 * instead of a scan over every row.
 *
 * ── Its reach is an allowlist, not a deny-list ──
 *
 * See `isPathAllowedForDevice`. A credential sitting in a text file on a
 * gaming PC must not be able to change a password, cancel a subscription or
 * reach the admin panel, and a deny-list of sensitive routes fails open: the
 * next sensitive route somebody adds is reachable until a human remembers to
 * add it to the list.
 */

/**
 * Marks a device token so it is never mistaken for a JWT.
 *
 * "fchd" for FC Career Hub device. Underscore because a JWT is three
 * base64url segments joined by dots, so no JWT can ever start with this.
 */
export const DEVICE_TOKEN_PREFIX = "fchd_";

/** 32 bytes — 256 bits. Long enough that guessing is not a threat model. */
const TOKEN_BYTES = 32;

export function isDeviceToken(token: string): boolean {
  return typeof token === "string" && token.startsWith(DEVICE_TOKEN_PREFIX);
}

/**
 * Mints a token.
 *
 * @returns the plaintext to show the user exactly once, and the hash to store.
 */
export function generateDeviceToken(): { token: string; hash: string } {
  const token = DEVICE_TOKEN_PREFIX + randomBytes(TOKEN_BYTES).toString("base64url");
  return { token, hash: hashDeviceToken(token) };
}

export function hashDeviceToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/**
 * Compares two hashes without leaking where they first differ.
 *
 * The lookup is by hash, so this only guards the final confirmation — but a
 * comparison that returns early is the kind of detail that is correct until
 * someone moves the lookup, and then quietly is not.
 */
export function hashesMatch(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
  } catch {
    return false;
  }
}

/**
 * Shows a token the way a listing should: enough to recognise, not enough to use.
 *
 * The user needs to tell two devices apart in a list. Four characters of a
 * 43-character random string does that without being a meaningful share of it.
 */
export function describeToken(token: string): string {
  const body = token.slice(DEVICE_TOKEN_PREFIX.length);
  return `${DEVICE_TOKEN_PREFIX}…${body.slice(-4)}`;
}

/**
 * What a device token is allowed to reach.
 *
 * An allowlist of prefixes, matched against `req.path`, which excludes the /api
 * mount. Everything the capture client does is here and nothing else is:
 * reading the user's careers and seasons to file captures under, the screen
 * readers, writing a match, and attaching a screenshot to one.
 *
 * Deliberately NOT here: anything under /auth, /stripe, /lemon, /admin,
 * /admin-panel, /community, /users. A token on a user's PC should not be able
 * to change their password, cancel their plan, post publicly as them, or touch
 * another account.
 */
const DEVICE_ALLOWED_PREFIXES = [
  "/scan-",
  "/careers",
  "/matches",
  "/match-media",
  "/squad",
  "/clubs",
  "/players",
  // EA FC's per-player reader sits here rather than under /scan-, and
  // "/players" does not cover it: the boundary rule stops at "/player".
  "/player/match-stats",
  "/leagues",
  "/gamedata",
  "/season-data",
  "/career-data",
  "/storage/uploads",
  "/proxy/image",
  "/health",
];

/**
 * Paths allowed EXACTLY, with no sub-paths.
 *
 * The one exception to "nothing under /auth": how the desktop client opens the
 * site's overlay already signed in. Exact rather than a prefix, so /auth/login
 * and everything else stay out of reach and a sub-path can never be added to
 * this route by accident. See OVERLAY_SESSION_BLOCKED for what the session it
 * hands back may not do.
 */
const DEVICE_EXACT_PATHS = new Set(["/auth/overlay-session"]);

/**
 * Whether a device token may call this path.
 *
 * Matching is on a path boundary, so "/careers" allows "/careers" and
 * "/careers/12/seasons" but never "/careers-admin" — a prefix check with no
 * boundary is how an allowlist silently grows a hole.
 */
export function isPathAllowedForDevice(path: string): boolean {
  if (typeof path !== "string" || !path.startsWith("/")) return false;

  // Query strings never reach req.path in Express, but a caller passing a raw
  // URL would otherwise smuggle one past the boundary check below.
  const clean = path.split(/[?#]/)[0];

  if (DEVICE_EXACT_PATHS.has(clean)) return true;

  for (const prefix of DEVICE_ALLOWED_PREFIXES) {
    if (!clean.startsWith(prefix)) continue;
    // A prefix ending in "-" is a family of route names (/scan-kickoff), so the
    // next character is part of the name rather than a boundary.
    if (prefix.endsWith("-")) return true;
    const rest = clean.slice(prefix.length);
    if (rest === "" || rest.startsWith("/")) return true;
  }

  return false;
}

/** Labels are shown back to the user, so they are kept short and plain. */
export function cleanLabel(label: unknown): string {
  if (typeof label !== "string") return "Meu PC";
  const clean = label.replace(/[\r\n\t]+/g, " ").trim().slice(0, 40);
  return clean.length > 0 ? clean : "Meu PC";
}

/**
 * What a session minted for the overlay may NOT reach.
 *
 * The overlay shows the whole site, so the session it is given is a real
 * login — but one that came from a credential sitting on a gaming PC, not from
 * a password typed into a browser. The promise made to the user when they
 * generate a device key is that it cannot cancel their plan, mint another key
 * or publish publicly as them, and handing the overlay a full session must not
 * quietly break that promise.
 *
 * So the session is full for reading and for the user's own career, and shut
 * for the three things that leave the account: billing, device management, and
 * writing to the community. (There is no change-password route to block:
 * passwords change only through an emailed code.)
 */
const OVERLAY_SESSION_BLOCKED = ["/stripe", "/lemon", "/admin", "/device-tokens", "/auth/overlay-session"];
const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isBlockedForOverlaySession(path: string, method: string): boolean {
  if (typeof path !== "string") return true;
  const clean = path.split(/[?#]/)[0];
  const onBoundary = (prefix: string) =>
    clean === prefix || clean.startsWith(prefix + "/") || clean.startsWith(prefix + "-");
  if (OVERLAY_SESSION_BLOCKED.some(onBoundary)) return true;
  if (onBoundary("/community") && WRITE_METHODS.has(method.toUpperCase())) return true;
  return false;
}
