-- The rows and the sweeps so far are a copy of the vault. The first load after this migration
-- imports them again, with the listing records and the watchlist. See ADR-0028.
DELETE FROM "listing_index_rows";--> statement-breakpoint
DELETE FROM "sweeps";--> statement-breakpoint
CREATE TYPE "public"."mode" AS ENUM('active', 'watch');--> statement-breakpoint
CREATE TABLE "companies" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"last_swept" date,
	"on_watchlist" boolean DEFAULT false NOT NULL,
	"board" text DEFAULT '' NOT NULL,
	"recipe" text DEFAULT '' NOT NULL,
	"rendering" text DEFAULT '' NOT NULL,
	"needs_browser" boolean DEFAULT false NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"pay" text DEFAULT '' NOT NULL,
	"remote" text DEFAULT '' NOT NULL,
	"mode" "mode"
);
--> statement-breakpoint
CREATE TABLE "listings" (
	"company" text NOT NULL,
	"slug" text NOT NULL,
	"frontmatter" jsonb NOT NULL,
	"body" text NOT NULL,
	CONSTRAINT "listings_company_slug_pk" PRIMARY KEY("company","slug")
);
--> statement-breakpoint
ALTER TABLE "sweeps" ADD COLUMN "log" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "listing_index_rows_company_slug" ON "listing_index_rows" USING btree ("company","slug");