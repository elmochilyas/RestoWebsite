import { describe, expect, it } from 'vitest'
import type { PublishedSite } from '../src/lib/contracts/schemas'
import { mapReviews } from '../src/lib/public/site-content'

function review(id: string, locale: string, isVerified: boolean, sortOrder = 1) {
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
    sortOrder,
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

  it('prefers verified localized rows and falls back to verified translated originals', () => {
    const shown = mapReviews(snapshot([
      review('en-verified', 'en', true),
      review('fr-verified', 'fr', true),
      review('fr-unverified', 'fr', false),
    ]), 'fr')
    expect(shown.map((item) => item.id)).toEqual(['fr-verified'])
    expect(shown[0]).toMatchObject({
      id: 'fr-verified',
      translated: true,
    })

    const fallback = mapReviews(snapshot([
      review('mel-dim', 'fr', true),
      review('karima-abouhay', 'fr', true),
      review('jamal-jamal', 'fr', true),
      review('unverified', 'fr', false),
    ]), 'ar')
    expect(fallback).toHaveLength(3)
    expect(fallback.map((item) => item.id)).toEqual(['jamal-jamal', 'karima-abouhay', 'mel-dim'])
    expect(fallback.every((item) => item.translated)).toBe(true)
    expect(fallback.find((item) => item.id === 'mel-dim')?.quote).toContain('الدجاج لذيذ')

    const localized = mapReviews(snapshot([
      review('mel-dim', 'fr', true, 3),
      review('mel-dim-en', 'en', true, 3),
      review('karima-abouhay', 'fr', true, 2),
      review('jamal-jamal', 'fr', true, 1),
    ]), 'en')
    expect(localized.map((item) => item.id)).toEqual(['jamal-jamal', 'karima-abouhay', 'mel-dim'])
    expect(localized.find((item) => item.id === 'mel-dim')?.quote).toBe('Avis mel-dim-en')
  })

  it('does not fall back from an unverified source review', () => {
    expect(mapReviews(snapshot([review('mel-dim', 'fr', false)]), 'en')).toEqual([])
  })
})
