import app from "./app";
import { logger } from "./lib/logger";
import { db, runMigrations, squadPlayersTable } from "@workspace/db";
import { inArray, sql, like } from "drizzle-orm";
import { getStripeSync } from "./lib/stripeClient";
import { startEmailCron } from "./lib/emailCron";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

async function applyMigrations() {
  const migrationsPath = process.env["MIGRATIONS_PATH"];
  if (!migrationsPath) {
    return;
  }
  // Retry up to 3 times with 2s backoff before giving up non-fatally.
  // Calling process.exit(1) here would cause a crash-loop (Railway restarts
  // up to 10× then gives up), leaving the server permanently down even after
  // the DB becomes available.  A non-fatal failure is safer: existing schema
  // is usually already correct from the post-merge `db push` step.
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await runMigrations(migrationsPath);
      logger.info({ migrationsPath }, "Database migrations applied");
      return;
    } catch (err) {
      if (attempt < 3) {
        logger.warn({ err, attempt }, "Database migration failed — retrying in 2s");
        await new Promise((r) => setTimeout(r, 2000));
      } else {
        logger.error({ err }, "Database migration failed after 3 attempts — server will start anyway, schema may be stale");
      }
    }
  }
}

async function initStripe() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    logger.warn("DATABASE_URL not set — skipping Stripe initialization");
    return;
  }

  try {
    logger.info("Initializing Stripe schema...");
    const { runMigrations: runStripeMigrations } = await import("stripe-replit-sync");
    await runStripeMigrations({ databaseUrl });
    logger.info("Stripe schema ready");
  } catch (err) {
    logger.warn({ err }, "Stripe schema migration failed (non-fatal)");
  }

  const isReplit = !!process.env.REPLIT_DOMAINS;

  try {
    const stripeSync = await getStripeSync();

    const webhookBaseUrl = isReplit
      ? `https://${process.env.REPLIT_DOMAINS!.split(",")[0]}`
      : process.env.RAILWAY_PUBLIC_DOMAIN
        ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
        : process.env.PUBLIC_DOMAIN
          ? `https://${process.env.PUBLIC_DOMAIN}`
          : null;

    const fp = (s: string | null | undefined): string => {
      if (!s) return "<none>";
      if (s.length < 12) return `${s.slice(0, 3)}…(${s.length})`;
      return `${s.slice(0, 8)}…${s.slice(-4)}(${s.length})`;
    };

    if (webhookBaseUrl) {
      const webhookUrl = `${webhookBaseUrl}/api/stripe/webhook`;
      logger.info({ webhookUrl }, "Setting up managed Stripe webhook...");
      try {
        const wh = await stripeSync.findOrCreateManagedWebhook(webhookUrl);
        let dbSecretFp = "<unknown>";
        try {
          const accountId = await stripeSync.getAccountId();
          const { db: pgDb } = await import("@workspace/db");
          const { sql: pgSql } = await import("drizzle-orm");
          const result = await pgDb.execute(
            pgSql`SELECT secret FROM stripe._managed_webhooks WHERE account_id = ${accountId} LIMIT 1`,
          );
          const rows = (result as unknown as { rows: Record<string, unknown>[] }).rows;
          dbSecretFp = fp((rows?.[0]?.secret as string) ?? null);
        } catch (fpErr) {
          logger.warn({ err: fpErr }, "Could not read managed webhook secret fingerprint for diagnostics");
        }
        logger.info(
          {
            webhookId: wh.id,
            webhookUrl: wh.url,
            status: wh.status,
            dbSecretFp,
            envSecretFp: fp(process.env.STRIPE_WEBHOOK_SECRET),
          },
          "Stripe webhook configured (DB-managed secret is the source of truth; env STRIPE_WEBHOOK_SECRET is only a fallback)",
        );
        if (process.env.STRIPE_WEBHOOK_SECRET) {
          logger.warn(
            "STRIPE_WEBHOOK_SECRET is set in env — if it differs from the managed webhook's secret in stripe._managed_webhooks, signature verification will fall back to env. Prefer unsetting it and relying on the managed webhook.",
          );
        }
      } catch (whErr) {
        logger.error({ err: whErr, webhookUrl }, "Failed to configure managed Stripe webhook");
      }
    } else {
      const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
      if (!webhookSecret) {
        logger.warn(
          "No public domain configured and STRIPE_WEBHOOK_SECRET not set — webhooks will be rejected. " +
          "Set RAILWAY_PUBLIC_DOMAIN or PUBLIC_DOMAIN for automatic webhook setup, or add STRIPE_WEBHOOK_SECRET to your environment."
        );
      } else {
        logger.info({ envSecretFp: fp(webhookSecret) }, "Stripe webhook secret configured (manual mode)");
      }
    }

    stripeSync.syncBackfill()
      .then(() => logger.info("Stripe data backfill complete"))
      .catch((err) => logger.warn({ err }, "Stripe backfill error (non-fatal)"));
  } catch (err) {
    logger.warn({ err }, "Stripe initialization failed (non-fatal) — check Stripe credentials are configured");
  }
}

