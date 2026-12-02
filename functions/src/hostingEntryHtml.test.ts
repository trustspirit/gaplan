import { describe, it, expect, beforeEach, vi } from 'vitest'
import { loadEntryHtml, resetEntryHtmlForTest } from './hostingEntryHtml'

beforeEach(() => resetEntryHtmlForTest())

describe('loadEntryHtml', () => {
  it('fetches every time so a new release is picked up at once', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce('v1').mockResolvedValueOnce('v2')
    expect(await loadEntryHtml('/recommend.html', fetcher)).toBe('v1')
    expect(await loadEntryHtml('/recommend.html', fetcher)).toBe('v2')
  })

  it('retries once, then falls back to the last good copy', async () => {
    const ok = vi.fn().mockResolvedValue('v1')
    await loadEntryHtml('/recommend.html', ok)
    const flaky = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce('v2')
    expect(await loadEntryHtml('/recommend.html', flaky)).toBe('v2')
    const down = vi.fn().mockRejectedValue(new Error('down'))
    expect(await loadEntryHtml('/recommend.html', down)).toBe('v2')
    expect(down).toHaveBeenCalledTimes(2)
  })

  it('throws when nothing was ever fetched', async () => {
    await expect(loadEntryHtml('/public.html', vi.fn().mockRejectedValue(new Error('down')))).rejects.toThrow()
  })
})
