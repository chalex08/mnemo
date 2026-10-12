ALTER TYPE "public"."language" ADD VALUE 'python2';--> statement-breakpoint
ALTER TABLE "patterns" ADD COLUMN "template_python2" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "patterns" ADD COLUMN "pitfalls_python2" jsonb DEFAULT '[]'::jsonb NOT NULL;