import { describe, expect, it } from 'vitest'
import { normalizePublicBrand } from '../src/lib/public/site-content'

describe('public SEO brand normalization', () => {
  it('does not duplicate Agadir Bay in localized sentences', () => {
    expect(normalizePublicBrand('Peri Peri Grill à Agadir Bay : poulet grillé.')).toBe(
      'Peri Peri Grill à Agadir Bay : poulet grillé.',
    )
    expect(normalizePublicBrand("Explore Peri Peri Grill's Agadir Bay menu.")).toBe(
      "Explore Peri Peri Grill's Agadir Bay menu.",
    )
    expect(normalizePublicBrand('Peri Peri Grill in Agadir Bay: fresh chicken.')).toBe(
      'Peri Peri Grill in Agadir Bay: fresh chicken.',
    )
  })

  it('canonicalizes standalone and legacy brand variants', () => {
    expect(normalizePublicBrand('Peri Peri Grill - Agadir Bay — Our Menu')).toBe(
      'Peri Peri Grill - Agadir Bay — Our Menu',
    )
    expect(normalizePublicBrand('Peri Peri Grill Agadir Bay — Our Menu')).toBe(
      'Peri Peri Grill - Agadir Bay — Our Menu',
    )
    expect(normalizePublicBrand('Africcana Peri Peri Grill — Our Menu')).toBe(
      'Peri Peri Grill - Agadir Bay — Our Menu',
    )
  })
})
