import { jwtVerify, SignJWT } from "jose";
import type { Role } from "../db/schema";

const secretValue = process.env.JWT_SECRET;
if (!secretValue) {
  throw new Error("JWT_SECRET is not set — see .env.example");
}
const secret = new TextEncoder().encode(secretValue);

const ALG = "HS256";
const EXPIRES_IN = "7d";

export interface AccessTokenClaims {
  /** Subject — the user id. */
  sub: string;
  role: Role;
}

/** Sign a stateless access token for a user. */
export function signAccessToken(user: { id: string; role: Role }): Promise<string> {
  return new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: ALG })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(EXPIRES_IN)
    .sign(secret);
}

/** Verify a token and return its claims. Throws if invalid or expired. */
export async function verifyAccessToken(token: string): Promise<AccessTokenClaims> {
  const { payload } = await jwtVerify(token, secret, { algorithms: [ALG] });
  if (!payload.sub) {
    throw new Error("Token missing subject");
  }
  return { sub: payload.sub, role: payload.role as Role };
}
