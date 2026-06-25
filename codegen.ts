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
        // Resolver `parent` for User is the persisted Drizzle row (incl.
        // password), not the GraphQL output shape. Path is relative to the
        // generated file (src/generated/graphql.ts).
        mappers: { User: "../db/schema#UserRow" },
        // contextType will be wired here once the context module lands, e.g.
        //   contextType: "../context#Context"
      },
    },
  },
};

export default config;
