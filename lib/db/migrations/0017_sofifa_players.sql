CREATE TABLE IF NOT EXISTS "sofifa_players" (
  "sofifa_id" integer PRIMARY KEY,
  "short_name" text NOT NULL,
  "long_name" text NOT NULL,
  "club_name" text NOT NULL DEFAULT '',
  "league_name" text NOT NULL DEFAULT '',
  "overall" integer NOT NULL,
  "potential" integer NOT NULL,
  "preferred_foot" text NOT NULL DEFAULT '',
  "nationality" text NOT NULL DEFAULT '',
  "height_cm" integer,
  "weight_kg" integer,
  "positions" text NOT NULL DEFAULT '',
  "norm_name" text NOT NULL DEFAULT '',
  "norm_club" text NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_sofifa_norm_name" ON "sofifa_players" ("norm_name");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sofifa_player_map" (
  "api_football_player_id" integer PRIMARY KEY,
  "sofifa_id" integer NOT NULL,
  "matched_at" bigint NOT NULL
);
