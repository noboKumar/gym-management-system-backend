import compression from "compression";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import swaggerUi from "swagger-ui-express";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./config/better-auth.js";
import { errorHandler } from "./common/middleware/error-handler.js";
import { notFoundHandler } from "./common/middleware/not-found.js";
import { requestIdMiddleware } from "./common/middleware/request-id.js";
import { sendError, sendSuccess } from "./common/utils/response.js";
import { ERROR_CODES } from "./common/errors/error-codes.js";
import { corsOptions } from "./config/cors.js";
import { checkDatabaseHealth } from "./config/database.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { openApiSpec } from "./docs/openapi.js";
import apiV1Router from "./routes/index.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(cors(corsOptions));
  app.all("/api/auth/*splat", toNodeHandler(auth));
  app.use(compression());
  app.use(cookieParser(env.cookieSecret));
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));

  if (!env.isTest) {
    app.use(
      pinoHttp({
        logger,
        genReqId: (req) => req.requestId,
      })
    );
  }

  app.use(
    rateLimit({
      windowMs: env.rateLimitWindowMs,
      limit: env.rateLimitMax,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      handler: (_req, res) => {
        sendError(res, 429, ERROR_CODES.RATE_LIMITED, "Too many requests, please try again later");
      },
    })
  );

  app.get("/health", async (req: Request, res: Response) => {
    try {
      const database = await checkDatabaseHealth();
      sendSuccess(
        res,
        {
          status: "ok",
          service: env.appName,
          environment: env.nodeEnv,
          database,
        },
        200,
        { requestId: req.requestId }
      );
    } catch (err) {
      logger.error({ err, requestId: req.requestId }, "Health check failed");
      sendError(res, 503, ERROR_CODES.DATABASE_ERROR, "Database connectivity check failed");
    }
  });

  if (!env.isProduction) {
    app.use("/api/v1/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));
  }

  app.use("/api/v1", apiV1Router);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
