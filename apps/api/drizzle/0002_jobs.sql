CREATE TYPE "public"."job_state" AS ENUM('waiting', 'running', 'done', 'stopped', 'failed');--> statement-breakpoint
CREATE TYPE "public"."limit" AS ENUM('turns', 'cost', 'job-cost');--> statement-breakpoint
CREATE TABLE "job_steps" (
	"job_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"company" text NOT NULL,
	"state" "job_state" DEFAULT 'waiting' NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"turns" integer,
	"cost_usd" double precision,
	"in_scope" integer,
	"added" integer,
	"closed" integer,
	"limit" "limit",
	"error" text,
	CONSTRAINT "job_steps_job_id_position_pk" PRIMARY KEY("job_id","position")
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"state" "job_state" DEFAULT 'waiting' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"lease_until" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "job_steps" ADD CONSTRAINT "job_steps_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "job_steps_company" ON "job_steps" USING btree ("company");--> statement-breakpoint
CREATE INDEX "jobs_state" ON "jobs" USING btree ("state","created_at");