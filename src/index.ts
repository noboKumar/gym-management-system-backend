import compression from "compression";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import pino from "pino";
import { pinoHttp } from "pino-http";
import { checkDatabaseHealth, pool } from "./db.js";
import { env } from "./env.js";

const logger = pino({ level: env.nodeEnv === "production" ? "info" : "debug" });

export const app = express();

app.use(helmet());
app.use(cors());
app.use(compression());
app.use(cookieParser());
app.use(express.json());
app.use(pinoHttp({ logger }));
app.use(
  rateLimit({
    windowMs: 60_000,
    limit: 100,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  })
);

app.get("/health", async (_req: Request, res: Response) => {
  try {
    const database = await checkDatabaseHealth();
    res.status(200).json({ status: "ok", database });
  } catch (err) {
    logger.error({ err }, "Database health check failed");
    res.status(503).json({
      status: "error",
      database: { ok: false },
    });
  }
});

const server = app.listen(env.port, () => {
  logger.info({ port: env.port }, "Server listening");
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "Shutting down");
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
