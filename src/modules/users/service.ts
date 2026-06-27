import { and, asc, eq, ne, sql } from 'drizzle-orm'
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core'
import { hashPassword } from '@/auth/password'
import type { DB } from '@/db/client'
import { type Role, type UserRow, users } from '@/db/schema'
import type { Cursor } from '@/pagination/cursor'

export interface CreateUserData {
  name: string
  email: string
  password: string
  role?: Role
}

export interface UpdateUserData {
  name?: string
  email?: string
  password?: string
  role?: Role
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Persistence + hashing for users. Holds no authorization or validation logic —
 * resolvers own those and map failures to the GraphQL error unions.
 */
export class UserService {
  constructor(private readonly db: DB) {}

  /** Canonical email form so uniqueness/lookup are case- and space-insensitive. */
  static normalizeEmail(email: string): string {
    return email.trim().toLowerCase()
  }

  findById(id: string): Promise<UserRow | undefined> {
    // A non-UUID id can't match any row; short-circuit so a malformed `ID`
    // argument degrades to "not found" instead of raising a Postgres error.
    if (!UUID_RE.test(id)) return Promise.resolve(undefined)
    return this.db.query.users.findFirst({ where: eq(users.id, id) })
  }

  findByEmail(email: string): Promise<UserRow | undefined> {
    return this.db.query.users.findFirst({
      where: eq(users.email, UserService.normalizeEmail(email)),
    })
  }

  findAll(): Promise<UserRow[]> {
    return this.db.query.users.findMany({ orderBy: asc(users.createdAt) })
  }

  /**
   * One page of users, ordered by (createdAt, id). Fetches `limit + 1` rows to
   * determine `hasNextPage` without a second query. Keyset pagination on the
   * `after` cursor keeps paging stable under concurrent inserts.
   */
  async findPage(params: {
    limit: number
    after?: Cursor
  }): Promise<{ rows: UserRow[]; hasNextPage: boolean }> {
    const { limit, after } = params
    const rows = await this.db
      .select()
      .from(users)
      .where(
        after
          ? sql`(${users.createdAt}, ${users.id}) > (${after.createdAt.toISOString()}::timestamptz, ${after.id}::uuid)`
          : undefined,
      )
      .orderBy(asc(users.createdAt), asc(users.id))
      .limit(limit + 1)

    const hasNextPage = rows.length > limit
    return { rows: hasNextPage ? rows.slice(0, limit) : rows, hasNextPage }
  }

  async count(): Promise<number> {
    const [row] = await this.db.select({ count: sql<number>`count(*)::int` }).from(users)
    return row?.count ?? 0
  }

  /** True if a different user already uses this email. */
  async isEmailTakenByOther(email: string, exceptId: string): Promise<boolean> {
    const row = await this.db.query.users.findFirst({
      where: and(eq(users.email, UserService.normalizeEmail(email)), ne(users.id, exceptId)),
    })
    return row !== undefined
  }

  async create(data: CreateUserData): Promise<UserRow> {
    const [row] = await this.db
      .insert(users)
      .values({
        ...data,
        email: UserService.normalizeEmail(data.email),
        password: await hashPassword(data.password),
      })
      .returning()
    if (!row) throw new Error('Failed to create user')
    return row
  }

  /**
   * Optimistic update: only writes if the row still has `expectedVersion`, and
   * bumps the version. Returns the new row, or `undefined` when nothing matched
   * (stale version, or the row no longer exists) — the caller disambiguates.
   */
  async update(
    id: string,
    data: UpdateUserData,
    expectedVersion: number,
  ): Promise<UserRow | undefined> {
    const values: PgUpdateSetSource<typeof users> = {
      version: sql`${users.version} + 1`,
    }
    if (data.name !== undefined) values.name = data.name
    if (data.email !== undefined) values.email = UserService.normalizeEmail(data.email)
    if (data.password !== undefined) values.password = await hashPassword(data.password)
    if (data.role !== undefined) values.role = data.role

    const [row] = await this.db
      .update(users)
      .set(values)
      .where(and(eq(users.id, id), eq(users.version, expectedVersion)))
      .returning()
    return row
  }

  async delete(id: string): Promise<UserRow> {
    const [row] = await this.db.delete(users).where(eq(users.id, id)).returning()
    if (!row) throw new Error(`Failed to delete user ${id}`)
    return row
  }
}
