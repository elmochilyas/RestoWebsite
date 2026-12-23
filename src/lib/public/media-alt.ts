const DISH_ALT_TEXT = [
  {
    pattern: /mega\s*feast|feast\s*platter/i,
    alt: 'Grand plateau de poulet braisé au feu avec frites, riz, pains frais et sauces péri-péri',
  },
  {
    pattern: /the\s*wrapster|wrapster/i,
    alt: 'Wrap de poulet braisé croustillant avec laitue iceberg et mayonnaise crémeuse',
  },
  {
    pattern: /chicken\s*and\s*rice|rice\s*bowl/i,
    alt: 'Morceaux de poulet grillé servis sur un lit de riz épicé',
  },
  {
    pattern: /flamin\s*wings|peri\s*wings/i,
    alt: 'Ailes de poulet grillées à la flamme, nappées de sauce péri-péri',
  },
  {
    pattern: /duo\s*grilled\s*chicken|grilled\s*chicken\s*platter/i,
    alt: 'Plateau Duo de poulet braisé aux épices péri-péri avec frites et sauces',
  },
] as const

export function verifiedDishAlt(value: string | null | undefined): string | null {
  if (!value) return null
  return DISH_ALT_TEXT.find(({ pattern }) => pattern.test(value))?.alt ?? null
}

/**
 * Strips raw asset filename dimensions (e.g. "Mega Feast Platter 1000x1000.webp")
 * when an uploaded image alt falls back to a filename-like label.
 */
export function cleanImageAlt(value: string | null | undefined): string {
  if (!value) return ''
  return value
    .replace(/\.(?:webp|png|jpe?g|avif)$/i, '')
    .replace(/\b\d{3,4}\s*[x×]\s*\d{3,4}\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}
