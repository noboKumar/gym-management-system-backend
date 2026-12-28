import dotenv from "dotenv";
import { defineConfig as ormConfig } from "@prisma/orm-postgres/config";
import { definePrismaConfig } from "prisma/config";

dotenv.config({ path: ".env.local" });
dotenv.config();

const migrationUrl =
  process.env["DATABASE_URL_UNPOOLED"] ?? process.env["DATABASE_URL"] ?? "";

export default definePrismaConfig({
  orm: ormConfig({
    contract: "./prisma/contract.prisma",
    db: {
      connection: migrationUrl,
    },
  }),
});
