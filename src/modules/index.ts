import type { Resolvers } from '@/generated/graphql.generated'
import { resolvers as userResolvers } from './users/resolvers'

// Register each feature module here: its SDL slice + resolver map. The schema
// builder composes these with the shared module — it never imports modules
// directly.
const userTypeDefs = await Bun.file(new URL('./users/schema.graphql', import.meta.url)).text()

/** SDL of every feature module. */
export const moduleTypeDefs: string[] = [userTypeDefs]

/** Resolver map of every feature module. */
export const moduleResolvers: Resolvers[] = [userResolvers]
