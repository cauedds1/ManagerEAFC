import { Router } from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import crypto from "crypto";
import { db, usersTable, careersTable, referralsTable, bugReportsTable } from "@workspace/db";
import { eq, isNull } from "drizzle-orm";
import { requireAuth, signToken, signDemoToken, type AuthRequest } from "../middleware/auth";
import { getUncachableStripeClient } from "../lib/stripeClient";
import type Stripe from "stripe";
import {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendSubscriptionActivatedEmail,
  sendReferralConvertedEmail,
  sendAdminAlertNewUser,
  sendAdminAlertNewSubscription,
} from "../lib/emailClient";

const router = Router();

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Muitas tentativas. Tente novamente em 15 minutos." },
});

// Separate budget for the verification-code dance (verify + resend): a
// legitimate signup mistyping a code a few times must not lock them out of
// LOGIN for 15 minutes — the shared instance did exactly that.
const codeRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Muitas tentativas. Tente novamente em 15 minutos." },
});

function generateReferralCode(): string {
  return crypto.randomBytes(4).toString("hex");
}

/** 6-digit numeric confirmation/reset code */
function generateCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

router.post("/auth/register", authRateLimit, async (req, res) => {
  try {
    const { email, password, name, lang: rawLang } = req.body as { email?: string; password?: string; name?: string; lang?: string };
    const lang = (rawLang === "en" || rawLang === "de" || rawLang === "es") ? rawLang : "pt";

    if (!email?.trim() || !password || !name?.trim()) {
      return res.status(400).json({ error: "Email, senha e nome são obrigatórios" });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: "Senha deve ter no mínimo 6 caracteres" });
    }

    const normEmail = email.toLowerCase().trim();
    const existing = await db.select().from(usersTable).where(eq(usersTable.email, normEmail)).limit(1);
    if (existing.length > 0) {
      // An UNVERIFIED account was never claimed by the email's owner — let a
      // re-register retake it (new password/name) and send a fresh code.
      if (!existing[0].emailVerified) {
        // Re-send a fresh code but NEVER overwrite the password/name: doing so
        // would let anyone reset an unverified account's password before its
        // real owner finishes verifying (griefing). If the original registrant
        // forgot their password, forgot-password works after verifying.
        const code = generateCode();
        await db.update(usersTable)
          .set({
            emailVerificationToken: code,
            emailVerificationTokenExpiresAt: Date.now() + 24 * 60 * 60 * 1000,
          })
          .where(eq(usersTable.id, existing[0].id));
        sendVerificationEmail(normEmail, existing[0].name, code, (existing[0].lang ?? lang) as "pt" | "en" | "de" | "es")
          .catch((err) => console.error("[email] verification email failed:", err));
        return res.status(201).json({ requiresEmailVerification: true, emailSent: true, email: normEmail });
      }
      return res.status(409).json({ error: "Este e-mail já está em uso" });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    let referralCode = generateReferralCode();
    // Retry once if collision (extremely rare)
    const codeExists = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.referralCode, referralCode)).limit(1);
    if (codeExists.length > 0) referralCode = generateReferralCode();

    // Account starts UNVERIFIED: a 6-digit code goes out via Resend and the
    // session token is only issued by /auth/verify-email (which also sends the
    // welcome email + admin alert on success).
    const verificationToken = generateCode();
    const [user] = await db.insert(usersTable).values({
      email: normEmail,
      passwordHash,
      name: name.trim(),
      createdAt: Date.now(),
      plan: "free",
      aiUsageCount: 0,
      aiUsageResetDate: "",
      referralCode,
      lang,
      emailVerified: false,
      emailVerificationToken: verificationToken,
      emailVerificationTokenExpiresAt: Date.now() + 24 * 60 * 60 * 1000,
    }).returning();

    sendVerificationEmail(user.email, user.name, verificationToken, lang as "pt" | "en" | "de" | "es")
      .catch((err) => console.error("[email] verification email failed:", err));

    return res.status(201).json({ requiresEmailVerification: true, emailSent: true, email: user.email });
  } catch (err) {
    console.error("POST /auth/register error:", err);
    return res.status(500).json({ error: "Erro interno do servidor" });
  }
});

