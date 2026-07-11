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

// Resolve a customer's entitlement from their REMAINING active subscriptions.
// Used on cancellation so multi-subscription users never lose a scope that
// another still-active subscription covers, and so an unreadable product can't
// leak a paid plan forever.
async function entitlementFromActiveSubs(customerId: string, excludeSubId?: string): Promise<{ plan: PlanTier | "free"; playerPlan: PlanTier | "free" }> {
  const stripe = await getUncachableStripeClient();
  const best: { plan: PlanTier | "free"; playerPlan: PlanTier | "free" } = { plan: "free", playerPlan: "free" };
  const subs = await stripe.subscriptions.list({ customer: customerId, status: "active", limit: 20 });
  for (const s of subs.data) {
    if (excludeSubId && s.id === excludeSubId) continue;
    const priceId = s.items?.data?.[0]?.price?.id;
    if (!priceId) continue;
    const info = await getPlanInfoFromPriceId(priceId).catch(() => null);
    if (!info) continue;
    if ((info.scope === "manager" || info.scope === "total") && (PLAN_RANK[info.tier] ?? 0) > (PLAN_RANK[best.plan] ?? 0)) best.plan = info.tier;
    if ((info.scope === "player" || info.scope === "total") && (PLAN_RANK[info.tier] ?? 0) > (PLAN_RANK[best.playerPlan] ?? 0)) best.playerPlan = info.tier;
  }
  return best;
}

// After a new purchase, schedule cancellation (at period end) of any OTHER
// active subscription that the new one fully supersedes — otherwise an
// in-app "upgrade" leaves the old subscription billing alongside the new one.
async function cancelSupersededSubscriptions(customerId: string, newInfo: { tier: PlanTier; scope: PlanScope }, newSubId: string | null): Promise<void> {
  // Without the new subscription's id we cannot exclude it from the sweep —
  // an equal-scope/equal-tier purchase would match its own supersede predicate
  // and cancel itself. Bail out; double-billing is recoverable, self-cancel isn't.
  if (!newSubId) {
    logger.warn({ customerId, newInfo }, "cancelSupersededSubscriptions: no new subscription id, skipping sweep");
    return;
  }
  const stripe = await getUncachableStripeClient();
  const covers = (a: PlanScope, b: PlanScope) => a === "total" || a === b;
  const subs = await stripe.subscriptions.list({ customer: customerId, status: "active", limit: 20 });
  for (const s of subs.data) {
    if (newSubId && s.id === newSubId) continue;
    if (s.cancel_at_period_end) continue;
    const priceId = s.items?.data?.[0]?.price?.id;
    if (!priceId) continue;
    const info = await getPlanInfoFromPriceId(priceId).catch(() => null);
    if (!info) continue;
    if (covers(newInfo.scope, info.scope) && (PLAN_RANK[info.tier] ?? 0) <= (PLAN_RANK[newInfo.tier] ?? 0)) {
      await stripe.subscriptions.update(s.id, { cancel_at_period_end: true });
      logger.info({ customerId, cancelledSub: s.id, replacedBy: newSubId, old: info, new: newInfo }, "Superseded subscription scheduled for cancellation");
    }
  }
}

