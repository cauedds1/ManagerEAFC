CREATE TABLE "player_careers" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"player_name" text NOT NULL,
	"position" text DEFAULT '' NOT NULL,
	"nationality" text DEFAULT '' NOT NULL,
	"birth_year" integer,
	"created_at" bigint NOT NULL
);

CREATE TABLE "player_club_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"player_career_id" integer NOT NULL,
	"club_name" text NOT NULL,
	"club_logo" text DEFAULT '' NOT NULL,
	"league_name" text DEFAULT '' NOT NULL,
	"start_season" text DEFAULT '' NOT NULL,
	"end_season" text DEFAULT '' NOT NULL,
	"appearances" integer DEFAULT 0 NOT NULL,
	"goals" integer DEFAULT 0 NOT NULL,
	"assists" integer DEFAULT 0 NOT NULL,
	"avg_rating" text DEFAULT '0' NOT NULL,
	"transfer_fee" text DEFAULT '' NOT NULL,
	"transfer_type" text DEFAULT '' NOT NULL,
	"squad_preset" text DEFAULT 'empty' NOT NULL
);

CREATE TABLE "player_matches" (
	"id" serial PRIMARY KEY NOT NULL,
	"player_career_id" integer NOT NULL,
	"date" text NOT NULL,
	"club_name" text DEFAULT '' NOT NULL,
	"opponent_name" text DEFAULT '' NOT NULL,
	"competition" text DEFAULT '' NOT NULL,
	"result" text DEFAULT '' NOT NULL,
	"my_goals" integer DEFAULT 0 NOT NULL,
	"opponent_goals" integer DEFAULT 0 NOT NULL,
	"minutes_played" integer DEFAULT 0 NOT NULL,
	"rating" text DEFAULT '0' NOT NULL,
	"goals" integer DEFAULT 0 NOT NULL,
	"assists" integer DEFAULT 0 NOT NULL,
	"yellow_cards" integer DEFAULT 0 NOT NULL,
	"red_cards" integer DEFAULT 0 NOT NULL,
	"season_year" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"shots" integer DEFAULT 0 NOT NULL,
	"shots_on_target" integer DEFAULT 0 NOT NULL,
	"key_passes" integer DEFAULT 0 NOT NULL,
	"dribbles_attempted" integer DEFAULT 0 NOT NULL,
	"dribbles_completed" integer DEFAULT 0 NOT NULL,
	"passes_accuracy" integer DEFAULT 0 NOT NULL,
	"tackles" integer DEFAULT 0 NOT NULL,
	"interceptions" integer DEFAULT 0 NOT NULL,
	"duels_won" integer DEFAULT 0 NOT NULL,
	"duels_total" integer DEFAULT 0 NOT NULL,
	"fouls_committed" integer DEFAULT 0 NOT NULL,
	"fouls_suffered" integer DEFAULT 0 NOT NULL
);

CREATE TABLE "player_attributes" (
	"id" serial PRIMARY KEY NOT NULL,
	"player_career_id" integer NOT NULL,
	"date" text NOT NULL,
	"season_year" text DEFAULT '' NOT NULL,
	"pace" integer DEFAULT 0 NOT NULL,
	"shooting" integer DEFAULT 0 NOT NULL,
	"passing" integer DEFAULT 0 NOT NULL,
	"dribbling" integer DEFAULT 0 NOT NULL,
	"defending" integer DEFAULT 0 NOT NULL,
	"physical" integer DEFAULT 0 NOT NULL,
	"overall" integer DEFAULT 0 NOT NULL
);

CREATE TABLE "player_awards" (
	"id" serial PRIMARY KEY NOT NULL,
	"player_career_id" integer NOT NULL,
	"award_name" text NOT NULL,
	"award_type" text DEFAULT '' NOT NULL,
	"season" text DEFAULT '' NOT NULL,
	"competition" text DEFAULT '' NOT NULL,
	"details" text DEFAULT '' NOT NULL
);

