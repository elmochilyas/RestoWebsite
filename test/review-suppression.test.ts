import { describe, expect, it } from 'vitest'
import type { PublishedSite } from '../src/lib/contracts/schemas'
import { mapReviews } from '../src/lib/public/site-content'

function review(id: string, locale: string, isVerified: boolean) {
  return {
    id,
    locale,
    quote: `Avis ${id}`,
    rating: 5,
    reviewer: 'Client',
    source: 'Google',
    sourceUrl: 'https://maps.app.goo.gl/example',
    topic: 'Thème',
    authorLabel: 'Local Guide',
    isTranslated: true,
    isVerified,
    sortOrder: 1,
  }
}

function snapshot(reviews: ReturnType<typeof review>[]): PublishedSite {
  return { reviews } as unknown as PublishedSite
}

describe('public review suppression', () => {
  it('never falls back to unverified legacy excerpts', () => {
    expect(mapReviews(null, 'fr')).toEqual([])
    expect(mapReviews(snapshot([review('fr-unverified', 'fr', false)]), 'fr')).toEqual([])
  })

  it('shows verified reviews in the requested locale and falls back to verified originals', () => {
    const shown = mapReviews(snapshot([
      review('en-verified', 'en', true),
      review('fr-verified', 'fr', true),
      review('fr-unverified', 'fr', false),
    ]), 'fr')
    expect(shown.map((item) => item.id)).toEqual(['fr-verified'])
    expect(shown[0]).toMatchObject({
      id: 'fr-verified',
      translated: false,
    })

    const fallback = mapReviews(snapshot([review('fr-verified', 'fr', true)]), 'en')
    expect(fallback.map((item) => item.id)).toEqual(['fr-verified'])
  })
})