// Heal a customer's state against Stripe (legacy multi-subscription accounts:
// upgrades made before the supersede sweep existed left the old subscription
// active, double-billing and clobbering the plan on every renewal):
// 1) RAISE the DB plans to the entitlement of the active subscriptions —
//    never lower — so a downgraded-by-old-bug user is re-promoted on the next
//    event from any of their subscriptions.
// 2) Schedule cancellation (at period end) of subscriptions made redundant by
//    another active one: strictly lower tier on a covered scope, or an older
//    same-scope duplicate of the same tier (keeps the newest).
async function reconcileCustomerEntitlement(customerId: string): Promise<void> {
  const stripe = await getUncachableStripeClient();
  const subs = await stripe.subscriptions.list({ customer: customerId, status: "active", limit: 20 });
  const infos: Array<{ sub: Stripe.Subscription; info: { tier: PlanTier; scope: PlanScope } }> = [];
  for (const s of subs.data) {
    const priceId = s.items?.data?.[0]?.price?.id;
    if (!priceId) continue;
    const info = await getPlanInfoFromPriceId(priceId).catch(() => null);
    if (info) infos.push({ sub: s, info });
  }
  if (infos.length === 0) return;

  // 1) Raise-only plan sync.
  const best: { plan: PlanTier | "free"; playerPlan: PlanTier | "free" } = { plan: "free", playerPlan: "free" };
  for (const { info } of infos) {
    if ((info.scope === "manager" || info.scope === "total") && (PLAN_RANK[info.tier] ?? 0) > (PLAN_RANK[best.plan] ?? 0)) best.plan = info.tier;
    if ((info.scope === "player" || info.scope === "total") && (PLAN_RANK[info.tier] ?? 0) > (PLAN_RANK[best.playerPlan] ?? 0)) best.playerPlan = info.tier;
  }
  const [current] = await db
    .select({ plan: usersTable.plan, playerPlan: usersTable.playerPlan })
    .from(usersTable)
    .where(eq(usersTable.stripeCustomerId, customerId))
    .limit(1);
  if (current) {
    const raise: Partial<{ plan: PlanTier; playerPlan: PlanTier }> = {};
    if (best.plan !== "free" && (PLAN_RANK[best.plan] ?? 0) > (PLAN_RANK[current.plan] ?? 0)) raise.plan = best.plan;
    if (best.playerPlan !== "free" && (PLAN_RANK[best.playerPlan] ?? 0) > (PLAN_RANK[current.playerPlan] ?? 0)) raise.playerPlan = best.playerPlan;
    if (Object.keys(raise).length > 0) {
      await db.update(usersTable).set(raise).where(eq(usersTable.stripeCustomerId, customerId));
      logger.info({ customerId, raise, current }, "Entitlement raised via reconcile (active subs grant more than DB had)");
    }
  }

  // 2) Redundant-subscription sweep (same supersede rule as checkout).
  const covers = (a: PlanScope, b: PlanScope) => a === "total" || a === b;
  for (const { sub, info } of infos) {
    if (sub.cancel_at_period_end) continue;
    const superseded = infos.some(({ sub: other, info: oi }) => {
      if (other.id === sub.id) return false;
      if (!covers(oi.scope, info.scope)) return false;
      const diff = (PLAN_RANK[oi.tier] ?? 0) - (PLAN_RANK[info.tier] ?? 0);
      if (diff > 0) return true;
      // Equal tier: a total-scope sub absorbs a single-scope one; between
      // same-scope duplicates the NEWEST wins (the older one is the leftover).
      if (diff === 0) return oi.scope !== info.scope ? true : other.created > sub.created;
      return false;
    });
    if (superseded) {
      await stripe.subscriptions.update(sub.id, { cancel_at_period_end: true });
      logger.info({ customerId, cancelledSub: sub.id, tier: info.tier, scope: info.scope }, "Redundant subscription scheduled for cancellation via reconcile");
    }
  }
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
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode !== "subscription") break;

        const userId = session.metadata?.userId;
        const isNewUser = session.metadata?.newUser === "true";
        const stripeCustomerId = typeof session.customer === "string" ? session.customer : null;

        if (!userId && !isNewUser) {
          logger.warn({ sessionId: session.id }, "checkout.session.completed: no userId or newUser metadata");
          break;
        }

        // Grant plans only for CONFIRMED money. A card decline / unfinished
        // 3DS can leave the session "completed" with the invoice unpaid —
        // granting there gave users a plan they never paid for, which was
        // later removed ("system keeps downgrading me" complaints). The
        // unpaid path still persists the account/customer link so the later
        // async_payment_succeeded or subscription-activation event finds the
        // user and grants then.
        const paid = session.payment_status === "paid" || session.payment_status === "no_payment_required";
        if (!paid) {
          if (isNewUser) {
            const { userName, userEmail, userPasswordHash } = session.metadata ?? {};
            if (userEmail && userPasswordHash && userName) {
              const existing = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, userEmail)).limit(1);
              if (existing.length === 0) {
                await db.insert(usersTable).values({
                  email: userEmail,
                  passwordHash: userPasswordHash,
                  name: userName,
                  createdAt: Date.now(),
                  plan: "free",
                  playerPlan: "free",
                  aiUsageCount: 0,
                  aiUsageResetDate: "",
                  emailVerified: true,
                  ...(stripeCustomerId ? { stripeCustomerId } : {}),
                });
                logger.info({ userEmail, sessionId: session.id }, "User created via unpaid checkout — plan deferred until payment confirms");
              } else if (stripeCustomerId) {
                await db.update(usersTable).set({ stripeCustomerId }).where(eq(usersTable.id, existing[0].id));
              }
            }
          } else if (userId && stripeCustomerId) {
            await db.update(usersTable).set({ stripeCustomerId }).where(eq(usersTable.id, Number(userId)));
          }
          logger.info({ sessionId: session.id, paymentStatus: session.payment_status }, "Checkout completed but NOT paid — plan grant deferred");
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
              emailVerified: true,
              ...(stripeCustomerId ? { stripeCustomerId } : {}),
            }).returning();
            logger.info({ userId: newUser.id, ...info, stripeCustomerId }, "New user created via checkout.session.completed");
          } else {
            const applied = planUpdateFor(info.scope, info.tier, { plan: existing[0].plan, playerPlan: existing[0].playerPlan });
            // Paying with this address proves ownership — never leave a paying
            // user gated behind the email-verification screen.
            await db.update(usersTable)
              .set({ ...applied, emailVerified: true, ...(stripeCustomerId ? { stripeCustomerId } : {}) })
              .where(eq(usersTable.id, existing[0].id));
            logger.info({ userId: existing[0].id, ...info }, "Existing user plan updated via checkout.session.completed");
            // Same double-billing sweep as the logged-in path: this existing
            // email may already hold a now-superseded subscription.
            if (stripeCustomerId) {
              const newSubId = typeof session.subscription === "string" ? session.subscription : null;
              cancelSupersededSubscriptions(stripeCustomerId, info, newSubId)
                .catch((err) => logger.warn({ err, stripeCustomerId }, "cancelSupersededSubscriptions failed (non-fatal)"));
            }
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

        // Prevent double-billing: an in-app upgrade creates a NEW subscription,
        // so schedule the now-superseded one(s) to cancel at period end.
        if (stripeCustomerId) {
          const newSubId = typeof session.subscription === "string" ? session.subscription : null;
          cancelSupersededSubscriptions(stripeCustomerId, info, newSubId)
            .catch((err) => logger.warn({ err, stripeCustomerId }, "cancelSupersededSubscriptions failed (non-fatal)"));
        }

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

      case "checkout.session.async_payment_failed": {
        const session = event.data.object as Stripe.Checkout.Session;
        // Nothing to revoke — unpaid sessions never granted a plan.
        logger.warn({ sessionId: session.id, userId: session.metadata?.userId }, "Checkout async payment failed — no plan was granted");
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
        if (Object.keys(applied).length > 0) {
          await db
            .update(usersTable)
            .set({ ...applied, stripeCustomerId: customerId })
            .where(eq(usersTable.stripeCustomerId, customerId));
          logger.info({ customerId, ...info, applied }, "Plan updated via customer.subscription.updated");
        } else {
          logger.warn({ customerId, ...info, current }, "subscription.updated would downgrade — skipping");
        }

        // Self-heal legacy multi-subscription customers on every renewal: an
        // old lower-tier subscription renewing must not leave the user below
        // what their other active subscriptions grant, and redundant lower
        // subscriptions stop double-billing (cancelled at period end).
        reconcileCustomerEntitlement(customerId)
          .catch((err) => logger.warn({ err, customerId }, "reconcileCustomerEntitlement failed (non-fatal)"));
        break;
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription;
        const customerId = typeof subscription.customer === "string" ? subscription.customer : null;
        if (!customerId) break;

        // Recompute entitlement from whatever active subscriptions REMAIN,
        // instead of guessing this subscription's scope. Handles coexisting
        // manager/player/total subscriptions and unreadable products safely.
        let next: { plan: PlanTier | "free"; playerPlan: PlanTier | "free" };
        try {
          next = await entitlementFromActiveSubs(customerId, subscription.id);
        } catch (err) {
          // Can't reach Stripe — safest for revenue is to clear both scopes;
          // any surviving subscription restores its scope on its next
          // subscription.updated (renewal) event.
          logger.warn({ err, customerId }, "subscription.deleted: entitlement recompute failed, clearing both scopes");
          next = { plan: "free", playerPlan: "free" };
        }
        // Only rewrite the scope(s) the DELETED subscription covered — a plan
        // granted outside Stripe (admin/comp) on the OTHER scope must survive
        // an unrelated cancellation. Unknown scope → rewrite both (revenue-safe).
        const deletedPriceId = subscription.items?.data?.[0]?.price?.id;
        const deletedInfo = deletedPriceId ? await getPlanInfoFromPriceId(deletedPriceId).catch(() => null) : null;
        const set: Partial<{ plan: PlanTier | "free"; playerPlan: PlanTier | "free" }> = {};
        if (!deletedInfo || deletedInfo.scope === "manager" || deletedInfo.scope === "total") set.plan = next.plan;
        if (!deletedInfo || deletedInfo.scope === "player" || deletedInfo.scope === "total") set.playerPlan = next.playerPlan;
        await db
          .update(usersTable)
          .set(set)
          .where(eq(usersTable.stripeCustomerId, customerId));

        logger.info({ customerId, next, deletedScope: deletedInfo?.scope ?? "unknown", applied: set }, "Entitlement recomputed via subscription.deleted");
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
