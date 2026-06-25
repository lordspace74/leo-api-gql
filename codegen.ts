import type { CodegenConfig } from "@graphql-codegen/cli";

const config: CodegenConfig = {
  schema: "./src/schema.graphql",
  generates: {
    "./src/generated/graphql.ts": {
      plugins: ["typescript", "typescript-resolvers"],
      config: {
        // Resolvers return `Date` for the DateTime scalar.
        scalars: { DateTime: "Date" },
        // tsconfig uses verbatimModuleSyntax -> emit `import type`.
        useTypeImports: true,
        // Avoids `any` for unresolved index signatures.
        useIndexSignature: true,
        // Context type will be wired here once it exists, e.g.
        //   contextType: "./context#Context"
        // Mappers will map GraphQL types -> Drizzle row types once the DB
        // layer lands, so resolver `parent` args are the persisted shape, e.g.
        //   mappers: { User: "./db/schema#UserRow" }
      },
    },
  },
};

export default config;
