import type { OpeningDay } from '../types/content'

/**
 * Unverified owner facts used only for seeding D1 and server-rendered
 * "to confirm" states. This module must never be imported by a client island:
 * generated assets would otherwise expose draft values in the public bundle.
 */
export const hoursVerified = false

export const draftOpeningHours: OpeningDay[] = [
  { day: 'monday', open: '12:00', close: '02:00', closesNextDay: true },
  { day: 'tuesday', open: '12:00', close: '02:00', closesNextDay: true },
  { day: 'wednesday', open: '12:00', close: '02:00', closesNextDay: true },
  { day: 'thursday', open: '12:00', close: '02:00', closesNextDay: true },
  { day: 'friday', open: '14:30', close: '02:00', closesNextDay: true },
  { day: 'saturday', open: '12:00', close: '02:00', closesNextDay: true },
  { day: 'sunday', open: '12:00', close: '02:00', closesNextDay: true },
]

export const draftPublicFacts = {
  lastChecked: '2026-11-18',
  rating: 4.8,
  reviewCount: 178,
  priceRange: { min: 50, max: 100, currency: 'MAD' },
  hours: draftOpeningHours,
} as const
