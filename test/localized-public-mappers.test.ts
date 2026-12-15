import { describe, expect, it } from 'vitest'
import type { PublishedSite } from '../src/lib/contracts/schemas'
import { resolveImage } from '../src/lib/public/menu-catalog'
import { mapRestaurant } from '../src/lib/public/site-content'

describe('localized public mappers', () => {
  it('takes service labels from the requested restaurant block', () => {
    const snapshot = {
      restaurant: {
        phoneNormalized: '+212609470316',
        links: [],
        openingHours: [],
        specialHours: [],
        services: [{ id: 'service-dine-in', label: 'Sur place' }],
        verifiedFacts: [],
        locationName: 'Agadir Bay',
        city: 'Agadir',
        tagline: 'Tagline',
        address: 'Address',
      },
      contentBlocks: [
        {
          pageId: 'home',
          blockKey: 'restaurant',
          locale: 'en',
          data: { services: [{ id: 'dine-in', label: 'Dine-in' }, { id: 'delivery', label: 'Delivery' }] },
        },
      ],
    } as unknown as PublishedSite

    expect(mapRestaurant(snapshot, 'en').services).toEqual([
      { id: 'dine-in', label: 'Dine-in' },
      { id: 'delivery', label: 'Delivery' },
    ])
  })

  it('prefers a reviewed localized media alt over the French fallback', () => {
    const result = resolveImage({
      id: 'media-dish-chicken-rice',
      kind: 'image',
      publicKey: '',
      placeholderKey: '/media/placeholder.svg',
      altText: 'Poulet grillé avec du riz et une salade',
      altTexts: {
        fr: 'Poulet grillé avec du riz et une salade',
        en: 'Grilled chicken with rice and salad',
        ar: 'دجاج مشوي مع الأرز والسلطة',
      },
      verificationStatus: 'verified',
      width: null,
      height: null,
      durationMs: null,
      mimeType: 'image/webp',
      byteSize: 0,
      provenance: 'temporary-placeholder',
      cropPreset: 'original',
      posterKey: null,
      variants: [],
    }, 'en', 'fr')

    expect(result.imageAlt).toBe('Grilled chicken with rice and salad')
  })

  it('uses a localized item label when an older uploaded asset has no locale alt row', () => {
    const result = resolveImage({
      id: 'media-uploaded-dish',
      kind: 'image',
      publicKey: '/media/uploaded-dish.webp',
      placeholderKey: '/media/placeholder.svg',
      altText: 'Duo Grilled Chicken Platter 1000x1000',
      altTexts: { fr: 'Duo Grilled Chicken Platter 1000x1000' },
      verificationStatus: 'verified',
      width: 1280,
      height: 960,
      durationMs: null,
      mimeType: 'image/webp',
      byteSize: 1,
      provenance: 'restaurant-photo-owner-confirmed',
      cropPreset: 'original',
      posterKey: null,
      variants: [],
    }, 'ar', 'fr', 'ديو')

    expect(result.imageAlt).toBe('ديو')
  })
})
