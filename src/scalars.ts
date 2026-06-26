import { GraphQLError, GraphQLScalarType, Kind } from 'graphql'

function parse(value: unknown): Date {
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value)
    if (!Number.isNaN(date.getTime())) return date
  }
  throw new TypeError(`Invalid DateTime: ${String(value)}`)
}

/** ISO-8601 date-time scalar. Resolvers produce/consume native `Date`. */
export const DateTimeScalar = new GraphQLScalarType<Date, string>({
  name: 'DateTime',
  description: 'An ISO-8601 encoded UTC date-time string.',
  serialize(value) {
    if (value instanceof Date) return value.toISOString()
    throw new TypeError(`DateTime cannot serialize a non-Date value: ${String(value)}`)
  },
  parseValue: parse,
  parseLiteral(ast) {
    if (ast.kind !== Kind.STRING) {
      throw new TypeError('DateTime must be a string')
    }
    return parse(ast.value)
  },
})

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function assertUuid(value: unknown): string {
  if (typeof value === 'string' && UUID_RE.test(value)) return value
  throw new GraphQLError(`Invalid UUID: ${String(value)}`, {
    extensions: { code: 'BAD_USER_INPUT' },
  })
}

/**
 * RFC-4122 UUID scalar. Rejects malformed ids at input coercion, before they
 * reach the database (where a bad id would otherwise raise a Postgres error).
 */
export const UUIDScalar = new GraphQLScalarType<string, string>({
  name: 'UUID',
  description: 'An RFC-4122 UUID string.',
  serialize: assertUuid,
  parseValue: assertUuid,
  parseLiteral(ast) {
    if (ast.kind !== Kind.STRING) {
      throw new GraphQLError('UUID must be a string', { extensions: { code: 'BAD_USER_INPUT' } })
    }
    return assertUuid(ast.value)
  },
})
