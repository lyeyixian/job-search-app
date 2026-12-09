CREATE TABLE "scan_all_jobs" (
	"run_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "scan_all_jobs_run_id_job_id_pk" PRIMARY KEY("run_id","job_id")
);
--> statement-breakpoint
ALTER TABLE "scan_all_jobs" ADD CONSTRAINT "scan_all_jobs_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scan_all_jobs_job" ON "scan_all_jobs" USING btree ("job_id");