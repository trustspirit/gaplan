import { describe, it, expect } from 'vitest'
import { DEFAULT_DECIDE_META, decideLinkMeta, decidePathParams, withDecideMeta } from './decideLinkMeta'

const HTML = `<head><title>GA Plan</title>
<meta property="og:title" content="GA Plan" />
<meta property="og:description" content="지역 칠십인 일정" />
<meta property="og:url" content="https://gaplan-fccfe.web.app" /></head>`

describe('decideLinkMeta', () => {
  it('names the request in the preview', () => {
    expect(decideLinkMeta({ title: '2027년 1분기 와드 방문', seventyName: '김칠십' })).toEqual({
      title: '방문 확정 · 2027년 1분기 와드 방문',
      description: '김칠십 장로님, 일요일마다 방문할 와드를 확정해 주세요.',
    })
    expect(decideLinkMeta({ title: 'Q1', seventyName: 'Kim' }, 'en').title).toBe('Confirm visits · Q1')
  })

  it('falls back to the generic preview without a matching request', () => {
    expect(decideLinkMeta(null)).toBe(DEFAULT_DECIDE_META)
  })
})

describe('withDecideMeta', () => {
  it('replaces title and og tags, escaping what a person typed', () => {
    const out = withDecideMeta(HTML, { title: '방문 "확정" <b>$&</b>', description: 'd & e' }, 'https://x/recommend/decide/r1/t')
    expect(out).toContain('<title>방문 &quot;확정&quot; &lt;b&gt;$&amp;&lt;/b&gt;</title>')
    expect(out).toContain('<meta property="og:title" content="방문 &quot;확정&quot; &lt;b&gt;$&amp;&lt;/b&gt;" />')
    expect(out).toContain('<meta property="og:description" content="d &amp; e" />')
    expect(out).toContain('<meta property="og:url" content="https://x/recommend/decide/r1/t" />')
    expect(out).not.toContain('GA Plan')
  })
})

describe('decidePathParams', () => {
  it('reads only the seventy confirm path', () => {
    expect(decidePathParams('/recommend/decide/r1/abc')).toEqual({ requestId: 'r1', token: 'abc' })
    expect(decidePathParams('/recommend/r1/abc')).toBeNull()
    expect(decidePathParams('/recommend/decide/r1/%E0%A4%A')).toBeNull()
  })
})
