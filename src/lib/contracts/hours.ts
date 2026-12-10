export const DAY_NAMES = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const

export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6

export interface OpeningPeriod {
  id: string
  dayOfWeek: DayOfWeek
  periodIndex: number
  opensMinute: number | null
  closesMinute: number | null
  closesNextDay: boolean
  isClosed: boolean
  isVerified: boolean
}

export class HoursValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HoursValidationError'
  }
}

export function parseClockTime(value: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim())
  if (!match) {
    throw new HoursValidationError('Format d’heure invalide.')
  }
  return Number(match[1]) * 60 + Number(match[2])
}

export function formatClockTime(minute: number): string {
  if (!Number.isInteger(minute) || minute < 0 || minute > 1439) {
    throw new HoursValidationError('Minute invalide.')
  }
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
}

export function validateOpeningPeriod(period: OpeningPeriod): void {
  if (!Number.isInteger(period.dayOfWeek) || period.dayOfWeek < 0 || period.dayOfWeek > 6) {
    throw new HoursValidationError('Jour de la semaine invalide.')
  }
  if (period.isClosed) {
    if (period.opensMinute !== null || period.closesMinute !== null) {
      throw new HoursValidationError('Un jour fermé ne peut pas avoir d’horaires.')
    }
    return
  }
  if (period.opensMinute === null || period.closesMinute === null) {
    throw new HoursValidationError('Les horaires d’ouverture et de fermeture sont requis.')
  }
  if (period.opensMinute < 0 || period.opensMinute > 1439) {
    throw new HoursValidationError('Heure d’ouverture invalide.')
  }
  if (period.closesMinute < 0 || period.closesMinute > 1439) {
    throw new HoursValidationError('Heure de fermeture invalide.')
  }

  const absoluteClose = period.closesMinute + (period.closesNextDay ? 1440 : 0)
  if (absoluteClose <= period.opensMinute) {
    throw new HoursValidationError('La fermeture doit suivre l’ouverture.')
  }
}

/**
 * Returns period bounds as minutes from the start of the period's own day.
 * A 12:00–02:00 period becomes 720–1560, which prevents next-day hours from
 * being rendered as a negative or nonsensical interval.
 */
export function toAbsolutePeriodBounds(period: OpeningPeriod): { start: number; end: number } {
  validateOpeningPeriod(period)
  if (period.isClosed) {
    return { start: 0, end: 0 }
  }
  return {
    start: period.opensMinute as number,
    end: (period.closesMinute as number) + (period.closesNextDay ? 1440 : 0),
  }
}

export function toJsonLdDay(dayOfWeek: DayOfWeek): string {
  return DAY_NAMES[dayOfWeek]
    .charAt(0)
    .toUpperCase()
    .concat(DAY_NAMES[dayOfWeek].slice(1))
}
