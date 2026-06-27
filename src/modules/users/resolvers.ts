import { GraphQLError } from 'graphql'
import type { z } from 'zod'
import { verifyPassword } from '@/auth/password'
import { signAccessToken } from '@/auth/token'
import type { Context } from '@/context'
import type { UserRow } from '@/db/schema'
import type { Resolvers } from '@/generated/graphql.generated'
import { decodeCursor, encodeCursor } from '@/pagination/cursor'
import { loginSchema, registerSchema, updateMeSchema, updateUserSchema } from './validation'

const DEFAULT_PAGE_SIZE = 20
const MAX_PAGE_SIZE = 100

/** Clamp/validate the requested page size. */
function pageSize(first?: number | null): number {
  if (first == null) return DEFAULT_PAGE_SIZE
  if (first < 1) {
    throw new GraphQLError('`first` must be a positive integer', {
      extensions: { code: 'BAD_USER_INPUT' },
    })
  }
  return Math.min(first, MAX_PAGE_SIZE)
}

// --- Typed-error factories (returned as data; each carries __typename so the
// default union/interface type resolution can discriminate). -----------------

const emailAlreadyExists = (email: string) => ({
  __typename: 'EmailAlreadyExistsError' as const,
  code: 'EMAIL_ALREADY_EXISTS',
  message: `A user with email ${email} already exists`,
  email,
})

const userNotFound = (id: string) => ({
  __typename: 'UserNotFoundError' as const,
  code: 'NOT_FOUND',
  message: `No user found with id ${id}`,
  id,
})

const invalidCredentials = () => ({
  __typename: 'InvalidCredentialsError' as const,
  code: 'INVALID_CREDENTIALS',
  message: 'Invalid email or password',
})

const cannotDeleteSelf = () => ({
  __typename: 'CannotDeleteSelfError' as const,
  code: 'CANNOT_DELETE_SELF',
  message: 'You cannot delete your own account',
})

const conflictError = (currentVersion: number) => ({
  __typename: 'ConflictError' as const,
  code: 'CONFLICT',
  message: 'The user was modified by someone else; re-read and retry',
  currentVersion,
})

const validationError = (error: z.ZodError) => {
  const issue = error.issues[0]
  return {
    __typename: 'ValidationError' as const,
    code: 'VALIDATION_ERROR',
    field: issue?.path.join('.') || 'input',
    message: issue?.message ?? 'Invalid input',
  }
}

/** Tag a persisted row as the GraphQL `User` member of a result union. */
const asUser = (row: UserRow) => ({ ...row, __typename: 'User' as const })

/**
 * The @auth directive guarantees authentication before these resolvers run;
 * this re-asserts it for the type-checker (and as defence in depth).
 */
function requireUser(ctx: Context): UserRow {
  if (!ctx.currentUser) {
    throw new GraphQLError('Authentication required', {
      extensions: { code: 'UNAUTHENTICATED' },
    })
  }
  return ctx.currentUser
}

export const resolvers: Resolvers = {
  Query: {
    me: (_parent, _args, ctx) => ctx.currentUser,
    user: async (_parent, { id }, ctx) => (await ctx.userService.findById(id)) ?? null,
    users: async (_parent, { first, after }, ctx) => {
      const limit = pageSize(first)
      const afterCursor = after ? decodeCursor(after) : undefined

      const [{ rows, hasNextPage }, totalCount] = await Promise.all([
        ctx.userService.findPage({ limit, after: afterCursor }),
        ctx.userService.count(),
      ])

      const edges = rows.map((node) => ({ node, cursor: encodeCursor(node) }))
      return {
        edges,
        totalCount,
        pageInfo: {
          hasNextPage,
          hasPreviousPage: afterCursor !== undefined,
          startCursor: edges[0]?.cursor ?? null,
          endCursor: edges.at(-1)?.cursor ?? null,
        },
      }
    },
  },

  Mutation: {
    register: async (_parent, { input }, ctx) => {
      const parsed = registerSchema.safeParse(input)
      if (!parsed.success) return validationError(parsed.error)

      if (await ctx.userService.findByEmail(parsed.data.email)) {
        return emailAlreadyExists(parsed.data.email)
      }

      const user = await ctx.userService.create(parsed.data)
      return { __typename: 'AuthPayload', user, accessToken: await signAccessToken(user) }
    },

    login: async (_parent, { email, password }, ctx) => {
      const parsed = loginSchema.safeParse({ email, password })
      if (!parsed.success) return invalidCredentials()

      const user = await ctx.userService.findByEmail(parsed.data.email)
      if (!user || !(await verifyPassword(parsed.data.password, user.password))) {
        return invalidCredentials()
      }
      return { __typename: 'AuthPayload', user, accessToken: await signAccessToken(user) }
    },

    updateMe: async (_parent, { input }, ctx) => {
      const me = requireUser(ctx)
      const parsed = updateMeSchema.safeParse(input)
      if (!parsed.success) return validationError(parsed.error)
      const { expectedVersion, ...data } = parsed.data

      if (data.email && (await ctx.userService.isEmailTakenByOther(data.email, me.id))) {
        return emailAlreadyExists(data.email)
      }

      const updated = await ctx.userService.update(me.id, data, expectedVersion)
      if (updated) return asUser(updated)

      // No row matched id + expectedVersion: stale version, or (rarely) the
      // account was deleted mid-request.
      const current = await ctx.userService.findById(me.id)
      if (!current) {
        throw new GraphQLError('Your account no longer exists', {
          extensions: { code: 'NOT_FOUND' },
        })
      }
      return conflictError(current.version)
    },

    updateUser: async (_parent, { id, input }, ctx) => {
      const target = await ctx.userService.findById(id)
      if (!target) return userNotFound(id)

      const parsed = updateUserSchema.safeParse(input)
      if (!parsed.success) return validationError(parsed.error)
      const { expectedVersion, ...data } = parsed.data

      if (data.email && (await ctx.userService.isEmailTakenByOther(data.email, id))) {
        return emailAlreadyExists(data.email)
      }

      const updated = await ctx.userService.update(id, data, expectedVersion)
      if (updated) return asUser(updated)

      // No row matched id + expectedVersion: re-read to tell apart a stale
      // version from a concurrent delete.
      const current = await ctx.userService.findById(id)
      return current ? conflictError(current.version) : userNotFound(id)
    },

    deleteUser: async (_parent, { id }, ctx) => {
      const me = requireUser(ctx)
      if (id === me.id) return cannotDeleteSelf()

      const target = await ctx.userService.findById(id)
      if (!target) return userNotFound(id)

      const deletedUser = await ctx.userService.delete(id)
      return { __typename: 'DeleteUserSuccess', deletedUser }
    },
  },
}
