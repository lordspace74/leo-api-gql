import { integer, pgEnum, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'

/** Mirrors the GraphQL `Role` enum. */
export const roleEnum = pgEnum('role', ['USER', 'ADMIN'])

/** "USER" | "ADMIN" — the single source of truth for roles. */
export type Role = (typeof roleEnum.enumValues)[number]

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  /** Argon2id hash — never the plaintext. Write-only at the GraphQL layer. */
  password: varchar('password', { length: 255 }).notNull(),
  role: roleEnum('role').notNull().default('USER'),
  /** Optimistic-concurrency token; incremented on every update. */
  version: integer('version').notNull().default(1),
  // Millisecond precision (3) so values round-trip exactly through a JS Date —
  // important for stable keyset cursors, which encode createdAt via toISOString().
  createdAt: timestamp('created_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, precision: 3 })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

/** The persisted shape (includes `password`). Used as the codegen `User` mapper. */
export type UserRow = typeof users.$inferSelect
/** The insert shape (id/timestamps optional — defaulted by the DB). */
export type NewUserRow = typeof users.$inferInsert
