# LeoVegas User API — GraphQL

A GraphQL implementation of the LeoVegas user-management brief (create / read /
update / delete users with role-based access control). It mirrors a REST /
NestJS implementation of the same task — the point is to demonstrate the same
requirements expressed idiomatically in a GraphQL stack.

## Stack

| Concern | Choice |
| --- | --- |
| Runtime / language | Bun + TypeScript |
| GraphQL server | GraphQL Yoga on `Bun.serve()` |
| Schema | SDL-first + [GraphQL Code Generator](https://the-guild.dev/graphql/codegen) (typed resolvers) |
| Database | PostgreSQL via [Drizzle ORM](https://orm.drizzle.team) |
| Auth | stateless JWT ([jose](https://github.com/panva/jose)) + argon2id (`Bun.password`) |
| Validation | [zod](https://zod.dev) |
| Tooling | [Biome](https://biomejs.dev) (format + lint) |

## Requirements

- Bun ≥ 1.3
- PostgreSQL (e.g. Homebrew `postgresql@16`)

## Setup

```bash
bun install
cp .env.example .env            # adjust DATABASE_URL if your role/password differ

createdb leo_api_gql
createdb leo_api_gql_test

bun run db:migrate             # apply schema to the dev database
bun run db:migrate:test        # apply schema to the test database
```

## Run

```bash
bun run dev                    # http://localhost:4000/graphql (GraphiQL in the browser)
```

Authenticate by sending the `accessToken` from `register`/`login`:

```
Authorization: Bearer <accessToken>
```

## Test

```bash
bun run test                   # 30 integration + unit tests against leo_api_gql_test
```

## API

**Queries**

| Field | Access |
| --- | --- |
| `me` | anyone (returns `null` when anonymous) |
| `user(id)` | ADMIN |
| `users` | ADMIN |

**Mutations**

| Field | Access |
| --- | --- |
| `register(input)` | public |
| `login(email, password)` | public |
| `updateMe(input)` | authenticated (self) |
| `updateUser(id, input)` | ADMIN |
| `deleteUser(id)` | ADMIN |

The full contract lives in [`src/schema.graphql`](src/schema.graphql).

## Design decisions

These are the choices that matter; each is documented inline in the schema too.

- **SDL-first + codegen.** [`src/schema.graphql`](src/schema.graphql) is the
  single source of truth; codegen produces fully-typed resolvers and maps the
  GraphQL `User` onto the Drizzle row, so resolvers can't drift from the schema
  or the database.

- **Authorization is a declarative directive.** `@auth(requires: Role!)` gates
  fields/types with minimum-role semantics (`ADMIN ≥ USER`). It throws a
  `GraphQLError` (`UNAUTHENTICATED` / `FORBIDDEN`) before the resolver runs, so
  the directive — not prose or scattered checks — is the source of truth for who
  can call what. The check uses the **live** DB role, so a role change takes
  effect immediately, even with an older token.

- **Errors as data.** Expected business failures (email taken, not found, bad
  credentials, validation, self-delete) are **typed union members returned as
  data**, not thrown. Clients branch on `__typename` or select
  `... on Error { code message }`. Only authentication/authorization are thrown.

- **`updateMe` vs `updateUser`.** Self-service takes **no `id`** (you can't
  target another user) and its input has **no `role` field** (privilege
  escalation isn't even expressible). The admin path is `@auth(requires: ADMIN)`.
  Authorization becomes a type-system guarantee rather than a runtime guard.

- **`me` is nullable.** Anonymous requests get `null` (the idiomatic "who am I"
  probe) with no error; an *invalid/expired* token still throws
  `UNAUTHENTICATED` so clients can re-authenticate.

- **HTTP stays 200.** Errors carry a machine-readable `extensions.code`; we
  don't overload HTTP status from inside execution. (Yoga still returns `400`
  for malformed queries.)

## Project structure

```
src/
  schema.graphql        # the GraphQL contract (SDL)
  buildSchema.ts        # makeExecutableSchema + @auth transformer
  context.ts            # per-request context (db, currentUser, services)
  resolvers.ts          # resolvers; errors-as-data union variants
  scalars.ts            # DateTime scalar
  auth/
    directive.ts        # @auth role-gating transformer
    password.ts         # argon2id hashing (Bun.password)
    token.ts            # JWT sign/verify (jose)
  db/
    schema.ts           # Drizzle users table + Role
    client.ts           # postgres-js connection
  users/
    service.ts          # persistence + hashing
    validation.ts       # zod input schemas
  generated/graphql.ts  # codegen output (typed resolvers)
tests/                  # bun:test integration + unit tests
drizzle/                # generated SQL migrations
```

## Scripts

| Script | Purpose |
| --- | --- |
| `bun run dev` | run the server with watch reload |
| `bun run start` | run the server |
| `bun run test` | run the test suite |
| `bun run codegen` | regenerate types from the schema |
| `bun run check` | Biome format + lint (autofix) |
| `bun run db:generate` | generate a migration from the Drizzle schema |
| `bun run db:migrate` / `db:migrate:test` | apply migrations |
| `bun run db:studio` | open Drizzle Studio |