router.post("/auth/login", authRateLimit, async (req, res) => {
  try {
    const { email, password } = req.body as { email?: string; password?: string };

    if (!email?.trim() || !password) {
      return res.status(400).json({ error: "Email e senha são obrigatórios" });
    }

    const [user] = await db.select().from(usersTable).where(eq(usersTable.email, email.toLowerCase().trim())).limit(1);
    if (!user) {
      return res.status(401).json({ error: "E-mail ou senha incorretos" });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: "E-mail ou senha incorretos" });
    }

    // Unverified account: send a fresh code and bounce to the verify screen
    // (the frontend intercepts EMAIL_NOT_VERIFIED).
    if (!user.emailVerified) {
      const code = generateCode();
      await db.update(usersTable)
        .set({ emailVerificationToken: code, emailVerificationTokenExpiresAt: Date.now() + 24 * 60 * 60 * 1000 })
        .where(eq(usersTable.id, user.id));
      sendVerificationEmail(user.email, user.name, code, (user.lang ?? "pt") as "pt" | "en" | "de" | "es")
        .catch((err) => console.error("[email] verification email failed:", err));
      return res.status(403).json({ error: "Confirme seu e-mail para entrar. Enviamos um novo código.", code: "EMAIL_NOT_VERIFIED", email: user.email });
    }

    db.update(usersTable).set({ lastLoginAt: Date.now() }).where(eq(usersTable.id, user.id)).catch((err) => {
      console.error("Failed to update last_login_at:", err);
    });

    const token = signToken({ id: user.id, email: user.email, name: user.name, plan: user.plan });
    return res.json({
      token,
      user: { id: user.id, email: user.email, name: user.name, plan: user.plan, playerPlan: user.playerPlan ?? "free", lang: user.lang ?? "pt" },
    });
  } catch (err) {
    console.error("POST /auth/login error:", err);
    return res.status(500).json({ error: "Erro interno do servidor" });
  }
});

router.get("/auth/me", requireAuth, async (req: AuthRequest, res) => {
  try {
    const [freshUser] = await db
      .select({ id: usersTable.id, email: usersTable.email, name: usersTable.name, plan: usersTable.plan, playerPlan: usersTable.playerPlan, lang: usersTable.lang })
      .from(usersTable)
      .where(eq(usersTable.id, req.user!.id))
      .limit(1);

    if (!freshUser) {
      return res.status(404).json({ error: "Usuário não encontrado" });
    }

    return res.json({ user: freshUser });
  } catch (err) {
    console.error("GET /auth/me error:", err);
    return res.json({ user: req.user });
  }
});

router.patch("/auth/lang", requireAuth, async (req: AuthRequest, res) => {
  const { lang } = req.body as { lang?: string };
  if (lang !== "pt" && lang !== "en" && lang !== "de" && lang !== "es") {
    return res.status(400).json({ error: "lang deve ser 'pt', 'en', 'de' ou 'es'" });
  }
  try {
    await db.update(usersTable).set({ lang }).where(eq(usersTable.id, req.user!.id));
    return res.json({ ok: true, lang });
  } catch (err) {
    console.error("PATCH /auth/lang error:", err);
    return res.status(500).json({ error: "Erro ao salvar preferência de idioma" });
  }
});

