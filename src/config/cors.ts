import type { CorsOptions } from "cors";
import { env } from "./env.js";

export const corsOptions: CorsOptions = {
  origin(origin, callback) {
    // Allow non-browser / same-origin requests without Origin header
    if (!origin) {
      callback(null, true);
      return;
    }
    if (env.frontendOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error(`Origin ${origin} not allowed by CORS`));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Tenant-ID", "X-Request-Id", "X-CSRF-Token"],
  exposedHeaders: ["X-Request-Id"],
};
