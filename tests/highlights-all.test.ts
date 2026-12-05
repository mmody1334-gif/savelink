import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/instagram-stories', async (orig) => ({
  ...(await orig<typeof import('../src/instagram-stories')>()),
  fetchHighlightItems: vi.fn(async (id: string) => {
    if (id === 'h2') throw new Error('rate limited')
    return { items: [] }
  }),
}))

import { runHighlightsStep } from '../src/telegram/webhook'

function memStore() {
  const m = new Map<string, string>()
  return {
    get: async (k: string) => m.get(k) ?? null,
    put: async (k: string, v: string) => void m.set(k, v),
    delete: async (k: string) => void m.delete(k),
    incr: async (k: string) => {
      const n = Number(m.get(k) ?? 0) + 1
      m.set(k, String(n))
      return n
    },
  }
}

describe('all highlights chain', () => {
  it('goes one highlight per step, names failures, finishes', async () => {
    vi.useFakeTimers()
    const store = memStore()
    const edits: string[] = []
    const tg: any = { safeEdit: async (_m: string, b: any) => void edits.push(b.text), call: async () => ({}) }
    const highlights = [
      { id: 'h1', title: 'One', count: 3 },
      { id: 'h2', title: 'Two', count: 3 },
      { id: 'h3', title: 'Three', count: 3 },
    ]
    await store.put('m:k1abc', JSON.stringify({ highlights, hlAll: { next: 0, sent: 0, failed: [], lastAt: 0 }, profile: { username: 'u' } }))
    await store.put('hlj:k1abc', JSON.stringify({ chatId: 1, messageId: 2, lang: 'en' }))
    for (let i = 0; i < 3; i += 1) {
      const p = runHighlightsStep(tg, {} as any, store as any, '', 'k1abc')
      await vi.advanceTimersByTimeAsync(6000)
      await p
    }
    vi.useRealTimers()
    expect(edits.length).toBe(3)
    expect(edits[0]).toContain('1 of 3')
    expect(edits[2]).toContain('«Two»')
    expect(edits[2]).toContain('rate limited')
    expect(await store.get('hlj:k1abc')).toBeNull()
  })
})
