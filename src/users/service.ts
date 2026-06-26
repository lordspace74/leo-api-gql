import { and, asc, eq, ne } from "drizzle-orm";
import { hashPassword } from "../auth/password";
import type { DB } from "../db/client";
import { type Role, type UserRow, users } from "../db/schema";

export interface CreateUserData {
  name: string;
  email: string;
  password: string;
  role?: Role;
}

export interface UpdateUserData {
  name?: string;
  email?: string;
  password?: string;
  role?: Role;
}

/**
 * Persistence + hashing for users. Holds no authorization or validation logic —
 * resolvers own those and map failures to the GraphQL error unions.
 */
export class UserService {
  constructor(private readonly db: DB) {}

  findById(id: string): Promise<UserRow | undefined> {
    return this.db.query.users.findFirst({ where: eq(users.id, id) });
  }

  findByEmail(email: string): Promise<UserRow | undefined> {
    return this.db.query.users.findFirst({ where: eq(users.email, email) });
  }

  findAll(): Promise<UserRow[]> {
    return this.db.query.users.findMany({ orderBy: asc(users.createdAt) });
  }

  /** True if a different user already uses this email. */
  async isEmailTakenByOther(email: string, exceptId: string): Promise<boolean> {
    const row = await this.db.query.users.findFirst({
      where: and(eq(users.email, email), ne(users.id, exceptId)),
    });
    return row !== undefined;
  }

  async create(data: CreateUserData): Promise<UserRow> {
    const [row] = await this.db
      .insert(users)
      .values({ ...data, password: await hashPassword(data.password) })
      .returning();
    if (!row) throw new Error("Failed to create user");
    return row;
  }

  async update(id: string, data: UpdateUserData): Promise<UserRow> {
    const values: UpdateUserData = { ...data };
    if (data.password !== undefined) {
      values.password = await hashPassword(data.password);
    }
    const [row] = await this.db.update(users).set(values).where(eq(users.id, id)).returning();
    if (!row) throw new Error(`Failed to update user ${id}`);
    return row;
  }

  async delete(id: string): Promise<UserRow> {
    const [row] = await this.db.delete(users).where(eq(users.id, id)).returning();
    if (!row) throw new Error(`Failed to delete user ${id}`);
    return row;
  }
}
