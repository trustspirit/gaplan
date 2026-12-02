import { describe, expect, it } from 'vitest'
import { recommendParams, seventyDecideParams } from './params'

describe('recommendParams', () => {
  it('reads the request id and token', () => {
    expect(recommendParams('/recommend/r1/abc123')).toEqual({ requestId: 'r1', token: 'abc123' })
    expect(recommendParams('/recommend/r1/abc123/')).toEqual({ requestId: 'r1', token: 'abc123' })
  })

  it('returns nothing for other paths', () => {
    expect(recommendParams('/recommend/r1')).toEqual({})
    expect(recommendParams('/recommend/r1/t/extra')).toEqual({})
    expect(recommendParams('/plans')).toEqual({})
  })
})

describe('seventyDecideParams', () => {
  it('reads the seventy confirm link', () => {
    expect(seventyDecideParams('/recommend/decide/r1/abc123')).toEqual({ requestId: 'r1', token: 'abc123' })
    expect(seventyDecideParams('/recommend/decide/r1/abc123/')).toEqual({ requestId: 'r1', token: 'abc123' })
  })

  it('is null for a president link or other paths — a president link never opens the confirm page', () => {
    expect(seventyDecideParams('/recommend/r1/abc123')).toBeNull()
    expect(seventyDecideParams('/recommend/decide/r1')).toBeNull()
    expect(seventyDecideParams('/plans')).toBeNull()
  })
})

describe('malformed links', () => {
  it('does not throw on broken percent-encoding — the page says the link is invalid instead of going blank', () => {
    expect(recommendParams('/recommend/r1/%E0%A4%A')).toEqual({})
    expect(seventyDecideParams('/recommend/decide/r1/%E0%A4%A')).toEqual({ requestId: 'r1', token: '' })
  })
})
