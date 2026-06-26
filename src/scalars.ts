import { GraphQLScalarType, Kind } from "graphql";

function parse(value: unknown): Date {
  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date;
  }
  throw new TypeError(`Invalid DateTime: ${String(value)}`);
}

/** ISO-8601 date-time scalar. Resolvers produce/consume native `Date`. */
export const DateTimeScalar = new GraphQLScalarType<Date, string>({
  name: "DateTime",
  description: "An ISO-8601 encoded UTC date-time string.",
  serialize(value) {
    if (value instanceof Date) return value.toISOString();
    throw new TypeError(`DateTime cannot serialize a non-Date value: ${String(value)}`);
  },
  parseValue: parse,
  parseLiteral(ast) {
    if (ast.kind !== Kind.STRING) {
      throw new TypeError("DateTime must be a string");
    }
    return parse(ast.value);
  },
});
