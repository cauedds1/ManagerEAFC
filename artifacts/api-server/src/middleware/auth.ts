import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { db, usersTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { isDeviceToken, hashDeviceToken, hashesMatch, isPathAllowedForDevice, isBlockedForOverlaySession } from "../lib/deviceToken";

const JWT_SECRET = process.env.JWT_SECRET ?? "fc-career-dev-secret-change-in-production";

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  plan: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
  impersonated?: boolean;
  demo?: boolean;
  /** True when the caller is the desktop capture client, not a browser. */
  device?: boolean;
  deviceTokenId?: string;
  /** True for a session the desktop client minted for its overlay. */
  overlaySession?: boolean;
}

/**
 * Authenticates the desktop capture client.
 *
 * Kept apart from the JWT path rather than folded into it. A device token is a
 * different kind of credential — revocable, stored hashed, and allowed to reach
 * only a handful of routes — and the one mistake that would matter here is a
 * device token being handled by a branch written for a session.
 *
 * The reach is checked BEFORE the database is touched, so a token aimed at a
 * route it has no business calling costs nothing to refuse.
 */
function authenticateDevice(req: AuthRequest, res: Response, next: NextFunction, token: string): void {
  if (!isPathAllowedForDevice(req.path)) {
    res.status(403).json({
      error: "Este token de dispositivo não tem acesso a esta operação",
      code: "DEVICE_SCOPE",
    });
    return;
  }

  const hash = hashDeviceToken(token);

  type Row = {
    id: string; token_hash: string; revoked_at: string | number | null;
    user_id: number; email: string; name: string; plan: string | null;
  };

  db.execute<Row>(sql`
    SELECT d."id", d."token_hash", d."revoked_at",
           u."id" AS user_id, u."email", u."name", u."plan"
      FROM "device_tokens" d
      JOIN "users" u ON u."id" = d."user_id"
     WHERE d."token_hash" = ${hash}
     LIMIT 1
  `)
    .then(async (result) => {
      // .rows, not the result itself: drizzle's node-postgres driver resolves
      // execute() to a pg QueryResult. Typed rather than cast, so the compiler
      // catches it if that ever changes — an `as unknown as` here is what hid
      // this bug long enough to ship it.
      const row = result.rows[0];

      // Confirmed against the row rather than trusted from the lookup: the
      // query found it by hash, but comparing explicitly keeps this correct if
      // the lookup ever changes shape.
      if (!row || !hashesMatch(row.token_hash, hash)) {
        res.status(401).json({ error: "Token de dispositivo inválido", code: "DEVICE_INVALID" });
        return;
      }
      if (row.revoked_at != null) {
        res.status(401).json({ error: "Este dispositivo foi revogado", code: "DEVICE_REVOKED" });
        return;
      }

      req.user = { id: row.user_id, email: row.email, name: row.name, plan: row.plan ?? "free" };
      req.device = true;
      req.deviceTokenId = row.id;

      // Recorded so the user can tell a device that is actually capturing from
      // one they forgot about. A failed write must not fail the request: this
      // is a convenience, not part of the decision.
      db.execute(sql`UPDATE "device_tokens" SET "last_used_at" = ${Date.now()} WHERE "id" = ${row.id}`)
        .catch(() => { /* the stamp is not worth an error */ });

      next();
    })
    .catch(() => {
      // Unlike the JWT path, there is no payload to fall back on: a device
      // token means nothing without its row, so a database failure is a
      // refusal rather than a guess.
      res.status(503).json({ error: "Não foi possível validar o dispositivo agora", code: "DEVICE_UNAVAILABLE" });
    });
}

/**
 * A session the desktop client minted for the overlay.
 *
 * It is a JWT, so on its own it would outlive the device key that produced it:
 * revoking a lost key would leave a session behind for hours. Every request
 * therefore re-checks that the key it came from is still live, which is one
 * indexed lookup — the price of keeping revocation meaning what the user
 * thinks it means.
 */
