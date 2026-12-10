import { trAdmin } from './i18n'
import {
  Eye,
  FileText,
  History,
  Images,
  LayoutDashboard,
  MapPin,
  Rocket,
  Search,
  Settings,
  Star,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react'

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

export interface AdminNavItem {
  key: AdminNavKey
  label: string
  href: string
  icon: LucideIcon
  status: 'available' | 'planned'
}

export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  { key: 'overview', label: trAdmin('Accueil'), href: '/', icon: LayoutDashboard, status: 'available' },
  { key: 'menu', label: 'Modifier le menu', href: '/menu', icon: UtensilsCrossed, status: 'available' },
  { key: 'featured', label: 'Plats à la une', href: '/featured', icon: Star, status: 'available' },
  { key: 'preview', label: trAdmin('Vérifier le site'), href: '/preview', icon: Eye, status: 'available' },
  { key: 'publication', label: trAdmin('Mettre en ligne'), href: '/publication', icon: Rocket, status: 'available' },
  { key: 'content', label: 'Changer les textes', href: '/content', icon: FileText, status: 'available' },
  { key: 'media', label: 'Photos et vidéos', href: '/media', icon: Images, status: 'available' },
  { key: 'restaurant', label: 'Horaires et contact', href: '/restaurant', icon: MapPin, status: 'available' },
  { key: 'seo', label: 'Référencement', href: '/seo', icon: Search, status: 'available' },
  { key: 'history', label: 'Historique', href: '/history', icon: History, status: 'available' },
  { key: 'settings', label: 'Session et accès', href: '/settings', icon: Settings, status: 'available' },
]
