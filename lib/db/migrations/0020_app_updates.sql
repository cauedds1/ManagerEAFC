CREATE TABLE "app_updates" (
	"id" serial PRIMARY KEY NOT NULL,
	"version" text NOT NULL,
	"raw_notes" text NOT NULL,
	"content" text NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "app_updates_version_unique" UNIQUE("version")
);