function authenticateOverlaySession(
  req: AuthRequest, res: Response, next: NextFunction,
  payload: AuthUser & { dev: string },
): void {
  if (isBlockedForOverlaySession(req.path, req.method)) {
    res.status(403).json({
      error: "Esta sessão do overlay não pode fazer isso. Use o site no navegador.",
      code: "OVERLAY_SCOPE",
    });
    return;
  }

  type Row = { revoked_at: string | number | null; email: string; name: string; plan: string | null };
  db.execute<Row>(sql`
    SELECT d."revoked_at", u."email", u."name", u."plan"
      FROM "device_tokens" d
      JOIN "users" u ON u."id" = d."user_id"
     WHERE d."id" = ${payload.dev} AND d."user_id" = ${payload.id}
     LIMIT 1
  `)
    .then((result) => {
      const row = result.rows[0];
      if (!row || row.revoked_at != null) {
        res.status(401).json({ error: "Este dispositivo foi revogado", code: "DEVICE_REVOKED" });
        return;
      }
      req.user = { id: payload.id, email: row.email, name: row.name, plan: row.plan ?? "free" };
      req.overlaySession = true;
      next();
    })
    .catch(() => {
      res.status(503).json({ error: "Não foi possível validar o dispositivo agora", code: "DEVICE_UNAVAILABLE" });
    });
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Token de autenticação necessário" });
    return;
  }

  const token = header.slice(7);

  // Branched on the prefix, before any verification: otherwise every device
  // token would first fail jwt.verify and then need a database lookup, which
  // is one query per guess for anybody who wants to make the server work.
  if (isDeviceToken(token)) {
    authenticateDevice(req, res, next, token);
    return;
  }

  let payload: AuthUser & { iat?: number; exp?: number; impersonated?: boolean; demo?: boolean; dev?: string };
  try {
    payload = jwt.verify(token, JWT_SECRET) as AuthUser & { iat?: number; exp?: number; impersonated?: boolean; demo?: boolean; dev?: string };
  } catch {
    res.status(401).json({ error: "Token inválido ou expirado" });
    return;
  }

  if (typeof payload.dev === "string") {
    authenticateOverlaySession(req, res, next, payload as AuthUser & { dev: string });
    return;
  }

  if (payload.impersonated) {
    const writeMethods = ["POST", "PUT", "PATCH", "DELETE"];
    if (writeMethods.includes(req.method)) {
      res.status(403).json({ error: "Operações de escrita não são permitidas em modo de visualização" });
      return;
    }
    req.user = { id: payload.id, email: payload.email, name: payload.name, plan: payload.plan ?? "free" };
    req.impersonated = true;
    next();
    return;
  }

  if (payload.demo) {
    const writeMethods = ["POST", "PUT", "PATCH", "DELETE"];
    if (writeMethods.includes(req.method)) {
      const aiPaths = [
        "/noticias/generate",
        "/noticias/generate-rumor",
        "/noticias/generate-leak",
        "/noticias/generate-welcome",
        "/noticias/generate-image",
        "/diretoria/chat",
        "/diretoria/meeting",
        "/diretoria/check-triggers",
        "/diretoria/suggest-transfer",
        "/diretoria/transfer-chat",
        "/diretoria/season-goals",
        "/generate-projeto",
      ];
      const isAiRoute = aiPaths.some((p) => req.path === p || req.path.startsWith(p + "?"));
      if (!isAiRoute) {
        res.status(403).json({ error: "Operação não permitida em modo demo" });
        return;
      }
    }
    req.user = { id: payload.id, email: payload.email, name: payload.name, plan: payload.plan ?? "pro" };
    req.demo = true;
    next();
    return;
  }

  db.select({ id: usersTable.id, email: usersTable.email, name: usersTable.name, plan: usersTable.plan })
    .from(usersTable)
    .where(eq(usersTable.id, payload.id))
    .limit(1)
    .then(([user]) => {
      if (!user) {
        res.status(401).json({ error: "Usuário não encontrado" });
        return;
      }
      req.user = { id: user.id, email: user.email, name: user.name, plan: user.plan ?? "free" };
      next();
    })
    .catch(() => {
      req.user = { id: payload.id, email: payload.email, name: payload.name, plan: payload.plan ?? "free" };
      next();
    });
}

export function signToken(user: AuthUser, extra?: Record<string, unknown>): string {
  return jwt.sign({ ...user, ...extra }, JWT_SECRET, { expiresIn: "30d" });
}

/** Twelve hours: a long session of play, not a standing credential. */
export function signOverlayToken(user: AuthUser, deviceTokenId: string): string {
  return jwt.sign({ ...user, dev: deviceTokenId }, JWT_SECRET, { expiresIn: "12h" });
}

export function signDemoToken(user: AuthUser): string {
  return jwt.sign({ ...user, demo: true }, JWT_SECRET, { expiresIn: "1h" });
}

export function extractUserIdFromToken(authHeader: string | undefined): number | null {
  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { id?: number };
    return typeof payload.id === "number" ? payload.id : null;
  } catch {
    return null;
  }
}
