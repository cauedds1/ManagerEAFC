ALTER TABLE "users" ADD COLUMN "email_verified" boolean NOT NULL DEFAULT false;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "email_notification_sent_at" bigint;
