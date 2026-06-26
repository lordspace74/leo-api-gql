import { beforeEach, describe, expect, test } from 'bun:test'
import { exec, resetDb, seedUser } from './helpers'

const ZERO_UUID = '00000000-0000-0000-0000-000000000000'

describe('queries: role gating', () => {
  beforeEach(resetDb)

  const USERS = `query($first: Int, $after: String) {
    users(first: $first, after: $after) {
      totalCount
      edges { cursor node { id email } }
      pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
    }
  }`
  const USER = `query($id: ID!) { user(id: $id) { id email } }`

  test('users: anonymous -> UNAUTHENTICATED', async () => {
    const r = await exec(USERS)
    expect(r.errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED')
  })

  test('users: USER -> FORBIDDEN', async () => {
    const u = await seedUser({ role: 'USER' })
    const r = await exec(USERS, { as: u })
    expect(r.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
  })

  test('users: ADMIN -> connection with all users', async () => {
    const admin = await seedUser({ role: 'ADMIN' })
    await seedUser()
    const r = await exec(USERS, { as: admin })
    expect(r.data.users.totalCount).toBe(2)
    expect(r.data.users.edges).toHaveLength(2)
    expect(r.data.users.pageInfo.hasNextPage).toBe(false)
  })

  test('user(id): ADMIN -> record, USER -> FORBIDDEN', async () => {
    const admin = await seedUser({ role: 'ADMIN' })
    const target = await seedUser({ email: 'target@example.com' })

    const ok = await exec(USER, { as: admin, variables: { id: target.id } })
    expect(ok.data.user.email).toBe('target@example.com')

    const forbidden = await exec(USER, { as: target, variables: { id: target.id } })
    expect(forbidden.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
  })

  test('user(id): ADMIN, unknown id -> null', async () => {
    const admin = await seedUser({ role: 'ADMIN' })
    const r = await exec(USER, { as: admin, variables: { id: ZERO_UUID } })
    expect(r.data.user).toBeNull()
  })

  test('user(id): malformed id -> null, not a DB error', async () => {
    const admin = await seedUser({ role: 'ADMIN' })
    const r = await exec(USER, { as: admin, variables: { id: 'not-a-uuid' } })
    expect(r.errors).toBeUndefined()
    expect(r.data.user).toBeNull()
  })
})

describe('users: pagination', () => {
  beforeEach(resetDb)

  const PAGE = `query($first: Int, $after: String) {
    users(first: $first, after: $after) {
      totalCount
      edges { cursor node { id } }
      pageInfo { hasNextPage hasPreviousPage endCursor }
    }
  }`

  test('walks every user via first/after with no overlap', async () => {
    const admin = await seedUser({ role: 'ADMIN' })
    await seedUser()
    await seedUser()

    const p1 = await exec(PAGE, { as: admin, variables: { first: 2 } })
    expect(p1.data.users.totalCount).toBe(3)
    expect(p1.data.users.edges).toHaveLength(2)
    expect(p1.data.users.pageInfo.hasNextPage).toBe(true)
    expect(p1.data.users.pageInfo.hasPreviousPage).toBe(false)

    const p2 = await exec(PAGE, {
      as: admin,
      variables: { first: 2, after: p1.data.users.pageInfo.endCursor },
    })
    expect(p2.data.users.edges).toHaveLength(1)
    expect(p2.data.users.pageInfo.hasNextPage).toBe(false)
    expect(p2.data.users.pageInfo.hasPreviousPage).toBe(true)

    const idOf = (e: { node: { id: string } }) => e.node.id
    const ids = [...p1.data.users.edges.map(idOf), ...p2.data.users.edges.map(idOf)]
    expect(new Set(ids).size).toBe(3) // all distinct -> no overlap, full coverage
  })

  test('rejects first < 1 -> BAD_USER_INPUT', async () => {
    const admin = await seedUser({ role: 'ADMIN' })
    const r = await exec(PAGE, { as: admin, variables: { first: 0 } })
    expect(r.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
  })

  test('rejects an invalid cursor -> BAD_USER_INPUT', async () => {
    const admin = await seedUser({ role: 'ADMIN' })
    const r = await exec(PAGE, { as: admin, variables: { after: 'not-a-valid-cursor' } })
    expect(r.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
  })
})

describe('updateMe', () => {
  beforeEach(resetDb)

  const UPDATE_ME = `mutation($i: UpdateMeInput!) {
    updateMe(input: $i) {
      __typename
      ... on User { name email }
      ... on EmailAlreadyExistsError { email }
      ... on ValidationError { field }
    }
  }`

  test('updates own details', async () => {
    const u = await seedUser({ name: 'Old' })
    const r = await exec(UPDATE_ME, { as: u, variables: { i: { name: 'New' } } })
    expect(r.data.updateMe).toMatchObject({ __typename: 'User', name: 'New' })
  })

  test('anonymous -> UNAUTHENTICATED', async () => {
    const r = await exec(UPDATE_ME, { variables: { i: { name: 'x' } } })
    expect(r.errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED')
  })

  test('email taken by another -> EmailAlreadyExistsError', async () => {
    await seedUser({ email: 'taken@example.com' })
    const me = await seedUser({ email: 'mine@example.com' })
    const r = await exec(UPDATE_ME, { as: me, variables: { i: { email: 'taken@example.com' } } })
    expect(r.data.updateMe.__typename).toBe('EmailAlreadyExistsError')
  })

  test('invalid email -> ValidationError', async () => {
    const me = await seedUser()
    const r = await exec(UPDATE_ME, { as: me, variables: { i: { email: 'nope' } } })
    expect(r.data.updateMe.__typename).toBe('ValidationError')
  })

  test('cannot change own role: `role` is not part of UpdateMeInput', async () => {
    const me = await seedUser({ role: 'USER' })
    const r = await exec(`mutation { updateMe(input: { role: ADMIN }) { __typename } }`, {
      as: me,
    })
    // Rejected at schema validation — the field doesn't exist on the input.
    expect(r.errors?.length).toBeGreaterThan(0)
  })
})

describe('updateUser (admin)', () => {
  beforeEach(resetDb)

  const UPDATE_USER = `mutation($id: ID!, $i: UpdateUserInput!) {
    updateUser(id: $id, input: $i) {
      __typename
      ... on User { role email }
      ... on UserNotFoundError { id }
    }
  }`

  test("admin updates another user's role", async () => {
    const admin = await seedUser({ role: 'ADMIN' })
    const target = await seedUser({ role: 'USER' })
    const r = await exec(UPDATE_USER, {
      as: admin,
      variables: { id: target.id, i: { role: 'ADMIN' } },
    })
    expect(r.data.updateUser).toMatchObject({ __typename: 'User', role: 'ADMIN' })
  })

  test('unknown id -> UserNotFoundError', async () => {
    const admin = await seedUser({ role: 'ADMIN' })
    const r = await exec(UPDATE_USER, {
      as: admin,
      variables: { id: ZERO_UUID, i: { name: 'Ghost' } },
    })
    expect(r.data.updateUser.__typename).toBe('UserNotFoundError')
  })

  test('non-admin -> FORBIDDEN', async () => {
    const user = await seedUser({ role: 'USER' })
    const target = await seedUser()
    const r = await exec(UPDATE_USER, { as: user, variables: { id: target.id, i: { name: 'x' } } })
    expect(r.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
  })
})

describe('deleteUser (admin)', () => {
  beforeEach(resetDb)

  const DELETE = `mutation($id: ID!) {
    deleteUser(id: $id) {
      __typename
      ... on DeleteUserSuccess { deletedUser { id email } }
      ... on UserNotFoundError { id }
      ... on CannotDeleteSelfError { code }
    }
  }`

  test('admin deletes another user and gets the snapshot back', async () => {
    const admin = await seedUser({ role: 'ADMIN' })
    const target = await seedUser({ email: 'victim@example.com' })
    const r = await exec(DELETE, { as: admin, variables: { id: target.id } })
    expect(r.data.deleteUser.__typename).toBe('DeleteUserSuccess')
    expect(r.data.deleteUser.deletedUser.email).toBe('victim@example.com')
  })

  test('cannot delete self -> CannotDeleteSelfError', async () => {
    const admin = await seedUser({ role: 'ADMIN' })
    const r = await exec(DELETE, { as: admin, variables: { id: admin.id } })
    expect(r.data.deleteUser.__typename).toBe('CannotDeleteSelfError')
  })

  test('unknown id -> UserNotFoundError', async () => {
    const admin = await seedUser({ role: 'ADMIN' })
    const r = await exec(DELETE, { as: admin, variables: { id: ZERO_UUID } })
    expect(r.data.deleteUser.__typename).toBe('UserNotFoundError')
  })

  test('malformed id -> UserNotFoundError, not a DB error', async () => {
    const admin = await seedUser({ role: 'ADMIN' })
    const r = await exec(DELETE, { as: admin, variables: { id: 'not-a-uuid' } })
    expect(r.errors).toBeUndefined()
    expect(r.data.deleteUser.__typename).toBe('UserNotFoundError')
  })

  test('non-admin -> FORBIDDEN', async () => {
    const user = await seedUser({ role: 'USER' })
    const target = await seedUser()
    const r = await exec(DELETE, { as: user, variables: { id: target.id } })
    expect(r.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
  })
})
