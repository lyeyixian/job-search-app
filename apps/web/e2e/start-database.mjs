// @ts-check
import { createServer } from "node:net";
import { compose, DATABASE_CONTAINER, PORTS } from "./services.mjs";

// Playwright runs this before it starts the API and Web, and stops it after them. It checks the
// ports of all three first, because Playwright finds only a taken port that answers HTTP, and then
// advises to use the server that it found.

/** @param {number} port */
async function isTaken(port) {
  // On macOS, a program can listen on all addresses while a different program has the same port on
  // one address. So this tries each address.
  for (const host of ["127.0.0.1", "::1", "::"]) {
    const code = await new Promise((resolve) => {
      const server = createServer();
      server.once("error", (/** @type {NodeJS.ErrnoException} */ error) => resolve(error.code));
      server.listen(port, host, () => server.close(() => resolve(undefined)));
    });
    if (code === "EADDRINUSE") return true;
  }
  return false;
}

/** @type {number[]} */
const taken = [];
for (const port of Object.values(PORTS)) {
  if (await isTaken(port)) taken.push(port);
}
if (taken.length > 0) {
  console.error(`The browser tests did not start, because these ports are taken: ${taken.join(", ")}.`);
  console.error(`To find the program on a port, run \`lsof -i :${taken[0]}\`.`);
  console.error("A browser test run in a different folder uses the same ports. Wait until it ends.");
  if (taken.includes(PORTS.database)) {
    console.error("If no other run is active, an earlier run did not remove its database. To remove it, run");
    console.error(`\`docker rm -f ${DATABASE_CONTAINER}\`.`);
  }
  process.exit(1);
}

const removeDatabase = () => compose("down", "--volumes", "--timeout", "0");

// Before the start, so that a stop in the middle of the start also removes the database.
process.once("SIGTERM", () => {
  removeDatabase();
  process.exit(0);
});

// A run that was killed leaves its data. Each run starts with an empty database.
removeDatabase();
try {
  compose("up", "--detach", "--wait", "db");
} catch (error) {
  removeDatabase();
  throw error;
}
console.log("The database is ready.");
// Stays alive, so that Playwright can stop it at the end of the run.
setInterval(() => {}, 60_000);
