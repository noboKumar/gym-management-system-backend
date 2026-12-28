import dotenv from "dotenv";
import { parseEnv } from "@neon/env";
import config from "../neon.js";
dotenv.config({ path: ".env.local" });
dotenv.config();
const parsed = parseEnv(config, ["DATABASE_URL"]);
export const env = {
    port: Number(process.env.PORT) || 3000,
    nodeEnv: process.env.NODE_ENV ?? "development",
    databaseUrl: parsed.postgres.databaseUrl,
};
