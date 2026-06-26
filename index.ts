import { createYoga } from "graphql-yoga";
import { schema } from "./src/buildSchema";
import { createContext } from "./src/context";

const yoga = createYoga({
  schema,
  context: createContext,
});

const port = Number(process.env.PORT ?? 4000);

const server = Bun.serve({ port, fetch: (request) => yoga.fetch(request) });

console.log(`🚀 GraphQL API ready at http://localhost:${server.port}${yoga.graphqlEndpoint}`);
