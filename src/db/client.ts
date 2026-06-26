import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set — see .env.example");
}

// Bun auto-loads .env, so no dotenv needed.
const queryClient = postgres(connectionString);

export const db = drizzle(queryClient, { schema });

export type DB = typeof db;

/** Close the underlying connection (used for graceful shutdown and tests). */
export function closeDb(): Promise<void> {
  return queryClient.end();
}
