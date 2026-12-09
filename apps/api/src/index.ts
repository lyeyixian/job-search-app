import { serve } from "@hono/node-server";
import { config } from "./config.js";
import { connect, migrateDatabase } from "./db/client.js";
import { JOB_CHANNEL, PostgresJobQueue } from "./db/jobs.js";
import { PostgresScanAllRuns } from "./db/scan-all.js";
import { PostgresStructuredStore } from "./db/structured.js";
import { createApp } from "./http/app.js";
import { JobEvents } from "./jobs/events.js";
import { logger } from "./logger.js";
import { startTelemetry } from "./telemetry.js";
import { VaultStore } from "./vault/store.js";
import { VaultPullError } from "./vault/sync.js";

if (!config.databaseUrl) {
  logger.error("DATABASE_URL is not set");
  process.exit(1);
}

const telemetry = startTelemetry();
const database = connect(config.databaseUrl);
const store = new VaultStore(config.vaultPath, new PostgresStructuredStore(database.db));
const events = new JobEvents();
const app = createApp(store, {
  queue: new PostgresJobQueue(database.db),
  runs: new PostgresScanAllRuns(database.db),
  events,
});

const server = serve({ fetch: app.fetch, port: config.port }, ({ port }) => {
  logger.info({ port, tracesExported: Boolean(config.otlpEndpoint) }, "API listening");
});

// The API answers 503 `index_not_ready` until the first load completes.
// At start the API brings the database up to date, then pulls the vault clone. If the pull fails,
// the API shows the clone as it is.
migrateDatabase(database.db)
  // One connection listens for the changes of each job. See ADR-0030.
  .then(() => database.listen(JOB_CHANNEL, (id) => events.changed(id)))
  .then(() => store.refresh())
  .catch((error: Error) => {
    if (!(error instanceof VaultPullError)) throw error;
    logger.warn({ reason: error.reason }, "vault pull failed at start");
    return store.load().then((index) => ({ ...index, pulled: false }));
  })
  .then((index) =>
    logger.info({ commit: index.commit, pulled: index.pulled, notes: index.notes.size }, "vault index built"),
  )
  .catch((error: Error) => {
    logger.error({ err: { name: error.name, message: error.message } }, "vault index failed to build");
    process.exitCode = 1;
    shutdown();
  });

function shutdown() {
  server.close();
  void database.close();
  void telemetry.shutdown();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
