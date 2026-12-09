ALTER TABLE "applications" ADD COLUMN "body" text;--> statement-breakpoint
ALTER TABLE "job_steps" ADD COLUMN "listing" text;--> statement-breakpoint
ALTER TABLE "job_steps" ADD COLUMN "application" text;