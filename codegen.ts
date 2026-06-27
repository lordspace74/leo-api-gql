import type { CodegenConfig } from '@graphql-codegen/cli'

const config: CodegenConfig = {
  // All module SDL slices, excluding our own generated output (else it would be
  // re-read as input and clash with the module definitions).
  schema: ['./src/**/*.graphql', '!./src/generated/**'],
  generates: {
    // The complete, assembled schema as a single SDL artifact (for diffing and
    // external tooling). `includeDirectives` keeps @auth usages, which a plain
    // printSchema would drop. Note: `#` comments from the modules are not
    // preserved — the module SDLs remain the documented source.
    './src/generated/schema.generated.graphql': {
      plugins: ['schema-ast'],
      config: { includeDirectives: true },
    },
    './src/generated/graphql.generated.ts': {
      plugins: ['typescript', 'typescript-resolvers'],
      config: {
        // Resolvers produce/consume `Date` for the DateTime scalar.
        scalars: { DateTime: 'Date' },
        // tsconfig uses verbatimModuleSyntax -> emit `import type`.
        useTypeImports: true,
        // Avoids `any` for unresolved index signatures.
        useIndexSignature: true,
        // Resolver `parent` for User is the persisted Drizzle row (incl.
        // password), not the GraphQL output shape. Path is relative to the
        // generated file (src/generated/graphql.generated.ts).
        mappers: { User: '../db/schema#UserRow' },
        // Every resolver's `ctx` is the per-request Context (db + currentUser).
        contextType: '../context#Context',
      },
    },
  },
}

export default config
