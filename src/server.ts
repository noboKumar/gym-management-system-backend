import { app } from "./app.js";
import { disconnectDatabase } from "./config/database.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import {
  startAutoFreezeScheduler,
  stopAutoFreezeScheduler,
} from "./modules/membership-fees/auto-freeze.job.js";

const server = app.listen(env.port, () => {
  logger.info({ port: env.port, env: env.nodeEnv }, `${env.appName} listening`);
  startAutoFreezeScheduler();
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "Graceful shutdown started");
  stopAutoFreezeScheduler();

  server.close(async (closeErr) => {
    if (closeErr) {
      logger.error({ err: closeErr }, "Error closing HTTP server");
    }
    try {
      await disconnectDatabase();
      logger.info("Database disconnected");
    } catch (dbErr) {
      logger.error({ err: dbErr }, "Error disconnecting database");
    }
    process.exit(closeErr ? 1 : 0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