router.post("/auth/from-checkout", async (req, res) => {
  try {
    const { sessionId } = req.body as { sessionId?: string };
    if (!sessionId || typeof sessionId !== "string") {
      return res.status(400).json({ error: "sessionId obrigatório" });
    }

    const stripe = await getUncachableStripeClient();

    let session: Stripe.Checkout.Session;
    try {
      session = await stripe.checkout.sessions.retrieve(sessionId);
    } catch {
      return res.status(400).json({ error: "Sessão de pagamento não encontrada" });
    }

    if (session.payment_status !== "paid" || session.status !== "complete") {
      return res.status(402).json({ error: "Pagamento ainda não confirmado. Aguarde alguns instantes." });
    }

    const { userName, userEmail, userPasswordHash, planTier, referralRef } = session.metadata ?? {};
    if (!userEmail || !userPasswordHash || !userName) {
      return res.status(400).json({ error: "Dados de registro não encontrados na sessão" });
    }

    if (planTier !== "pro" && planTier !== "ultra") {
      console.error("[from-checkout] unrecognised planTier in session metadata", { planTier, sessionId });
      return res.status(400).json({ error: "Plano inválido na sessão de pagamento" });
    }
    const validPlan: "pro" | "ultra" = planTier;
    // Which mode(s) the purchased product unlocks — a "player" purchase must
    // set player_plan, never grant the manager plan (and vice-versa).
    const scopeRaw = (session.metadata?.planScope ?? "manager").toLowerCase();
    const scope: "manager" | "player" | "total" = scopeRaw === "player" || scopeRaw === "total" ? scopeRaw : "manager";
    const RANK: Record<string, number> = { free: 0, pro: 1, ultra: 2 };
    const stripeCustomerId = typeof session.customer === "string" ? session.customer : null;

    const existingRows = await db.select().from(usersTable).where(eq(usersTable.email, userEmail)).limit(1);

    let user: typeof existingRows[0];
    let isNewUser = false;

    if (existingRows.length > 0) {
      user = existingRows[0];
      const set: Partial<{ plan: "pro" | "ultra"; playerPlan: "pro" | "ultra" }> = {};
      if ((scope === "manager" || scope === "total") && (RANK[validPlan] ?? 0) > (RANK[user.plan] ?? 0)) set.plan = validPlan;
      if ((scope === "player" || scope === "total") && (RANK[validPlan] ?? 0) > (RANK[user.playerPlan ?? "free"] ?? 0)) set.playerPlan = validPlan;
      if (Object.keys(set).length > 0 || stripeCustomerId || !user.emailVerified) {
        await db.update(usersTable)
          .set({ ...set, emailVerified: true, ...(stripeCustomerId ? { stripeCustomerId } : {}) })
          .where(eq(usersTable.id, user.id));
        user = { ...user, ...set, emailVerified: true };
      }
    } else {
      isNewUser = true;
      let referralCode = generateReferralCode();
      const codeExists = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.referralCode, referralCode)).limit(1);
      if (codeExists.length > 0) referralCode = generateReferralCode();

      const [newUser] = await db.insert(usersTable).values({
        email: userEmail,
        passwordHash: userPasswordHash,
        name: userName,
        createdAt: Date.now(),
        plan: scope === "manager" || scope === "total" ? validPlan : "free",
        playerPlan: scope === "player" || scope === "total" ? validPlan : "free",
        aiUsageCount: 0,
        aiUsageResetDate: "",
        referralCode,
        // Completing a paid checkout with this address is stronger proof of
        // ownership than the 6-digit code — skip the verification gate.
        emailVerified: true,
        ...(stripeCustomerId ? { stripeCustomerId } : {}),
      }).returning();
      user = newUser;
    }

    // Send subscription activated email
    sendSubscriptionActivatedEmail(user.email, user.name, validPlan, (user.lang ?? "pt") as "pt" | "en" | "de" | "es")
      .catch((err) => console.error("[email] subscription activated email failed:", err));
    sendAdminAlertNewSubscription(user.name, user.email, validPlan)
      .catch((err) => console.error("[email] admin subscription alert failed:", err));

    // Create referral record if referralRef code was provided and this is a paid plan
    if (referralRef && isNewUser) {
      try {
        const [referrer] = await db
          .select({ id: usersTable.id, email: usersTable.email, name: usersTable.name, lang: usersTable.lang })
          .from(usersTable)
          .where(eq(usersTable.referralCode, referralRef))
          .limit(1);
        if (referrer && referrer.id !== user.id) {
          await db.insert(referralsTable).values({
            referrerId: referrer.id,
            referredId: user.id,
            referredPlan: validPlan,
            status: "pending",
            createdAt: Date.now(),
          });
          sendReferralConvertedEmail(referrer.email, referrer.name, user.name, (referrer.lang ?? "pt") as "pt" | "en" | "de" | "es")
            .catch((err) => console.error("[email] referral converted email failed:", err));
        }
      } catch (refErr) {
        console.error("Non-fatal: failed to create referral record:", refErr);
      }
    }

    const token = signToken({ id: user.id, email: user.email, name: user.name, plan: user.plan });
    return res.status(200).json({
      token,
      user: { id: user.id, email: user.email, name: user.name, plan: user.plan, playerPlan: user.playerPlan ?? "free" },
    });
  } catch (err) {
    console.error("POST /auth/from-checkout error:", err);
    return res.status(500).json({ error: "Erro interno do servidor" });
  }
});

