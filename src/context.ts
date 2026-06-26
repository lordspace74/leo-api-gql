import { eq } from "drizzle-orm";
import { GraphQLError } from "graphql";
import { verifyAccessToken } from "./auth/token";
import { db } from "./db/client";
import { type UserRow, users } from "./db/schema";
import { UserService } from "./users/service";

const userService = new UserService(db);

export interface Context {
  db: typeof db;
  /** The authenticated user, or null for anonymous requests. */
  currentUser: UserRow | null;
  userService: UserService;
}

function unauthenticated(): GraphQLError {
  return new GraphQLError("Invalid or expired access token", {
    extensions: { code: "UNAUTHENTICATED" },
  });
}

function getBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) return null;
  return token;
}

/**
 * Builds the per-request context. Token handling is split by cause:
 *  - missing token        -> anonymous (currentUser = null)
 *  - present-but-invalid  -> throw UNAUTHENTICATED (so clients re-auth)
 *  - valid but user gone   -> throw UNAUTHENTICATED
 */
export async function createContext({ request }: { request: Request }): Promise<Context> {
  const token = getBearerToken(request);
  if (!token) {
    return { db, currentUser: null, userService };
  }

  let userId: string;
  try {
    ({ sub: userId } = await verifyAccessToken(token));
  } catch {
    throw unauthenticated();
  }

  const currentUser = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!currentUser) {
    throw unauthenticated();
  }

  return { db, currentUser, userService };
}
