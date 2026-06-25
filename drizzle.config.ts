import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    // biome-ignore lint/style/noNonNullAssertion: required for migrate/push/studio; unused by `generate`.
    url: process.env.DATABASE_URL!,
  },
  casing: "snake_case",
});