// GET /api/referrals/my-link — returns authenticated user's referral link
router.get("/referrals/my-link", requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    let [user] = await db
      .select({ id: usersTable.id, referralCode: usersTable.referralCode })
      .from(usersTable)
      .where(eq(usersTable.id, userId))
      .limit(1);

    if (!user) return res.status(404).json({ error: "Usuário não encontrado" });

    // Lazy-generate referral code if missing (backfill for pre-existing users)
    if (!user.referralCode) {
      let code = generateReferralCode();
      const collision = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.referralCode, code)).limit(1);
      if (collision.length > 0) code = generateReferralCode();
      await db.update(usersTable).set({ referralCode: code }).where(eq(usersTable.id, userId));
      user = { ...user, referralCode: code };
    }

    const origin = process.env.FRONTEND_URL || `https://${process.env.REPLIT_DEV_DOMAIN ?? "localhost:5000"}`;
    return res.json({ code: user.referralCode, url: `${origin}/?ref=${user.referralCode}` });
  } catch (err) {
    console.error("GET /referrals/my-link error:", err);
    return res.status(500).json({ error: "Erro interno" });
  }
});

const demoRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Muitas tentativas de demo. Tente novamente mais tarde." },
});

const DEMO_EMAIL = "demo@fc-career-manager.app";
const DEMO_NAME = "Demo Coach";

router.get("/auth/demo", demoRateLimit, async (_req, res) => {
  try {
    let demoUser = await db
      .select({ id: usersTable.id, email: usersTable.email, name: usersTable.name, plan: usersTable.plan })
      .from(usersTable)
      .where(eq(usersTable.email, DEMO_EMAIL))
      .limit(1)
      .then((rows) => rows[0] ?? null);

    if (!demoUser) {
      const passwordHash = await bcrypt.hash(`demo-${Date.now()}`, 12);
      const [inserted] = await db.insert(usersTable).values({
        email: DEMO_EMAIL,
        passwordHash,
        name: DEMO_NAME,
        createdAt: Date.now(),
        plan: "pro",
        aiUsageCount: 0,
        aiUsageResetDate: "",
        emailVerified: true,
      }).returning();
      demoUser = inserted;
    }

    const token = signDemoToken({ id: demoUser.id, email: demoUser.email, name: demoUser.name, plan: demoUser.plan ?? "pro" });

    const careers = await db
      .select({ id: careersTable.id })
      .from(careersTable)
      .where(eq(careersTable.userId, demoUser.id))
      .limit(1);

    return res.json({
      token,
      user: { id: demoUser.id, email: demoUser.email, name: demoUser.name, plan: demoUser.plan ?? "pro" },
      careerId: careers[0]?.id ?? null,
    });
  } catch (err) {
    console.error("GET /auth/demo error:", err);
    return res.status(500).json({ error: "Erro interno do servidor" });
  }
});

// POST /api/auth/verify-email — accepts { email, code } and returns JWT on success
router.post("/auth/verify-email", codeRateLimit, async (req, res) => {
  try {
    const { email, code } = req.body as { email?: string; code?: string };
    if (!email?.trim() || !code?.trim()) {
      return res.status(400).json({ error: "E-mail e código são obrigatórios" });
    }

    const [user] = await db
      .select({
        id: usersTable.id,
        email: usersTable.email,
        name: usersTable.name,
        plan: usersTable.plan,
        playerPlan: usersTable.playerPlan,
        lang: usersTable.lang,
        emailVerified: usersTable.emailVerified,
        emailVerificationToken: usersTable.emailVerificationToken,
        emailVerificationTokenExpiresAt: usersTable.emailVerificationTokenExpiresAt,
      })
      .from(usersTable)
      .where(eq(usersTable.email, email.toLowerCase().trim()))
      .limit(1);

    if (!user) {
      return res.status(400).json({ error: "Código inválido ou expirado.", code: "INVALID_CODE" });
    }

    // Already verified — just sign in
    if (user.emailVerified) {
      const token = signToken({ id: user.id, email: user.email, name: user.name, plan: user.plan });
      return res.json({ token, user: { id: user.id, email: user.email, name: user.name, plan: user.plan, playerPlan: user.playerPlan ?? "free", lang: user.lang ?? "pt" } });
    }

    if (user.emailVerificationToken !== code.trim()) {
      return res.status(400).json({ error: "Código inválido ou expirado.", code: "INVALID_CODE" });
    }
    if (user.emailVerificationTokenExpiresAt && Date.now() > user.emailVerificationTokenExpiresAt) {
      return res.status(400).json({ error: "Código expirado. Solicite um novo.", code: "EXPIRED_CODE" });
    }

    await db.update(usersTable)
      .set({ emailVerificationToken: null, emailVerificationTokenExpiresAt: null, emailVerified: true })
      .where(eq(usersTable.id, user.id));

    // Orphan-career claim moved here from register: only a VERIFIED owner may
    // vacuum unowned careers (register is reachable by anyone typing an email).
    await db.update(careersTable)
      .set({ userId: user.id })
      .where(isNull(careersTable.userId));

    sendWelcomeEmail(user.email, user.name, (user.lang ?? "pt") as "pt" | "en" | "de" | "es")
      .catch((err) => console.error("[email] welcome email failed:", err));
    sendAdminAlertNewUser(user.name, user.email)
      .catch((err) => console.error("[email] admin new user alert failed:", err));

    const token = signToken({ id: user.id, email: user.email, name: user.name, plan: user.plan });
    return res.json({
      token,
      user: { id: user.id, email: user.email, name: user.name, plan: user.plan, playerPlan: user.playerPlan ?? "free", lang: user.lang ?? "pt" },
    });
  } catch (err) {
    console.error("POST /auth/verify-email error:", err);
    return res.status(500).json({ error: "Erro interno do servidor" });
  }
});

