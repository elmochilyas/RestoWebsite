import { FileText, Images, UtensilsCrossed, type LucideIcon } from 'lucide-react'

export type AdminNavKey =
  | 'overview'
  | 'menu'
  | 'featured'
  | 'preview'
  | 'publication'
  | 'content'
  | 'media'
  | 'restaurant'
  | 'seo'
  | 'history'
  | 'settings'

export interface OwnerNavItem {
  key: Exclude<AdminNavKey, 'overview'>
  label: string
  description: string
  href: string
  icon: LucideIcon
}

/** The only three jobs exposed in the owner dashboard. */
export const OWNER_NAV_ITEMS: readonly OwnerNavItem[] = [
  {
    key: 'content',
    label: 'Website text',
    description: 'Change the words visitors see on your website.',
    href: '/content',
    icon: FileText,
  },
  {
    key: 'menu',
    label: 'Manage dishes',
    description: 'Add, change, or remove dishes and prices.',
    href: '/menu',
    icon: UtensilsCrossed,
  },
  {
    key: 'media',
    label: 'Photos & videos',
    description: 'Add pictures and videos where they belong.',
    href: '/media',
    icon: Images,
  },
]
