import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";
import { getUncachableStripeClient } from "./stripeClient";
import { sendAdminAlertNewSubscription } from "./emailClient";
import type Stripe from "stripe";

const VALID_PLAN_TIERS: Record<string, "pro" | "ultra"> = {
  pro: "pro",
  ultra: "ultra",
};

type PlanScope = "manager" | "player" | "total";
type PlanTier = "pro" | "ultra";
const PLAN_RANK: Record<string, number> = { free: 0, pro: 1, ultra: 2 };

function scopeFromProduct(product: Stripe.Product): PlanScope {
  const meta = (product.metadata?.planScope ?? "").toLowerCase();
  if (meta === "player" || meta === "manager" || meta === "total") return meta;
  // Fallback by product name (legacy products have no planScope).
  const name = product.name.toLowerCase();
  if (name.includes("total")) return "total";
  if (name.includes("jogador") || name.includes("player")) return "player";
  return "manager";
}

function tierFromProduct(product: Stripe.Product): PlanTier | null {
  const metaTier = (product.metadata?.planTier ?? "").toLowerCase();
  if (VALID_PLAN_TIERS[metaTier]) return VALID_PLAN_TIERS[metaTier];
  const name = product.name.toLowerCase();
  if (name.includes("ultra")) return "ultra";
  if (name.includes("pro")) return "pro";
  return null;
}

async function getPlanInfoFromPriceId(priceId: string): Promise<{ tier: PlanTier; scope: PlanScope } | null> {
  const stripe = await getUncachableStripeClient();
  const price = await stripe.prices.retrieve(priceId, { expand: ["product"] });
  const product = price.product as Stripe.Product;
  const tier = tierFromProduct(product);
  if (!tier) {
    logger.warn({ priceId, productName: product.name }, "Price has no valid planTier and name doesn't match");
    return null;
  }
  return { tier, scope: scopeFromProduct(product) };
}

// Fields to set on the user for a purchase of (scope, tier), with per-field
// downgrade protection so renewals / races never lower an existing plan. A
// "total" scope touches both plans.
function planUpdateFor(scope: PlanScope, tier: PlanTier, current: { plan: string; playerPlan: string }): Partial<{ plan: PlanTier; playerPlan: PlanTier }> {
  const set: Partial<{ plan: PlanTier; playerPlan: PlanTier }> = {};
  if ((scope === "manager" || scope === "total") && (PLAN_RANK[tier] ?? 0) >= (PLAN_RANK[current.plan] ?? 0)) {
    set.plan = tier;
  }
  if ((scope === "player" || scope === "total") && (PLAN_RANK[tier] ?? 0) >= (PLAN_RANK[current.playerPlan] ?? 0)) {
    set.playerPlan = tier;
  }
  return set;
}

