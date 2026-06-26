import { makeExecutableSchema } from "@graphql-tools/schema";
import { authDirectiveTransformer } from "./auth/directive";
import { resolvers } from "./resolvers";

const typeDefs = await Bun.file(new URL("./schema.graphql", import.meta.url)).text();

/** Executable schema with the @auth directive applied. */
export const schema = authDirectiveTransformer(makeExecutableSchema({ typeDefs, resolvers }));
