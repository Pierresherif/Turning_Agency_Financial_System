import { defineConfig } from "drizzle-kit";

/**
 * The app creates/updates its SQLite tables automatically on start
 * (see server/database.ts), so you normally never need drizzle-kit.
 * It stays configured here for generating migrations if you extend the schema.
 */
export default defineConfig({
  schema: "./drizzle/schema.ts",
  out: "./drizzle/migrations",
  dialect: "sqlite",
  dbCredentials: {
    url: process.env.DATABASE_FILE ?? "./data/turning-agency.db",
  },
});
