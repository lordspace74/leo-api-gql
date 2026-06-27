import type { Resolvers } from '../generated/graphql'
import { DateTimeScalar } from './scalars'

/** Resolvers for cross-cutting types (scalars shared across modules). */
export const resolvers: Resolvers = {
  DateTime: DateTimeScalar,
}
