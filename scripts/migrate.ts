// Applies the drizzle/ migrations using Drizzle's programmatic migrator (a prod
// dependency), so the image doesn't need drizzle-kit. Self-contained: reads
// DATABASE_URL only, so it can run before the app's env validation.
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

const url = process.env.DATABASE_URL
if (!url) {
  throw new Error('DATABASE_URL is required')
}

const sql = postgres(url, { max: 1 })
await migrate(drizzle(sql), { migrationsFolder: './drizzle' })
await sql.end()

console.log('✅ migrations applied')
