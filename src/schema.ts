import { makeExecutableSchema } from '@graphql-tools/schema'
import { authDirectiveTransformer } from './auth/directive'
import { moduleResolvers, moduleTypeDefs } from './modules'
import { resolvers as sharedResolvers } from './shared/resolvers'

const sharedTypeDefs = await Bun.file(new URL('./shared/schema.graphql', import.meta.url)).text()

const typeDefs = [sharedTypeDefs, ...moduleTypeDefs]
const resolvers = [sharedResolvers, ...moduleResolvers]

/** Executable schema assembled from the shared + feature modules, with @auth applied. */
export const schema = authDirectiveTransformer(makeExecutableSchema({ typeDefs, resolvers }))
