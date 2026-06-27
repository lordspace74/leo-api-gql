import { beforeEach, describe, expect, test } from 'bun:test'
import { verifyPassword } from '@/auth/password'
import { db } from '@/db/client'
import { UserService } from '@/modules/users/service'
import { resetDb } from './helpers'

const ZERO_UUID = '00000000-0000-0000-0000-000000000000'
const service = new UserService(db)

describe('UserService', () => {
  beforeEach(resetDb)

  test('create hashes the password and defaults role to USER', async () => {
    const user = await service.create({ name: 'A', email: 'a@example.com', password: 'password1' })
    expect(user.role).toBe('USER')
    expect(user.password).not.toBe('password1')
    expect(await verifyPassword('password1', user.password)).toBe(true)
  })

  test('create accepts an explicit role', async () => {
    const user = await service.create({
      name: 'A',
      email: 'admin@example.com',
      password: 'password1',
      role: 'ADMIN',
    })
    expect(user.role).toBe('ADMIN')
  })

  test('create normalizes email (trim + lowercase)', async () => {
    const user = await service.create({
      name: 'A',
      email: '  Mixed@CASE.com ',
      password: 'password1',
    })
    expect(user.email).toBe('mixed@case.com')
  })

  test('findById / findByEmail return the row or undefined', async () => {
    const created = await service.create({
      name: 'A',
      email: 'find@example.com',
      password: 'password1',
    })
    expect((await service.findById(created.id))?.email).toBe('find@example.com')
    expect((await service.findByEmail('find@example.com'))?.id).toBe(created.id)
    expect(await service.findById(ZERO_UUID)).toBeUndefined()
    expect(await service.findByEmail('nobody@example.com')).toBeUndefined()
  })

  test('findAll returns users ordered by creation time', async () => {
    await service.create({ name: '1', email: '1@example.com', password: 'password1' })
    await service.create({ name: '2', email: '2@example.com', password: 'password1' })
    const all = await service.findAll()
    expect(all).toHaveLength(2)
    const times = all.map((u) => u.createdAt.getTime())
    expect(times).toEqual([...times].sort((a, b) => a - b))
  })

  test('isEmailTakenByOther ignores the user themselves', async () => {
    const a = await service.create({ name: 'A', email: 'a@example.com', password: 'password1' })
    const b = await service.create({ name: 'B', email: 'b@example.com', password: 'password1' })
    expect(await service.isEmailTakenByOther('a@example.com', b.id)).toBe(true)
    expect(await service.isEmailTakenByOther('a@example.com', a.id)).toBe(false)
    expect(await service.isEmailTakenByOther('free@example.com', a.id)).toBe(false)
  })

  test('update applies partial changes and re-hashes a new password', async () => {
    const user = await service.create({
      name: 'Old',
      email: 'u@example.com',
      password: 'password1',
    })
    const updated = await service.update(
      user.id,
      { name: 'New', password: 'password2' },
      user.version,
    )
    expect(updated).toBeDefined()
    expect(updated?.name).toBe('New')
    expect(updated?.email).toBe('u@example.com') // untouched
    expect(updated?.version).toBe(user.version + 1) // bumped
    expect(await verifyPassword('password2', updated?.password ?? '')).toBe(true)
  })

  test('update with a stale version writes nothing and returns undefined', async () => {
    const user = await service.create({
      name: 'A',
      email: 'opt@example.com',
      password: 'password1',
    })
    const first = await service.update(user.id, { name: 'First' }, user.version)
    expect(first?.version).toBe(user.version + 1)

    const stale = await service.update(user.id, { name: 'Second' }, user.version) // reused old version
    expect(stale).toBeUndefined()

    const fresh = await service.findById(user.id)
    expect(fresh?.name).toBe('First') // the stale write did not apply
  })

  test('delete removes the row and returns the deleted snapshot', async () => {
    const user = await service.create({
      name: 'A',
      email: 'del@example.com',
      password: 'password1',
    })
    const deleted = await service.delete(user.id)
    expect(deleted.id).toBe(user.id)
    expect(await service.findById(user.id)).toBeUndefined()
  })
})
