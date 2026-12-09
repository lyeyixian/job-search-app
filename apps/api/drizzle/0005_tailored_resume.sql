CREATE TABLE "resumes" (
	"application_slug" text PRIMARY KEY NOT NULL,
	"yaml" text NOT NULL,
	"pdf" "bytea" NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL
);
