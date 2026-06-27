import { DateTimeISOResolver } from 'graphql-scalars'
import type { Resolvers } from '@/generated/graphql.generated'

/**
 * Resolvers for cross-cutting types. The SDL `DateTime` scalar is backed by
 * graphql-scalars' strict ISO-8601 resolver (serializes to a string, unlike the
 * legacy `DateTime` resolver which yields a Date).
 */
export const resolvers: Resolvers = {
  DateTime: DateTimeISOResolver,
}