export async function handleStripeEvent(event: Stripe.Event): Promise<void> {
  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode !== "subscription") break;

        const userId = session.metadata?.userId;
        const isNewUser = session.metadata?.newUser === "true";
        const stripeCustomerId = typeof session.customer === "string" ? session.customer : null;

        if (!userId && !isNewUser) {
          logger.warn({ sessionId: session.id }, "checkout.session.completed: no userId or newUser metadata");
          break;
        }

        // Resolve tier + scope. Prefer the price/product (authoritative); fall
        // back to session metadata for the tier.
        let info: { tier: PlanTier; scope: PlanScope } | null = null;
        const stripe = await getUncachableStripeClient();
        const lineItems = await stripe.checkout.sessions.listLineItems(session.id, { limit: 1 });
        const priceId = lineItems.data?.[0]?.price?.id ?? null;
        if (priceId) info = await getPlanInfoFromPriceId(priceId);
        if (!info) {
          const metaTier = (session.metadata?.planTier ?? "").toLowerCase();
          const metaScope = (session.metadata?.planScope ?? "manager").toLowerCase();
          if (VALID_PLAN_TIERS[metaTier]) {
            info = { tier: VALID_PLAN_TIERS[metaTier], scope: (metaScope === "player" || metaScope === "total") ? metaScope : "manager" };
          }
        }
        if (!info) {
          logger.warn({ sessionId: session.id }, "checkout.session.completed: could not resolve plan");
          break;
        }

        if (isNewUser) {
          const { userName, userEmail, userPasswordHash } = session.metadata ?? {};
          if (!userEmail || !userPasswordHash || !userName) {
            logger.warn({ sessionId: session.id }, "checkout.session.completed: newUser missing metadata fields");
            break;
          }
          const set = planUpdateFor(info.scope, info.tier, { plan: "free", playerPlan: "free" });
          const existing = await db.select({ id: usersTable.id, plan: usersTable.plan, playerPlan: usersTable.playerPlan }).from(usersTable).where(eq(usersTable.email, userEmail)).limit(1);
          if (existing.length === 0) {
            const [newUser] = await db.insert(usersTable).values({
              email: userEmail,
              passwordHash: userPasswordHash,
              name: userName,
              createdAt: Date.now(),
              plan: set.plan ?? "free",
              playerPlan: set.playerPlan ?? "free",
              aiUsageCount: 0,
              aiUsageResetDate: "",
              ...(stripeCustomerId ? { stripeCustomerId } : {}),
            }).returning();
            logger.info({ userId: newUser.id, ...info, stripeCustomerId }, "New user created via checkout.session.completed");
          } else {
            const applied = planUpdateFor(info.scope, info.tier, { plan: existing[0].plan, playerPlan: existing[0].playerPlan });
            await db.update(usersTable)
              .set({ ...applied, ...(stripeCustomerId ? { stripeCustomerId } : {}) })
              .where(eq(usersTable.id, existing[0].id));
            logger.info({ userId: existing[0].id, ...info }, "Existing user plan updated via checkout.session.completed");
          }
          break;
        }

        const [current] = await db.select({ plan: usersTable.plan, playerPlan: usersTable.playerPlan }).from(usersTable).where(eq(usersTable.id, Number(userId))).limit(1);
        const applied = planUpdateFor(info.scope, info.tier, { plan: current?.plan ?? "free", playerPlan: current?.playerPlan ?? "free" });
        await db
          .update(usersTable)
          .set({ ...applied, ...(stripeCustomerId ? { stripeCustomerId } : {}) })
          .where(eq(usersTable.id, Number(userId)));

        logger.info({ userId, ...info, applied, stripeCustomerId }, "Plan activated via checkout.session.completed");

        try {
          const [updatedUser] = await db
            .select({ name: usersTable.name, email: usersTable.email })
            .from(usersTable)
            .where(eq(usersTable.id, Number(userId)))
            .limit(1);
          if (updatedUser) {
            sendAdminAlertNewSubscription(updatedUser.name, updatedUser.email, info.tier)
              .catch((err) => logger.error({ err }, "admin subscription alert failed"));
          }
        } catch { /* non-fatal */ }

        break;
      }

      case "customer.subscription.updated": {
        const subscription = event.data.object as Stripe.Subscription;
        const customerId = typeof subscription.customer === "string" ? subscription.customer : null;
        if (!customerId) break;
        if (subscription.status !== "active") break;

        const priceId = subscription.items?.data?.[0]?.price?.id;
        if (!priceId) break;
        const info = await getPlanInfoFromPriceId(priceId);
        if (!info) break;

        const [current] = await db
          .select({ plan: usersTable.plan, playerPlan: usersTable.playerPlan })
          .from(usersTable)
          .where(eq(usersTable.stripeCustomerId, customerId))
          .limit(1);
        const applied = planUpdateFor(info.scope, info.tier, { plan: current?.plan ?? "free", playerPlan: current?.playerPlan ?? "free" });
        if (Object.keys(applied).length === 0) {
          logger.warn({ customerId, ...info, current }, "subscription.updated would downgrade — skipping");
          break;
        }
        await db
          .update(usersTable)
          .set({ ...applied, stripeCustomerId: customerId })
          .where(eq(usersTable.stripeCustomerId, customerId));

        logger.info({ customerId, ...info, applied }, "Plan updated via customer.subscription.updated");
        break;
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription;
        const customerId = typeof subscription.customer === "string" ? subscription.customer : null;
        if (!customerId) break;

        // Only clear the plan(s) this subscription covered.
        const priceId = subscription.items?.data?.[0]?.price?.id;
        let scope: PlanScope = "manager";
        if (priceId) {
          const info = await getPlanInfoFromPriceId(priceId);
          if (info) scope = info.scope;
        }
        const set: Partial<{ plan: "free"; playerPlan: "free" }> = {};
        if (scope === "manager" || scope === "total") set.plan = "free";
        if (scope === "player" || scope === "total") set.playerPlan = "free";
        await db
          .update(usersTable)
          .set(set)
          .where(eq(usersTable.stripeCustomerId, customerId));

        logger.info({ customerId, scope }, "Plan(s) downgraded to free via subscription.deleted");
        break;
      }

      default:
        break;
    }
  } catch (err) {
    logger.error({ err, eventType: event.type }, "Error handling Stripe event");
    throw err;
  }
}
