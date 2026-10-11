ALTER TABLE "challenges" ADD COLUMN "accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "time_zone" text DEFAULT 'UTC' NOT NULL;--> statement-breakpoint
-- Existing challenges that were already accepted: best known acceptance time is when they were sent.
UPDATE "challenges" SET "accepted_at" = "created_at" WHERE "status" IN ('accepted', 'completed') AND "accepted_at" IS NULL;--> statement-breakpoint
-- Remove duplicate once-only events (keep the earliest) so the unique indexes below can be built.
DELETE FROM "activity_events" a USING "activity_events" b
  WHERE a."type" = b."type" AND a."user_id" = b."user_id"
  AND (a."created_at", a."id") > (b."created_at", b."id")
  AND (
    (a."type" = 'streak_milestone' AND a."payload"->>'days' = b."payload"->>'days')
    OR (a."type" = 'template_mastered' AND a."payload"->>'patternId' = b."payload"->>'patternId' AND a."payload"->>'language' = b."payload"->>'language')
    OR (a."type" = 'pattern_mastered' AND a."payload"->>'patternId' = b."payload"->>'patternId')
  );--> statement-breakpoint
CREATE UNIQUE INDEX "activity_events_streak_once_idx" ON "activity_events" USING btree ("user_id",("payload"->>'days')) WHERE "activity_events"."type" = 'streak_milestone';--> statement-breakpoint
CREATE UNIQUE INDEX "activity_events_template_mastered_once_idx" ON "activity_events" USING btree ("user_id",("payload"->>'patternId'),("payload"->>'language')) WHERE "activity_events"."type" = 'template_mastered';--> statement-breakpoint
CREATE UNIQUE INDEX "activity_events_pattern_mastered_once_idx" ON "activity_events" USING btree ("user_id",("payload"->>'patternId')) WHERE "activity_events"."type" = 'pattern_mastered';