CREATE TABLE "player_agent_objectives" (
	"id" serial PRIMARY KEY NOT NULL,
	"player_career_id" integer NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"deadline" text DEFAULT '' NOT NULL,
	"target_club" text DEFAULT '' NOT NULL,
	"target_league" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" bigint NOT NULL
);

CREATE TABLE "player_transfer_interests" (
	"id" serial PRIMARY KEY NOT NULL,
	"player_career_id" integer NOT NULL,
	"club_name" text NOT NULL,
	"club_logo" text DEFAULT '' NOT NULL,
	"league_name" text DEFAULT '' NOT NULL,
	"offer_amount" text DEFAULT '' NOT NULL,
	"contract_years" integer DEFAULT 0 NOT NULL,
	"wage_per_week" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"date" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL
);

CREATE TABLE "player_news_feed" (
	"id" serial PRIMARY KEY NOT NULL,
	"player_career_id" integer NOT NULL,
	"season_year" text DEFAULT '' NOT NULL,
	"headline" text NOT NULL,
	"body" text NOT NULL,
	"category" text DEFAULT '' NOT NULL,
	"lang" text DEFAULT 'pt' NOT NULL,
	"created_at" bigint NOT NULL
);

CREATE TABLE "player_tweets" (
	"id" serial PRIMARY KEY NOT NULL,
	"player_career_id" integer NOT NULL,
	"date" text NOT NULL,
	"author_type" text DEFAULT '' NOT NULL,
	"author_name" text DEFAULT '' NOT NULL,
	"author_handle" text DEFAULT '' NOT NULL,
	"content" text NOT NULL,
	"likes" integer DEFAULT 0 NOT NULL,
	"retweets" integer DEFAULT 0 NOT NULL,
	"related_match_id" integer,
	"user_content" text,
	"ai_responses" text
);

CREATE TABLE "player_contract_info" (
	"id" serial PRIMARY KEY NOT NULL,
	"player_career_id" integer NOT NULL,
	"current_club" text DEFAULT '' NOT NULL,
	"market_value" text DEFAULT '' NOT NULL,
	"weekly_wage" text DEFAULT '' NOT NULL,
	"contract_until" text DEFAULT '' NOT NULL,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "player_contract_info_player_career_id_unique" UNIQUE("player_career_id")
);

CREATE TABLE "club_saves" (
	"id" serial PRIMARY KEY NOT NULL,
	"player_career_id" integer NOT NULL,
	"club_name" text NOT NULL,
	"preset" text DEFAULT 'empty' NOT NULL,
	"saved_at" bigint NOT NULL
);

CREATE TABLE "squad_members" (
	"id" serial PRIMARY KEY NOT NULL,
	"club_save_id" integer NOT NULL,
	"player_name" text NOT NULL,
	"position" text DEFAULT '' NOT NULL,
	"overall" integer DEFAULT 0 NOT NULL,
	"nationality" text DEFAULT '' NOT NULL,
	"age" integer DEFAULT 0 NOT NULL,
	"photo" text DEFAULT '' NOT NULL,
	"api_player_id" integer
);

CREATE TABLE "squad_groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"club_save_id" integer NOT NULL,
	"group_name" text NOT NULL,
	"group_type" text DEFAULT '' NOT NULL,
	"color" text DEFAULT '#00e676' NOT NULL
);

CREATE TABLE "squad_member_relations" (
	"id" serial PRIMARY KEY NOT NULL,
	"club_save_id" integer NOT NULL,
	"member_id" integer NOT NULL,
	"related_member_id" integer NOT NULL,
	"relation_type" text DEFAULT '' NOT NULL,
	"strength" integer DEFAULT 3 NOT NULL
);

