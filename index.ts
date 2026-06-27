import { createYoga } from 'graphql-yoga'
import { createContext } from './src/context'
import { env } from './src/env'
import { schema } from './src/schema'

const yoga = createYoga({
  schema,
  context: createContext,
  // GraphiQL in every environment except production.
  graphiql: env.NODE_ENV !== 'production',
})

const server = Bun.serve({ port: env.PORT, fetch: (request) => yoga.fetch(request) })

console.log(`🚀 GraphQL API ready at http://localhost:${server.port}${yoga.graphqlEndpoint}`)
