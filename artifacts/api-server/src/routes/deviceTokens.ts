import { Router } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import {
  generateDeviceToken, describeToken, cleanLabel,
} from "../lib/deviceToken";

/**
 * Managing the capture client's credentials.
 *
 * Every route here refuses a device token, even though the auth middleware
 * would otherwise accept one on an allowed path. A credential must not be able
 * to mint another credential: a token that leaked could then issue itself a
 * replacement and survive being revoked, which is the whole point of having
 * revocation.
 *
 * /device-tokens is not in the device allowlist either, so this is belt and
 * braces — but the belt is one edit away from someone adding "/device" to that
 * list for a good-looking reason.
 */

const router = Router();

/** How many live devices one account may have. */
const MAX_DEVICES = 5;

function refuseDevice(req: AuthRequest): { status: number; body: unknown } | null {
  if (req.device) {
    return {
      status: 403,
      body: { error: "Um dispositivo não pode gerenciar dispositivos", code: "DEVICE_SCOPE" },
    };
  }
  if (req.demo || req.impersonated) {
    return {
      status: 403,
      body: { error: "Não disponível neste modo", code: "MODE_NOT_ALLOWED" },
    };
  }
  return null;
}

interface Row {
  id: string;
  label: string;
  hint: string;
  created_at: string | number;
  last_used_at: string | number | null;
  revoked_at: string | number | null;
}

const toJson = (r: Row) => ({
  id: r.id,
  label: r.label,
  /** Enough to recognise the device, never enough to use it. */
  hint: r.hint,
  createdAt: Number(r.created_at),
  lastUsedAt: r.last_used_at == null ? null : Number(r.last_used_at),
  revokedAt: r.revoked_at == null ? null : Number(r.revoked_at),
});

/** The user's devices. The token itself is not here and cannot be recovered. */
router.get("/device-tokens", requireAuth, async (req: AuthRequest, res) => {
  const refusal = refuseDevice(req);
  if (refusal) {
    res.status(refusal.status).json(refusal.body);
    return;
  }

  try {
    const rows = await db.execute(sql`
      SELECT "id", "label", "hint", "created_at", "last_used_at", "revoked_at"
        FROM "device_tokens"
       WHERE "user_id" = ${req.user!.id}
       ORDER BY "created_at" DESC
       LIMIT 50
    `);
    res.json({ devices: (rows as unknown as Row[]).map(toJson) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao listar dispositivos", details: msg });
  }
});

/**
 * Mints a token.
 *
 * The plaintext is in this response and in no other, ever. It is not logged,
 * not stored, and not recoverable: a user who loses it revokes the device and
 * creates another, which is cheaper than any mechanism that could hand it back.
 */
router.post("/device-tokens", requireAuth, async (req: AuthRequest, res) => {
  const refusal = refuseDevice(req);
  if (refusal) {
    res.status(refusal.status).json(refusal.body);
    return;
  }

  const label = cleanLabel((req.body as { label?: unknown } | undefined)?.label);

  try {
    const live = await db.execute(sql`
      SELECT count(*) AS n FROM "device_tokens"
       WHERE "user_id" = ${req.user!.id} AND "revoked_at" IS NULL
    `);
    const count = Number((live as unknown as { n: string | number }[])[0]?.n ?? 0);
    if (count >= MAX_DEVICES) {
      res.status(409).json({
        error: `Você já tem ${MAX_DEVICES} dispositivos ativos. Revogue um para criar outro.`,
        code: "DEVICE_LIMIT",
      });
      return;
    }

    const { token, hash } = generateDeviceToken();
    const id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

    await db.execute(sql`
      INSERT INTO "device_tokens" ("id", "user_id", "token_hash", "label", "hint", "created_at")
      VALUES (${id}, ${req.user!.id}, ${hash}, ${label}, ${describeToken(token)}, ${Date.now()})
    `);

    res.status(201).json({
      /** Shown once. The client pastes this into its settings. */
      token,
      device: { id, label, hint: describeToken(token), createdAt: Date.now(), lastUsedAt: null, revokedAt: null },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao criar dispositivo", details: msg });
  }
});

/**
 * Revokes a device.
 *
 * The row is kept and stamped rather than deleted, so the hash of a token that
 * leaked stays occupied and the user can still see the device existed. The
 * scope is the caller's own rows — a device id is guessable enough that the
 * user_id in the WHERE is doing real work.
 */
router.delete("/device-tokens/:id", requireAuth, async (req: AuthRequest, res) => {
  const refusal = refuseDevice(req);
  if (refusal) {
    res.status(refusal.status).json(refusal.body);
    return;
  }

  try {
    const rows = await db.execute(sql`
      UPDATE "device_tokens"
         SET "revoked_at" = ${Date.now()}
       WHERE "id" = ${req.params.id}
         AND "user_id" = ${req.user!.id}
         AND "revoked_at" IS NULL
      RETURNING "id"
    `);

    if ((rows as unknown as { id: string }[]).length === 0) {
      // Either it is not theirs or it was already revoked. The two are not
      // distinguished on purpose: saying which would confirm that somebody
      // else's device id exists.
      res.status(404).json({ error: "Dispositivo não encontrado", code: "DEVICE_NOT_FOUND" });
      return;
    }

    res.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao revogar dispositivo", details: msg });
  }
});

export default router;