// POST /api/auth/resend-verification
router.post("/auth/resend-verification", codeRateLimit, async (req, res) => {
  try {
    const { email } = req.body as { email?: string };
    if (!email?.trim()) return res.status(400).json({ error: "E-mail obrigatório" });

    const [user] = await db
      .select({ id: usersTable.id, name: usersTable.name, email: usersTable.email, emailVerified: usersTable.emailVerified, lang: usersTable.lang })
      .from(usersTable)
      .where(eq(usersTable.email, email.toLowerCase().trim()))
      .limit(1);

    if (!user || user.emailVerified) return res.json({ ok: true }); // silent

    const verificationToken = generateCode(); // 6-digit code
    const verificationTokenExpiresAt = Date.now() + 24 * 60 * 60 * 1000;

    await db.update(usersTable)
      .set({ emailVerificationToken: verificationToken, emailVerificationTokenExpiresAt: verificationTokenExpiresAt })
      .where(eq(usersTable.id, user.id));

    sendVerificationEmail(user.email, user.name, verificationToken, (user.lang ?? "pt") as "pt" | "en" | "de" | "es")
      .catch((err) => console.error("[email] resend verification email failed:", err));

    return res.json({ ok: true });
  } catch (err) {
    console.error("POST /auth/resend-verification error:", err);
    return res.status(500).json({ error: "Erro interno do servidor" });
  }
});

// POST /api/auth/forgot-password
router.post("/auth/forgot-password", authRateLimit, async (req, res) => {
  try {
    const { email } = req.body as { email?: string };
    if (!email?.trim()) return res.status(400).json({ error: "E-mail obrigatório" });

    const [user] = await db
      .select({ id: usersTable.id, name: usersTable.name, email: usersTable.email })
      .from(usersTable)
      .where(eq(usersTable.email, email.toLowerCase().trim()))
      .limit(1);

    // Always return 200 to avoid email enumeration
    if (!user) return res.json({ ok: true });

    const resetToken = generateCode(); // 6-digit code
    const resetTokenExpiresAt = Date.now() + 60 * 60 * 1000; // 1h

    await db.update(usersTable)
      .set({ passwordResetToken: resetToken, passwordResetTokenExpiresAt: resetTokenExpiresAt })
      .where(eq(usersTable.id, user.id));

    sendPasswordResetEmail(user.email, user.name, resetToken)
      .catch((err) => console.error("[email] password reset email failed:", err));

    return res.json({ ok: true });
  } catch (err) {
    console.error("POST /auth/forgot-password error:", err);
    return res.status(500).json({ error: "Erro interno do servidor" });
  }
});

