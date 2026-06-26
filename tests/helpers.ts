import { graphql } from "graphql";
import { schema } from "../src/buildSchema";
import { db } from "../src/db/client";
import { type Role, type UserRow, users } from "../src/db/schema";
import { UserService } from "../src/users/service";

const userService = new UserService(db);

/** Wipe all users. Guards against ever pointing at a non-test database. */
export async function resetDb(): Promise<void> {
  if (!process.env.DATABASE_URL?.includes("test")) {
    throw new Error(`Refusing to wipe a non-test database: ${process.env.DATABASE_URL}`);
  }
  await db.delete(users);
}

let seq = 0;

export interface SeedInput {
  name?: string;
  email?: string;
  password?: string;
  role?: Role;
}

/** Insert a user (password is hashed). Unique email/name by default. */
export function seedUser(input: SeedInput = {}): Promise<UserRow> {
  seq += 1;
  return userService.create({
    name: input.name ?? `User ${seq}`,
    email: input.email ?? `user${seq}@example.com`,
    password: input.password ?? "password1",
    role: input.role,
  });
}

// biome-ignore lint/suspicious/noExplicitAny: test ergonomics over selection-set typing.
export type GqlResult = { data: any; errors?: readonly any[] };

/** Execute an operation against the real schema as a given user (or anonymous). */
export async function exec(
  source: string,
  opts: { as?: UserRow | null; variables?: Record<string, unknown> } = {},
): Promise<GqlResult> {
  const result = await graphql({
    schema,
    source,
    variableValues: opts.variables,
    contextValue: { db, currentUser: opts.as ?? null, userService },
  });
  return result as GqlResult;
}
