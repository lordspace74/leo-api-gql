import { GraphQLError } from 'graphql'

/** A keyset cursor over the (createdAt, id) ordering shared by paginated lists. */
export interface Cursor {
  createdAt: Date
  id: string
}

/** Opaque, base64url cursor encoding the keyset (createdAt, id). */
export function encodeCursor(row: Cursor): string {
  return Buffer.from(`${row.createdAt.toISOString()}|${row.id}`).toString('base64url')
}

export function decodeCursor(cursor: string): Cursor {
  const decoded = Buffer.from(cursor, 'base64url').toString('utf8')
  const sep = decoded.lastIndexOf('|')
  const createdAt = new Date(decoded.slice(0, sep))
  const id = decoded.slice(sep + 1)
  if (sep === -1 || Number.isNaN(createdAt.getTime()) || !id) {
    throw new GraphQLError(`Invalid cursor: ${cursor}`, {
      extensions: { code: 'BAD_USER_INPUT' },
    })
  }
  return { createdAt, id }
}