// POST /api/auth/verify-reset-code — validates the 6-digit code before showing the new password form
router.post("/auth/verify-reset-code", authRateLimit, async (req, res) => {
  try {
    const { email, code } = req.body as { email?: string; code?: string };
    if (!email?.trim() || !code?.trim()) {
      return res.status(400).json({ error: "E-mail e código são obrigatórios" });
    }

    const [user] = await db
      .select({
        id: usersTable.id,
        passwordResetToken: usersTable.passwordResetToken,
        passwordResetTokenExpiresAt: usersTable.passwordResetTokenExpiresAt,
      })
      .from(usersTable)
      .where(eq(usersTable.email, email.toLowerCase().trim()))
      .limit(1);

    if (!user || user.passwordResetToken !== code.trim()) {
      return res.status(400).json({ error: "Código inválido ou expirado.", code: "INVALID_CODE" });
    }
    if (user.passwordResetTokenExpiresAt && Date.now() > user.passwordResetTokenExpiresAt) {
      return res.status(400).json({ error: "Código expirado. Solicite um novo.", code: "EXPIRED_CODE" });
    }

    return res.json({ ok: true });
  } catch (err) {
    console.error("POST /auth/verify-reset-code error:", err);
    return res.status(500).json({ error: "Erro interno do servidor" });
  }
});

// POST /api/auth/reset-password — accepts { email, code, password }
router.post("/auth/reset-password", authRateLimit, async (req, res) => {
  try {
    const { email, code, password } = req.body as { email?: string; code?: string; password?: string };
    if (!email?.trim() || !code?.trim() || !password) {
      return res.status(400).json({ error: "E-mail, código e senha são obrigatórios" });
    }
    if (password.length < 6) return res.status(400).json({ error: "Senha deve ter no mínimo 6 caracteres" });

    const [user] = await db
      .select({
        id: usersTable.id,
        passwordResetToken: usersTable.passwordResetToken,
        passwordResetTokenExpiresAt: usersTable.passwordResetTokenExpiresAt,
      })
      .from(usersTable)
      .where(eq(usersTable.email, email.toLowerCase().trim()))
      .limit(1);

    if (!user || user.passwordResetToken !== code.trim()) {
      return res.status(400).json({ error: "Código inválido ou expirado." });
    }
    if (user.passwordResetTokenExpiresAt && Date.now() > user.passwordResetTokenExpiresAt) {
      return res.status(400).json({ error: "Código expirado. Solicite uma nova redefinição de senha." });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    // Completing a reset proves control of the inbox — count it as verification
    // so the user isn't bounced back to the code screen at login.
    await db.update(usersTable)
      .set({ passwordHash, passwordResetToken: null, passwordResetTokenExpiresAt: null, emailVerified: true, emailVerificationToken: null, emailVerificationTokenExpiresAt: null })
      .where(eq(usersTable.id, user.id));

    return res.json({ ok: true, message: "Senha redefinida com sucesso!" });
  } catch (err) {
    console.error("POST /auth/reset-password error:", err);
    return res.status(500).json({ error: "Erro interno do servidor" });
  }
});

// POST /api/auth/cancel-feedback — user-facing, requires auth
router.post("/auth/cancel-feedback", requireAuth, async (req: AuthRequest, res) => {
  try {
    const { reason, details } = req.body as { reason?: string; details?: string };
    if (!reason || typeof reason !== "string" || !reason.trim()) {
      return res.status(400).json({ error: "Motivo obrigatório" });
    }
    const trimmedReason = reason.trim().slice(0, 200);
    const trimmedDetails = details && typeof details === "string" ? details.trim() : "";

    const description = `CANCEL FEEDBACK: ${trimmedReason}${trimmedDetails ? " — " + trimmedDetails : ""}`;

    await db.insert(bugReportsTable).values({
      userId: req.user!.id,
      userEmail: req.user!.email,
      description: description.slice(0, 2000),
      page: "cancellation",
      status: "open",
      createdAt: Date.now(),
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error("POST /auth/cancel-feedback error:", err);
    return res.status(500).json({ error: "Erro interno do servidor" });
  }
});

router.post("/users/push-token", requireAuth, async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  const { token, platform } = req.body as { token?: string; platform?: string };
  if (!token || !userId) {
    res.status(400).json({ error: "token and authenticated user required" });
    return;
  }
  try {
    await db
      .update(usersTable)
      .set({ pushToken: token })
      .where(eq(usersTable.id, userId));
    console.log(`[push] token registered for user ${userId} (${platform ?? "unknown"})`);
    res.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao salvar push token", details: msg });
  }
});

export default router;
