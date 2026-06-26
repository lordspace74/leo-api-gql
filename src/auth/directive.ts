import { getDirective, MapperKind, mapSchema } from "@graphql-tools/utils";
import { defaultFieldResolver, GraphQLError, type GraphQLSchema } from "graphql";
import type { Context } from "../context";
import type { Role } from "../db/schema";

const ROLE_RANK: Record<Role, number> = { USER: 1, ADMIN: 2 };

/** Minimum-role semantics: ADMIN satisfies USER, but not vice versa. */
function satisfiesRole(userRole: Role, required: Role): boolean {
  return ROLE_RANK[userRole] >= ROLE_RANK[required];
}

function unauthenticated(): GraphQLError {
  return new GraphQLError("Authentication required", {
    extensions: { code: "UNAUTHENTICATED" },
  });
}

function forbidden(required: Role): GraphQLError {
  return new GraphQLError(`Forbidden: requires ${required} role`, {
    extensions: { code: "FORBIDDEN" },
  });
}

/**
 * Wraps fields carrying @auth(requires: Role) (directly or via their object
 * type) with a role check that runs before the real resolver. Throws
 * UNAUTHENTICATED / FORBIDDEN; it never returns data. HTTP stays 200 — clients
 * branch on extensions.code.
 */
export function authDirectiveTransformer(
  schema: GraphQLSchema,
  directiveName = "auth",
): GraphQLSchema {
  // Object-level @auth applies to every field of the type.
  const typeRequirements: Record<string, Role> = {};

  return mapSchema(schema, {
    [MapperKind.TYPE]: (type) => {
      const directive = getDirective(schema, type, directiveName)?.[0];
      if (directive) {
        typeRequirements[type.name] = directive.requires as Role;
      }
      return undefined;
    },
    [MapperKind.OBJECT_FIELD]: (fieldConfig, _fieldName, typeName) => {
      const fieldDirective = getDirective(schema, fieldConfig, directiveName)?.[0];
      const required = (fieldDirective?.requires as Role) ?? typeRequirements[typeName];
      if (!required) {
        return fieldConfig;
      }

      const { resolve = defaultFieldResolver } = fieldConfig;
      fieldConfig.resolve = (source, args, context: Context, info) => {
        const user = context.currentUser;
        if (!user) {
          throw unauthenticated();
        }
        if (!satisfiesRole(user.role, required)) {
          throw forbidden(required);
        }
        return resolve(source, args, context, info);
      };
      return fieldConfig;
    },
  });
}
