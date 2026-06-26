import { describe, expect, test } from 'bun:test'
import { parseEnv } from '../src/env'

const VALID = {
  DATABASE_URL: 'postgres://localhost:5432/db',
  JWT_SECRET: 'x'.repeat(32),
  PORT: '4000',
  NODE_ENV: 'test',
}

describe('env validation', () => {
  test('accepts a valid environment and coerces PORT to a number', () => {
    const env = parseEnv(VALID)
    expect(env.PORT).toBe(4000)
    expect(typeof env.PORT).toBe('number')
  })

  test('defaults PORT and NODE_ENV when absent', () => {
    const { PORT, NODE_ENV, ...rest } = VALID
    const env = parseEnv(rest)
    expect(env.PORT).toBe(4000)
    expect(env.NODE_ENV).toBe('development')
  })

  test('rejects a JWT_SECRET shorter than 32 characters', () => {
    expect(() => parseEnv({ ...VALID, JWT_SECRET: 'too-short' })).toThrow(/JWT_SECRET/)
  })

  test('rejects a missing DATABASE_URL', () => {
    const { DATABASE_URL, ...rest } = VALID
    expect(() => parseEnv(rest)).toThrow(/DATABASE_URL/)
  })

  test('rejects a non-numeric PORT', () => {
    expect(() => parseEnv({ ...VALID, PORT: 'abc' })).toThrow(/PORT/)
  })

  test('rejects an unknown NODE_ENV', () => {
    expect(() => parseEnv({ ...VALID, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/)
  })
})
