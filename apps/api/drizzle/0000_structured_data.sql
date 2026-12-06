CREATE TYPE "public"."bridging_action" AS ENUM('positioning', 'learning');--> statement-breakpoint
CREATE TYPE "public"."direction" AS ENUM('aligned', 'caution', 'conflict');--> statement-breakpoint
CREATE TYPE "public"."grade" AS ENUM('met', 'partial', 'gap');--> statement-breakpoint
CREATE TYPE "public"."listing_state" AS ENUM('open', 'closed', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."region" AS ENUM('sg', 'remote');--> statement-breakpoint
CREATE TYPE "public"."requirement_kind" AS ENUM('must-have', 'nice-to-have');--> statement-breakpoint
CREATE TYPE "public"."status" AS ENUM('analyzed', 'applied', 'interviewing', 'offer', 'accepted', 'rejected', 'dropped');--> statement-breakpoint
CREATE TYPE "public"."triage" AS ENUM('shortlist', 'maybe', 'reject');--> statement-breakpoint
CREATE TYPE "public"."verdict" AS ENUM('strong-fit', 'good-fit', 'stretch', 'skip');--> statement-breakpoint
CREATE TABLE "applications" (
	"slug" text PRIMARY KEY NOT NULL,
	"company" text,
	"title" text,
	"region" "region",
	"status" "status",
	"url" text,
	"source_listing" text,
	"captured" date,
	"verdict" "verdict",
	"direction" "direction",
	"analyzed" date,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"detail_warnings" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fit_gaps" (
	"application_slug" text NOT NULL,
	"position" integer NOT NULL,
	"kind" "requirement_kind",
	"requirement" text,
	"grade" "grade",
	"action" "bridging_action",
	"text" text NOT NULL,
	CONSTRAINT "fit_gaps_application_slug_position_pk" PRIMARY KEY("application_slug","position")
);
--> statement-breakpoint
CREATE TABLE "fit_requirements" (
	"application_slug" text NOT NULL,
	"position" integer NOT NULL,
	"requirement" text NOT NULL,
	"kind" "requirement_kind",
	"kind_note" text,
	"firmness" text NOT NULL,
	"grade" "grade",
	"evidence" text NOT NULL,
	CONSTRAINT "fit_requirements_application_slug_position_pk" PRIMARY KEY("application_slug","position")
);
--> statement-breakpoint
CREATE TABLE "listing_index_rows" (
	"company" text NOT NULL,
	"position" integer NOT NULL,
	"company_name" text NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"level" text NOT NULL,
	"triage" "triage",
	"reason" text NOT NULL,
	"first_seen" date,
	"last_seen" date,
	"state" "listing_state",
	"application" text,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "listing_index_rows_company_position_pk" PRIMARY KEY("company","position")
);
--> statement-breakpoint
CREATE TABLE "sweeps" (
	"company" text NOT NULL,
	"day" date NOT NULL,
	CONSTRAINT "sweeps_company_day_pk" PRIMARY KEY("company","day")
);
--> statement-breakpoint
ALTER TABLE "fit_gaps" ADD CONSTRAINT "fit_gaps_application_slug_applications_slug_fk" FOREIGN KEY ("application_slug") REFERENCES "public"."applications"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fit_requirements" ADD CONSTRAINT "fit_requirements_application_slug_applications_slug_fk" FOREIGN KEY ("application_slug") REFERENCES "public"."applications"("slug") ON DELETE cascade ON UPDATE no action;