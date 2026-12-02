/**
 * Moroccan dirham amounts are stored only as integer minor units (centimes).
 * UI input must be a plain decimal string; floating-point values are never
 * accepted as the source of truth.
 */
export const MAD_MINOR_UNITS_PER_DIRHAM = 100

const MAD_AMOUNT_PATTERN = /^\d{1,7}(?:[.,]\d{1,2})?$/

export class MoneyParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MoneyParseError'
  }
}

export function parseMadToMinor(input: string): number {
  if (typeof input !== 'string' || !MAD_AMOUNT_PATTERN.test(input.trim())) {
    throw new MoneyParseError('Montant MAD invalide.')
  }

  const [dirhams, centimes = ''] = input.trim().replace(',', '.').split('.')
  const minor =
    Number(dirhams) * MAD_MINOR_UNITS_PER_DIRHAM +
    Number(centimes.padEnd(2, '0'))

  if (!Number.isSafeInteger(minor) || minor < 0) {
    throw new MoneyParseError('Montant MAD invalide.')
  }
  return minor
}

export function formatMadMinor(minor: number): string {
  if (!Number.isSafeInteger(minor) || minor < 0) {
    throw new MoneyParseError('Montant MAD invalide.')
  }
  const dirhams = Math.floor(minor / MAD_MINOR_UNITS_PER_DIRHAM)
  const centimes = minor % MAD_MINOR_UNITS_PER_DIRHAM
  return `${dirhams}.${String(centimes).padStart(2, '0')}`
}

/** Only for migrating trusted legacy integer MAD literals into minor units. */
export function migrateLegacyMadToMinor(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new MoneyParseError('Prix historique invalide.')
  }
  return value * MAD_MINOR_UNITS_PER_DIRHAM
}
