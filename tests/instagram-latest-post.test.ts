import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchLatestPost, fetchProfileEmbed } from '../src/instagram-profile'
import type { Env } from '../src/types'

const AVATAR = 'https://scontent.cdninstagram.com/v/avatar.jpg?stp=dst-jpg_s150x150_tt6'

interface FixturePost {
  shortcode: string
  takenAt?: number
  pinned?: boolean
}

/** Mirrors the real embed: profile fields plus one shortcode_media node per post. */
function embedHtml(posts: FixturePost[]): string {
  const nodes = posts
    .map((post) => {
      const fields = [
        `"__typename":"GraphImage"`,
        `"id":"1${post.shortcode.length}234"`,
        `"shortcode":"${post.shortcode}"`,
        `"is_video":false`,
        post.takenAt ? `"taken_at_timestamp":${post.takenAt}` : '',
        `"pinned_for_users":${post.pinned ? '[{"id":"1"}]' : '[]'}`,
      ]
        .filter(Boolean)
        .join(',')
      return `{"shortcode_media":{${fields}}}`
    })
    .join(',')
  return [
    '<html><script type="application/json">',
    `{`,
    `"username":"natgeo","full_name":"National Geographic","followers_count":280000000,`,
    `"profile_pic_url":"${AVATAR.replace(/\//g, '\\/')}",`,
    `"graphql_media":[${nodes}]`,
    `}`,
    '</script></html>',
  ].join('')
}

function stubEmbed(html: string) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(html, { status: 200 })))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchProfileEmbed timeline fields', () => {
  it('keeps timestamps and pinned flags aligned with the shortcodes', async () => {
    stubEmbed(
      embedHtml([
        { shortcode: 'PINNED1', takenAt: 100, pinned: true },
        { shortcode: 'NEWEST1', takenAt: 300 },
        { shortcode: 'OLDER11', takenAt: 200 },
      ]),
    )
    const info = await fetchProfileEmbed('natgeo')

    expect(info.recentShortcodes).toEqual(['PINNED1', 'NEWEST1', 'OLDER11'])
    expect(info.recentTakenAts).toEqual([100, 300, 200])
    expect(info.recentPinned).toEqual([true, false, false])
  })
})

describe('fetchLatestPost', () => {
  it('picks the newest post by timestamp, not the pinned post leading the grid', async () => {
    stubEmbed(
      embedHtml([
        { shortcode: 'PINNED1', takenAt: 100, pinned: true },
        { shortcode: 'NEWEST1', takenAt: 300 },
        { shortcode: 'OLDER11', takenAt: 200 },
      ]),
    )
    const latest = await fetchLatestPost('natgeo', {} as Env)

    expect(latest.shortcode).toBe('NEWEST1')
    expect(latest.url).toBe('https://www.instagram.com/p/NEWEST1/')
    expect(latest.takenAt).toBe(300)
    expect(latest.guessed).toBe(false)
  })

  it('skips pinned posts when no source carries timestamps', async () => {
    stubEmbed(embedHtml([{ shortcode: 'PINNED1', pinned: true }, { shortcode: 'FIRST11' }]))
    const latest = await fetchLatestPost('natgeo', {} as Env)

    expect(latest.shortcode).toBe('FIRST11')
    expect(latest.guessed).toBe(true)
  })

  it('falls back to grid order when nothing is pinned and nothing is dated', async () => {
    stubEmbed(embedHtml([{ shortcode: 'FIRST11' }, { shortcode: 'SECOND1' }]))
    const latest = await fetchLatestPost('natgeo', {} as Env)

    expect(latest.shortcode).toBe('FIRST11')
    expect(latest.guessed).toBe(true)
  })

  it('fails when no recent post is visible', async () => {
    stubEmbed(
      `<html>"username":"natgeo","profile_pic_url":"${AVATAR.replace(/\//g, '\\/')}"</html>`,
    )
    await expect(fetchLatestPost('natgeo', {} as Env)).rejects.toThrow(/No recent posts/)
  })
})
