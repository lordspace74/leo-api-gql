import { beforeEach, describe, expect, test } from 'bun:test'
import { signAccessToken } from '@/auth/token'
import { createContext } from '@/context'
import { exec, resetDb, seedUser } from './helpers'

const REGISTER = `mutation($i: CreateUserInput!) {
  register(input: $i) {
    __typename
    ... on AuthPayload { accessToken user { id email role } }
    ... on EmailAlreadyExistsError { email }
    ... on ValidationError { field }
  }
}`

const LOGIN = `mutation($e: String!, $p: String!) {
  login(email: $e, password: $p) {
    __typename
    ... on AuthPayload { accessToken }
  }
}`

const ME = `{ me { id email } }`

describe('register', () => {
  beforeEach(resetDb)

  test('creates a user, returns a token, and defaults to USER', async () => {
    const r = await exec(REGISTER, {
      variables: { i: { name: 'Alice', email: 'alice@example.com', password: 'password1' } },
    })
    expect(r.errors).toBeUndefined()
    expect(r.data.register.__typename).toBe('AuthPayload')
    expect(r.data.register.user.role).toBe('USER')
    expect(typeof r.data.register.accessToken).toBe('string')
  })

  test('honours an explicit ADMIN role', async () => {
    const r = await exec(REGISTER, {
      variables: {
        i: { name: 'Root', email: 'root@example.com', password: 'password1', role: 'ADMIN' },
      },
    })
    expect(r.data.register.user.role).toBe('ADMIN')
  })

  test('rejects a duplicate email -> EmailAlreadyExistsError', async () => {
    await seedUser({ email: 'dupe@example.com' })
    const r = await exec(REGISTER, {
      variables: { i: { name: 'X', email: 'dupe@example.com', password: 'password1' } },
    })
    expect(r.data.register.__typename).toBe('EmailAlreadyExistsError')
    expect(r.data.register.email).toBe('dupe@example.com')
  })

  test('rejects invalid input -> ValidationError with a field', async () => {
    const r = await exec(REGISTER, {
      variables: { i: { name: 'X', email: 'not-an-email', password: 'short' } },
    })
    expect(r.data.register.__typename).toBe('ValidationError')
    expect(r.data.register.field).toBeTruthy()
  })

  test('treats emails case-insensitively -> EmailAlreadyExistsError', async () => {
    await exec(REGISTER, {
      variables: { i: { name: 'A', email: 'Alice@Example.com', password: 'password1' } },
    })
    const dup = await exec(REGISTER, {
      variables: { i: { name: 'B', email: 'alice@example.com', password: 'password1' } },
    })
    expect(dup.data.register.__typename).toBe('EmailAlreadyExistsError')
  })
})

describe('login', () => {
  beforeEach(resetDb)

  test('succeeds with correct credentials', async () => {
    await seedUser({ email: 'bob@example.com', password: 'password1' })
    const r = await exec(LOGIN, { variables: { e: 'bob@example.com', p: 'password1' } })
    expect(r.data.login.__typename).toBe('AuthPayload')
  })

  test('wrong password -> InvalidCredentialsError', async () => {
    await seedUser({ email: 'bob@example.com', password: 'password1' })
    const r = await exec(LOGIN, { variables: { e: 'bob@example.com', p: 'wrong' } })
    expect(r.data.login.__typename).toBe('InvalidCredentialsError')
  })

  test('unknown email -> InvalidCredentialsError (no user enumeration)', async () => {
    const r = await exec(LOGIN, { variables: { e: 'ghost@example.com', p: 'whatever' } })
    expect(r.data.login.__typename).toBe('InvalidCredentialsError')
  })

  test('is case-insensitive on email', async () => {
    await seedUser({ email: 'bob@example.com', password: 'password1' })
    const r = await exec(LOGIN, { variables: { e: 'BOB@Example.com', p: 'password1' } })
    expect(r.data.login.__typename).toBe('AuthPayload')
  })
})

describe('me + context auth', () => {
  beforeEach(resetDb)

  test('anonymous -> me is null with no error', async () => {
    const r = await exec(ME)
    expect(r.errors).toBeUndefined()
    expect(r.data.me).toBeNull()
  })

  test('authenticated -> returns own record', async () => {
    const u = await seedUser({ email: 'me@example.com' })
    const r = await exec(ME, { as: u })
    expect(r.data.me.email).toBe('me@example.com')
  })

  test('serializes DateTime fields as ISO-8601 strings', async () => {
    const u = await seedUser({ email: 'ts@example.com' })
    const r = await exec(`{ me { createdAt updatedAt } }`, { as: u })
    const { createdAt, updatedAt } = r.data.me
    expect(typeof createdAt).toBe('string')
    expect(createdAt).toBe(new Date(createdAt).toISOString())
    expect(typeof updatedAt).toBe('string')
  })

  test('createContext: missing token -> anonymous', async () => {
    const ctx = await createContext({ request: new Request('http://test') })
    expect(ctx.currentUser).toBeNull()
  })

  test('createContext: valid token -> loads the user', async () => {
    const u = await seedUser({ email: 'tok@example.com' })
    const token = await signAccessToken(u)
    const ctx = await createContext({
      request: new Request('http://test', { headers: { authorization: `Bearer ${token}` } }),
    })
    expect(ctx.currentUser?.email).toBe('tok@example.com')
  })

  test('createContext: invalid token -> throws UNAUTHENTICATED', async () => {
    let code: unknown
    try {
      await createContext({
        request: new Request('http://test', { headers: { authorization: 'Bearer garbage' } }),
      })
    } catch (error) {
      code = (error as { extensions?: { code?: string } }).extensions?.code
    }
    expect(code).toBe('UNAUTHENTICATED')
  })

  test('createContext: valid token but deleted user -> throws UNAUTHENTICATED', async () => {
    const u = await seedUser({ email: 'gone@example.com' })
    const token = await signAccessToken(u)
    await resetDb() // delete the user the token refers to
    let code: unknown
    try {
      await createContext({
        request: new Request('http://test', { headers: { authorization: `Bearer ${token}` } }),
      })
    } catch (error) {
      code = (error as { extensions?: { code?: string } }).extensions?.code
    }
    expect(code).toBe('UNAUTHENTICATED')
  })
})
