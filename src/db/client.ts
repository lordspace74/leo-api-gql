import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { env } from '../env'
import * as schema from './schema'

const queryClient = postgres(env.DATABASE_URL)

export const db = drizzle(queryClient, { schema })

export type DB = typeof db

/** Close the underlying connection (used for graceful shutdown and tests). */
export function closeDb(): Promise<void> {
  return queryClient.end()
}