ALTER TABLE "player_careers" ADD CONSTRAINT "player_careers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "player_club_history" ADD CONSTRAINT "player_club_history_player_career_id_fk" FOREIGN KEY ("player_career_id") REFERENCES "public"."player_careers"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "player_matches" ADD CONSTRAINT "player_matches_player_career_id_fk" FOREIGN KEY ("player_career_id") REFERENCES "public"."player_careers"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "player_attributes" ADD CONSTRAINT "player_attributes_player_career_id_fk" FOREIGN KEY ("player_career_id") REFERENCES "public"."player_careers"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "player_awards" ADD CONSTRAINT "player_awards_player_career_id_fk" FOREIGN KEY ("player_career_id") REFERENCES "public"."player_careers"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "player_agent_objectives" ADD CONSTRAINT "player_agent_objectives_player_career_id_fk" FOREIGN KEY ("player_career_id") REFERENCES "public"."player_careers"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "player_transfer_interests" ADD CONSTRAINT "player_transfer_interests_player_career_id_fk" FOREIGN KEY ("player_career_id") REFERENCES "public"."player_careers"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "player_news_feed" ADD CONSTRAINT "player_news_feed_player_career_id_fk" FOREIGN KEY ("player_career_id") REFERENCES "public"."player_careers"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "player_tweets" ADD CONSTRAINT "player_tweets_player_career_id_fk" FOREIGN KEY ("player_career_id") REFERENCES "public"."player_careers"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "player_contract_info" ADD CONSTRAINT "player_contract_info_player_career_id_fk" FOREIGN KEY ("player_career_id") REFERENCES "public"."player_careers"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "club_saves" ADD CONSTRAINT "club_saves_player_career_id_fk" FOREIGN KEY ("player_career_id") REFERENCES "public"."player_careers"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "squad_members" ADD CONSTRAINT "squad_members_club_save_id_fk" FOREIGN KEY ("club_save_id") REFERENCES "public"."club_saves"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "squad_groups" ADD CONSTRAINT "squad_groups_club_save_id_fk" FOREIGN KEY ("club_save_id") REFERENCES "public"."club_saves"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "squad_member_relations" ADD CONSTRAINT "squad_member_relations_club_save_id_fk" FOREIGN KEY ("club_save_id") REFERENCES "public"."club_saves"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "squad_member_relations" ADD CONSTRAINT "squad_member_relations_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."squad_members"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "squad_member_relations" ADD CONSTRAINT "squad_member_relations_related_member_id_fk" FOREIGN KEY ("related_member_id") REFERENCES "public"."squad_members"("id") ON DELETE cascade ON UPDATE no action;

CREATE INDEX "idx_player_careers_user_id" ON "player_careers" USING btree ("user_id");
CREATE INDEX "idx_player_club_history_career" ON "player_club_history" USING btree ("player_career_id");
CREATE INDEX "idx_player_matches_career" ON "player_matches" USING btree ("player_career_id");
CREATE INDEX "idx_player_matches_season" ON "player_matches" USING btree ("player_career_id","season_year");
CREATE INDEX "idx_player_attributes_career" ON "player_attributes" USING btree ("player_career_id");
CREATE INDEX "idx_player_awards_career" ON "player_awards" USING btree ("player_career_id");
CREATE INDEX "idx_player_objectives_career" ON "player_agent_objectives" USING btree ("player_career_id");
CREATE INDEX "idx_player_transfers_career" ON "player_transfer_interests" USING btree ("player_career_id");
CREATE INDEX "idx_player_news_career" ON "player_news_feed" USING btree ("player_career_id");
CREATE INDEX "idx_player_tweets_career" ON "player_tweets" USING btree ("player_career_id");
CREATE INDEX "idx_club_saves_career" ON "club_saves" USING btree ("player_career_id");
CREATE INDEX "idx_squad_members_save" ON "squad_members" USING btree ("club_save_id");
CREATE INDEX "idx_squad_groups_save" ON "squad_groups" USING btree ("club_save_id");
CREATE INDEX "idx_squad_relations_save" ON "squad_member_relations" USING btree ("club_save_id");