async function ensurePlayerModeTables() {
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_careers" (
        "id" serial PRIMARY KEY NOT NULL,
        "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "player_name" text NOT NULL,
        "position" text NOT NULL DEFAULT '',
        "nationality" text NOT NULL DEFAULT '',
        "birth_year" integer,
        "created_at" bigint NOT NULL
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_club_history" (
        "id" serial PRIMARY KEY NOT NULL,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "club_name" text NOT NULL,
        "club_logo" text NOT NULL DEFAULT '',
        "league_name" text NOT NULL DEFAULT '',
        "start_season" text NOT NULL DEFAULT '',
        "end_season" text NOT NULL DEFAULT '',
        "appearances" integer NOT NULL DEFAULT 0,
        "goals" integer NOT NULL DEFAULT 0,
        "assists" integer NOT NULL DEFAULT 0,
        "avg_rating" text NOT NULL DEFAULT '0',
        "transfer_fee" text NOT NULL DEFAULT '',
        "transfer_type" text NOT NULL DEFAULT '',
        "squad_preset" text NOT NULL DEFAULT 'empty'
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_matches" (
        "id" serial PRIMARY KEY NOT NULL,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "date" text NOT NULL,
        "club_name" text NOT NULL DEFAULT '',
        "opponent_name" text NOT NULL DEFAULT '',
        "competition" text NOT NULL DEFAULT '',
        "result" text NOT NULL DEFAULT '',
        "my_goals" integer NOT NULL DEFAULT 0,
        "opponent_goals" integer NOT NULL DEFAULT 0,
        "minutes_played" integer NOT NULL DEFAULT 0,
        "rating" text NOT NULL DEFAULT '0',
        "goals" integer NOT NULL DEFAULT 0,
        "assists" integer NOT NULL DEFAULT 0,
        "yellow_cards" integer NOT NULL DEFAULT 0,
        "red_cards" integer NOT NULL DEFAULT 0,
        "season_year" text NOT NULL DEFAULT '',
        "notes" text NOT NULL DEFAULT '',
        "shots" integer NOT NULL DEFAULT 0,
        "shots_on_target" integer NOT NULL DEFAULT 0,
        "key_passes" integer NOT NULL DEFAULT 0,
        "dribbles_attempted" integer NOT NULL DEFAULT 0,
        "dribbles_completed" integer NOT NULL DEFAULT 0,
        "passes_accuracy" integer NOT NULL DEFAULT 0,
        "tackles" integer NOT NULL DEFAULT 0,
        "interceptions" integer NOT NULL DEFAULT 0,
        "duels_won" integer NOT NULL DEFAULT 0,
        "duels_total" integer NOT NULL DEFAULT 0,
        "fouls_committed" integer NOT NULL DEFAULT 0,
        "fouls_suffered" integer NOT NULL DEFAULT 0
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_attributes" (
        "id" serial PRIMARY KEY NOT NULL,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "date" text NOT NULL,
        "season_year" text NOT NULL DEFAULT '',
        "pace" integer NOT NULL DEFAULT 0,
        "shooting" integer NOT NULL DEFAULT 0,
        "passing" integer NOT NULL DEFAULT 0,
        "dribbling" integer NOT NULL DEFAULT 0,
        "defending" integer NOT NULL DEFAULT 0,
        "physical" integer NOT NULL DEFAULT 0,
        "overall" integer NOT NULL DEFAULT 0
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_awards" (
        "id" serial PRIMARY KEY NOT NULL,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "award_name" text NOT NULL,
        "award_type" text NOT NULL DEFAULT '',
        "season" text NOT NULL DEFAULT '',
        "competition" text NOT NULL DEFAULT '',
        "details" text NOT NULL DEFAULT ''
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_agent_objectives" (
        "id" serial PRIMARY KEY NOT NULL,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "title" text NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "deadline" text NOT NULL DEFAULT '',
        "target_club" text NOT NULL DEFAULT '',
        "target_league" text NOT NULL DEFAULT '',
        "status" text NOT NULL DEFAULT 'pending',
        "created_at" bigint NOT NULL
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_transfer_interests" (
        "id" serial PRIMARY KEY NOT NULL,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "club_name" text NOT NULL,
        "club_logo" text NOT NULL DEFAULT '',
        "league_name" text NOT NULL DEFAULT '',
        "offer_amount" text NOT NULL DEFAULT '',
        "contract_years" integer NOT NULL DEFAULT 0,
        "wage_per_week" text NOT NULL DEFAULT '',
        "status" text NOT NULL DEFAULT 'pending',
        "date" text NOT NULL DEFAULT '',
        "notes" text NOT NULL DEFAULT ''
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_news_feed" (
        "id" serial PRIMARY KEY NOT NULL,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "season_year" text NOT NULL DEFAULT '',
        "headline" text NOT NULL,
        "body" text NOT NULL,
        "category" text NOT NULL DEFAULT '',
        "lang" text NOT NULL DEFAULT 'pt',
        "created_at" bigint NOT NULL
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_tweets" (
        "id" serial PRIMARY KEY NOT NULL,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "date" text NOT NULL,
        "author_type" text NOT NULL DEFAULT '',
        "author_name" text NOT NULL DEFAULT '',
        "author_handle" text NOT NULL DEFAULT '',
        "content" text NOT NULL,
        "likes" integer NOT NULL DEFAULT 0,
        "retweets" integer NOT NULL DEFAULT 0,
        "related_match_id" integer,
        "user_content" text,
        "ai_responses" text
      )
    `);
    await db.execute(sql`ALTER TABLE "player_tweets" ADD COLUMN IF NOT EXISTS "is_user" boolean NOT NULL DEFAULT false`);
    await db.execute(sql`ALTER TABLE "player_tweets" ADD COLUMN IF NOT EXISTS "verified" boolean NOT NULL DEFAULT false`);
    await db.execute(sql`ALTER TABLE "player_tweets" ADD COLUMN IF NOT EXISTS "liked" boolean NOT NULL DEFAULT false`);
    await db.execute(sql`ALTER TABLE "player_tweets" ADD COLUMN IF NOT EXISTS "reposted" boolean NOT NULL DEFAULT false`);
    await db.execute(sql`ALTER TABLE "player_tweets" ADD COLUMN IF NOT EXISTS "replies" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_tweets" ADD COLUMN IF NOT EXISTS "replies_json" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_tweets" ADD COLUMN IF NOT EXISTS "season_year" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_tweets" ADD COLUMN IF NOT EXISTS "created_at" bigint NOT NULL DEFAULT 0`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_contract_info" (
        "id" serial PRIMARY KEY NOT NULL,
        "player_career_id" integer NOT NULL UNIQUE REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "current_club" text NOT NULL DEFAULT '',
        "market_value" text NOT NULL DEFAULT '',
        "weekly_wage" text NOT NULL DEFAULT '',
        "contract_until" text NOT NULL DEFAULT '',
        "updated_at" bigint NOT NULL
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "club_saves" (
        "id" serial PRIMARY KEY NOT NULL,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "club_name" text NOT NULL,
        "preset" text NOT NULL DEFAULT 'empty',
        "saved_at" bigint NOT NULL
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "squad_members" (
        "id" serial PRIMARY KEY NOT NULL,
        "club_save_id" integer NOT NULL REFERENCES "club_saves"("id") ON DELETE CASCADE,
        "player_name" text NOT NULL,
        "position" text NOT NULL DEFAULT '',
        "overall" integer NOT NULL DEFAULT 0,
        "nationality" text NOT NULL DEFAULT '',
        "age" integer NOT NULL DEFAULT 0,
        "photo" text NOT NULL DEFAULT '',
        "api_player_id" integer
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "squad_groups" (
        "id" serial PRIMARY KEY NOT NULL,
        "club_save_id" integer NOT NULL REFERENCES "club_saves"("id") ON DELETE CASCADE,
        "group_name" text NOT NULL,
        "group_type" text NOT NULL DEFAULT '',
        "color" text NOT NULL DEFAULT '#00e676'
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "squad_member_relations" (
        "id" serial PRIMARY KEY NOT NULL,
        "club_save_id" integer NOT NULL REFERENCES "club_saves"("id") ON DELETE CASCADE,
        "member_id" integer NOT NULL REFERENCES "squad_members"("id") ON DELETE CASCADE,
        "related_member_id" integer NOT NULL REFERENCES "squad_members"("id") ON DELETE CASCADE,
        "relation_type" text NOT NULL DEFAULT '',
        "strength" integer NOT NULL DEFAULT 3
      )
    `);
    // Profile fields added after the initial player_careers table shipped —
    // applied idempotently so existing databases gain the columns on boot.
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "photo" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "club_name" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "club_logo" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "club_league" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "club_id" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "personality" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "attributes_detail" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "current_season" text NOT NULL DEFAULT '2025/26'`);
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "national_team_name" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "national_team_logo" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "national_team_id" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_sponsorships" (
        "id" serial PRIMARY KEY NOT NULL,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "brand_key" text NOT NULL,
        "brand_name" text NOT NULL,
        "category" text NOT NULL DEFAULT '',
        "tier" integer NOT NULL DEFAULT 1,
        "status" text NOT NULL DEFAULT 'offer',
        "value_per_season" integer NOT NULL DEFAULT 0,
        "bonus_text" text NOT NULL DEFAULT '',
        "seasons" integer NOT NULL DEFAULT 1,
        "offer_season" text NOT NULL DEFAULT '',
        "start_season" text NOT NULL DEFAULT '',
        "end_season" text NOT NULL DEFAULT '',
        "trigger" text NOT NULL DEFAULT '',
        "marketability" integer NOT NULL DEFAULT 0,
        "created_at" bigint NOT NULL,
        "decided_at" bigint NOT NULL DEFAULT 0
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_player_sponsorships_career" ON "player_sponsorships" ("player_career_id")`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS "uq_player_sponsorships_brand" ON "player_sponsorships" ("player_career_id", "brand_key")`);
    await db.execute(sql`ALTER TABLE "player_sponsorships" ADD COLUMN IF NOT EXISTS "counter_state" text NOT NULL DEFAULT ''`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "national_team_resolutions" (
        "name_key" text PRIMARY KEY,
        "team_id" integer NOT NULL,
        "team_name" text NOT NULL DEFAULT '',
        "logo" text NOT NULL DEFAULT '',
        "cached_at" bigint NOT NULL
      )
    `);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "club_logo" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "opponent_logo" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "team_context" text NOT NULL DEFAULT 'club'`);
    await db.execute(sql`ALTER TABLE "player_tweets" ADD COLUMN IF NOT EXISTS "photo_url" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "national_lineup_json" text NOT NULL DEFAULT ''`);
    // Email verification is DISABLED: mark every account verified so nobody
    // stays locked behind a code screen (covers accounts created during the
    // brief window when the verification gate was on but never completed it).
    await db.execute(sql`UPDATE "users" SET "email_verified" = true WHERE "email_verified" = false`);
    await db.execute(sql`ALTER TABLE "careers" ADD COLUMN IF NOT EXISTS "national_team_name" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "careers" ADD COLUMN IF NOT EXISTS "national_team_logo" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "careers" ADD COLUMN IF NOT EXISTS "national_team_id" integer NOT NULL DEFAULT 0`);
    // Career game mode: every career created before the choice existed is EA FC.
    await db.execute(sql`ALTER TABLE "careers" ADD COLUMN IF NOT EXISTS "game" text NOT NULL DEFAULT 'eafc'`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "location" text NOT NULL DEFAULT 'casa'`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "stage" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "leg_type" text NOT NULL DEFAULT 'single'`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "tie_id" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "table_position" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "motm" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "shot_accuracy" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "passes" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "dribbles" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "dribble_success" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "recoveries" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "losses" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "tackle_success" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "saves" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "penalties_saved" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "events_json" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_matches" ADD COLUMN IF NOT EXISTS "favorited" boolean NOT NULL DEFAULT false`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_seasons" (
        "id" serial PRIMARY KEY NOT NULL,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "label" text NOT NULL,
        "is_active" boolean NOT NULL DEFAULT false,
        "finalized" boolean NOT NULL DEFAULT false,
        "summary_json" text NOT NULL DEFAULT '',
        "created_at" bigint NOT NULL
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_player_seasons_career" ON "player_seasons" ("player_career_id")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_injuries" (
        "id" serial PRIMARY KEY NOT NULL,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "match_id" integer NOT NULL DEFAULT 0,
        "season_year" text NOT NULL DEFAULT '',
        "date" text NOT NULL DEFAULT '',
        "opponent" text NOT NULL DEFAULT '',
        "minute" integer NOT NULL DEFAULT 0,
        "status" text NOT NULL DEFAULT 'active',
        "created_at" bigint NOT NULL,
        "recovered_at" bigint NOT NULL DEFAULT 0
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_player_injuries_career" ON "player_injuries" ("player_career_id")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_chat_mood" (
        "id" serial PRIMARY KEY NOT NULL,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "persona" text NOT NULL,
        "score" integer NOT NULL DEFAULT 50,
        "updated_at" bigint NOT NULL DEFAULT 0
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_player_chat_mood_career" ON "player_chat_mood" ("player_career_id")`);
    await db.execute(sql`ALTER TABLE "player_agent_objectives" ADD COLUMN IF NOT EXISTS "season_year" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_agent_objectives" ADD COLUMN IF NOT EXISTS "category" text NOT NULL DEFAULT ''`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_player_careers_user_id" ON "player_careers" ("user_id")`);
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "squad_avg_ovr" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "squad_max_ovr" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "squad_size" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_careers" ADD COLUMN IF NOT EXISTS "lineup_json" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_contract_info" ADD COLUMN IF NOT EXISTS "contract_start" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_contract_info" ADD COLUMN IF NOT EXISTS "contract_end" text NOT NULL DEFAULT ''`);
    // Backfill: matches saved before season stamping (season_year = '') belong
    // to the career's current season. Views filter by exact label, so empty
    // rows were counted by some screens and ignored by others.
    await db.execute(sql`
      UPDATE "player_matches" pm SET "season_year" = pc."current_season"
      FROM "player_careers" pc
      WHERE pm."player_career_id" = pc."id" AND pm."season_year" = '' AND pc."current_season" <> ''
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_player_matches_career" ON "player_matches" ("player_career_id")`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_player_attributes_career" ON "player_attributes" ("player_career_id")`);
    await db.execute(sql`ALTER TABLE "player_news_feed" ADD COLUMN IF NOT EXISTS "source" text NOT NULL DEFAULT 'fanpage'`);
    await db.execute(sql`ALTER TABLE "player_news_feed" ADD COLUMN IF NOT EXISTS "source_handle" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_news_feed" ADD COLUMN IF NOT EXISTS "source_name" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_news_feed" ADD COLUMN IF NOT EXISTS "likes" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_news_feed" ADD COLUMN IF NOT EXISTS "comments_count" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_news_feed" ADD COLUMN IF NOT EXISTS "shares_count" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_news_feed" ADD COLUMN IF NOT EXISTS "comments_json" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_news_feed" ADD COLUMN IF NOT EXISTS "image_url" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_news_feed" ADD COLUMN IF NOT EXISTS "video_url" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_news_feed" ADD COLUMN IF NOT EXISTS "post_tag" text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE "player_news_feed" ADD COLUMN IF NOT EXISTS "match_id" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "player_news_feed" ADD COLUMN IF NOT EXISTS "favorited" boolean NOT NULL DEFAULT false`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_player_news_career" ON "player_news_feed" ("player_career_id")`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_club_saves_career" ON "club_saves" ("player_career_id")`);
    // Shared club records cache (per club + position group), reused across users.
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_club_records" (
        "id" serial PRIMARY KEY NOT NULL,
        "club_key" text NOT NULL,
        "club_name" text NOT NULL DEFAULT '',
        "position_group" text NOT NULL,
        "records_json" text NOT NULL DEFAULT '[]',
        "created_at" bigint NOT NULL DEFAULT 0
      )
    `);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS "idx_player_club_records_key" ON "player_club_records" ("club_key", "position_group")`);
    // User-controlled squad deltas (signed teammates / removed base players),
    // scoped per career + club. Effective squad = base − removed + added.
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_squad_members" (
        "id" serial PRIMARY KEY NOT NULL,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "club_id" integer NOT NULL DEFAULT 0,
        "club_name" text NOT NULL DEFAULT '',
        "kind" text NOT NULL DEFAULT 'added',
        "external_id" integer NOT NULL,
        "name" text NOT NULL DEFAULT '',
        "age" integer NOT NULL DEFAULT 0,
        "position_pt_br" text NOT NULL DEFAULT 'MID',
        "photo" text NOT NULL DEFAULT '',
        "shirt_number" integer NOT NULL DEFAULT 0,
        "origin" text NOT NULL DEFAULT '',
        "destination" text NOT NULL DEFAULT '',
        "transfer_type" text NOT NULL DEFAULT '',
        "transfer_fee" text NOT NULL DEFAULT '',
        "season" text NOT NULL DEFAULT '',
        "created_at" bigint NOT NULL DEFAULT 0
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_player_squad_members_career_club" ON "player_squad_members" ("player_career_id", "club_id")`);
    // Canonical club identity (id:{clubId} or name:{normalized}) so custom
    // clubs (clubId=0) don't collide with each other.
    await db.execute(sql`ALTER TABLE "player_squad_members" ADD COLUMN IF NOT EXISTS "club_key" text NOT NULL DEFAULT ''`);
    await db.execute(sql`
      UPDATE "player_squad_members"
      SET "club_key" = CASE WHEN "club_id" > 0 THEN 'id:' || "club_id"
                            ELSE 'name:' || lower(regexp_replace(trim("club_name"), '\s+', '_', 'g')) END
      WHERE "club_key" = ''
    `);
    await db.execute(sql`DROP INDEX IF EXISTS "idx_player_squad_members_unique"`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_player_squad_members_career_key" ON "player_squad_members" ("player_career_id", "club_key")`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS "idx_player_squad_members_unique_key" ON "player_squad_members" ("player_career_id", "club_key", "external_id")`);
    // Backfill: open club spells created without a start season show as a
    // dangling "— 2025/26" in the timeline; stamp them with the current season.
    await db.execute(sql`
      UPDATE "player_club_history" h SET "start_season" = pc."current_season"
      FROM "player_careers" pc
      WHERE h."player_career_id" = pc."id" AND h."start_season" = '' AND h."end_season" = '' AND pc."current_season" <> ''
    `);
    // Player Mode billing: separate plan + AI-usage counters from the manager's
    // (`plan`/`ai_usage_count`). A "total" subscription sets both plans.
    await db.execute(sql`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "player_plan" text NOT NULL DEFAULT 'free'`);
    await db.execute(sql`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "player_ai_usage_count" integer NOT NULL DEFAULT 0`);
    await db.execute(sql`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "player_ai_usage_reset_date" text NOT NULL DEFAULT ''`);
    // Career timeline (Phase 2): unified event log feeding every future system.
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_career_events" (
        "id" serial PRIMARY KEY,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "season_year" text NOT NULL DEFAULT '',
        "date" text NOT NULL DEFAULT '',
        "event_type" text NOT NULL,
        "title" text NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "icon" text NOT NULL DEFAULT '',
        "category" text NOT NULL DEFAULT '',
        "match_id" integer NOT NULL DEFAULT 0,
        "meta_json" text NOT NULL DEFAULT '',
        "created_at" bigint NOT NULL
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_player_events_career" ON "player_career_events" ("player_career_id")`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_player_events_career_season" ON "player_career_events" ("player_career_id", "season_year")`);

    // Player TEAM performance per competition per season (manager-mode parity).
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "player_season_competitions" (
        "id" serial PRIMARY KEY,
        "player_career_id" integer NOT NULL REFERENCES "player_careers"("id") ON DELETE CASCADE,
        "season_year" text NOT NULL DEFAULT '',
        "name" text NOT NULL,
        "type" text NOT NULL DEFAULT 'domestic_cup',
        "position" integer,
        "total_teams" integer,
        "wins" integer,
        "draws" integer,
        "losses" integer,
        "points" integer,
        "phase" text NOT NULL DEFAULT '',
        "eliminated" boolean NOT NULL DEFAULT false,
        "group_wins" integer,
        "group_draws" integer,
        "group_losses" integer,
        "group_points" integer,
        "bracket_json" text NOT NULL DEFAULT '',
        "created_at" bigint NOT NULL
      )
    `);
    await db.execute(sql`ALTER TABLE "player_season_competitions" ADD COLUMN IF NOT EXISTS "bracket_json" text NOT NULL DEFAULT ''`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_player_comps_career" ON "player_season_competitions" ("player_career_id")`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_player_comps_career_season" ON "player_season_competitions" ("player_career_id", "season_year")`);
    // News moved out of the season_data JSON blob: one row per post, so a
    // save can no longer replace (and lose) the whole feed.
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "news_posts" (
        "season_id" text NOT NULL,
        "id" text NOT NULL,
        "career_id" text NOT NULL DEFAULT '',
        "post_json" text NOT NULL,
        "created_at" bigint NOT NULL,
        "updated_at" bigint NOT NULL,
        "deleted_at" bigint,
        PRIMARY KEY ("season_id", "id")
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_news_posts_season" ON "news_posts" ("season_id")`);

    // Matches moved out of the season_data JSON blob for the same reason as the
    // news did: every save rewrote the whole season's list, so any client
    // holding a stale copy could drop matches it had never seen. One row per
    // match makes that impossible, and lets a second writer — the desktop
    // capture client — add a match without the web app overwriting it.
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "season_matches" (
        "season_id" text NOT NULL,
        "id" text NOT NULL,
        "career_id" text NOT NULL DEFAULT '',
        "match_json" text NOT NULL,
        "played_at" text NOT NULL DEFAULT '',
        "created_at" bigint NOT NULL,
        "updated_at" bigint NOT NULL,
        "deleted_at" bigint,
        PRIMARY KEY ("season_id", "id")
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_season_matches_season" ON "season_matches" ("season_id")`);

    // Screenshots a player kept during a match. Separate from the match row on
    // purpose: a match's JSON is rewritten whenever anything about it changes,
    // and two writers over one blob is the shape that has already cost this
    // project data once.
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "match_media" (
        "season_id" text NOT NULL,
        "match_id" text NOT NULL,
        "id" text NOT NULL,
        "url" text NOT NULL,
        "storage_key" text,
        "caption" text,
        "taken_at" bigint,
        "created_at" bigint NOT NULL,
        PRIMARY KEY ("season_id", "id")
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_match_media_match" ON "match_media" ("season_id", "match_id")`);

    // Credentials for the desktop capture client. Only the SHA-256 of each
    // token is kept: the plaintext is shown to the user once, at creation, and
    // a dump of this table hands out nothing.
    //
    // Revoked rows are kept rather than deleted, so a token that leaked can
    // never be re-issued by a later insert and the user can still see that the
    // device existed.
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "device_tokens" (
        "id" text PRIMARY KEY,
        "user_id" integer NOT NULL,
        "token_hash" text NOT NULL,
        "label" text NOT NULL DEFAULT '',
        "hint" text NOT NULL DEFAULT '',
        "created_at" bigint NOT NULL,
        "last_used_at" bigint,
        "revoked_at" bigint
      )
    `);
    // Unique on the hash: the lookup per request is a single indexed read, and
    // two rows could never share a hash anyway without a collision.
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS "idx_device_tokens_hash" ON "device_tokens" ("token_hash")`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_device_tokens_user" ON "device_tokens" ("user_id")`);

    // Read-only career sharing: an unguessable token per career. Revoked rows
    // are kept so a leaked link can never be recycled by a later share.
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "career_shares" (
        "token" text PRIMARY KEY NOT NULL,
        "career_id" text NOT NULL,
        "user_id" integer NOT NULL,
        "created_at" bigint NOT NULL,
        "revoked_at" bigint
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "idx_career_shares_career" ON "career_shares" ("career_id")`);

    logger.info("Player mode tables verified/created");
  } catch (err) {
    logger.warn({ err }, "ensurePlayerModeTables failed (non-fatal)");
  }
}

async function migratePositionGroups() {
  try {
    const OLD_DEFENDER = ["CentreBack", "FullBack"];
    const OLD_MIDFIELDER = ["DefensiveMid", "CentralMid", "AttackingMid", "LeftWing", "RightWing", "SecondStriker"];
    const OLD_ATTACKER = ["Striker", "BroadForward"];

    let updated = 0;

    const defRes = await db
      .update(squadPlayersTable)
      .set({ position: "Defender", positionPtBr: "DEF" })
      .where(inArray(squadPlayersTable.position, OLD_DEFENDER))
      .returning({ id: sql<number>`1` });
    updated += defRes.length;

    const midRes = await db
      .update(squadPlayersTable)
      .set({ position: "Midfielder", positionPtBr: "MID" })
      .where(inArray(squadPlayersTable.position, OLD_MIDFIELDER))
      .returning({ id: sql<number>`1` });
    updated += midRes.length;

    const atkRes = await db
      .update(squadPlayersTable)
      .set({ position: "Attacker", positionPtBr: "ATA" })
      .where(inArray(squadPlayersTable.position, OLD_ATTACKER))
      .returning({ id: sql<number>`1` });
    updated += atkRes.length;

    if (updated > 0) {
      logger.info({ rows: updated }, "Migrated squad positions to 4-category system");
    }
  } catch (err) {
    logger.warn({ err }, "Failed to migrate position groups (non-fatal)");
  }
}

async function clearCardPhotos() {
  try {
    const result = await db
      .update(squadPlayersTable)
      .set({ photo: "" })
      .where(like(squadPlayersTable.photo, "%ratings-images-prod.pulse.ea.com%"))
      .returning({ playerId: squadPlayersTable.playerId });
    if (result.length > 0) {
      logger.info({ rows: result.length }, "Cleared UT card photos from squad players");
    }
  } catch (err) {
    logger.warn({ err }, "Failed to clear card photos (non-fatal)");
  }
}

process.on("SIGTERM", () => {
  logger.info("Received SIGTERM — shutting down gracefully");
  process.exit(0);
});

process.on("SIGINT", () => {
  logger.info("Received SIGINT — shutting down gracefully");
  process.exit(0);
});

app.listen(port, "0.0.0.0", (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");

  applyMigrations()
    .then(ensurePlayerModeTables)
    .then(migratePositionGroups)
    .then(clearCardPhotos)
    .then(initStripe)
    .catch((err) => logger.error({ err }, "Background startup tasks failed"));

  startEmailCron();
});
