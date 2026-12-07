import type { AdminApiErrorCode } from './api'

export type AdminServerLocale = 'fr' | 'en' | 'ar'
export const ADMIN_SERVER_LOCALES: readonly AdminServerLocale[] = ['fr', 'en', 'ar']

const LOCALE_RE = /^(fr|en|ar)$/

export function isAdminServerLocale(value: string | null | undefined): value is AdminServerLocale {
  return !!value && LOCALE_RE.test(value)
}

/** Mirrors the client locale resolver without importing browser code into the Worker. */
export function resolveAdminUiLocale(request: Request): AdminServerLocale {
  void request
  return 'en'
}

export function adminServerDirection(locale: AdminServerLocale): 'ltr' | 'rtl' {
  return locale === 'ar' ? 'rtl' : 'ltr'
}

interface LocalizedString {
  fr: string
  en: string
  ar: string
}

const MSG = {
  'Configuration': {
    fr: 'Configuration',
    en: 'Configuration',
    ar: 'الإعداد',
  },
  'Administration indisponible': {
    fr: 'Administration indisponible',
    en: 'Administration unavailable',
    ar: 'الإدارة غير متاحة',
  },
  'Les accès administrateurs ne sont pas configurés. Contactez l’équipe technique.': {
    fr: 'Les accès administrateurs ne sont pas configurés. Contactez l’équipe technique.',
    en: 'Administrator access is not configured. Contact the technical team.',
    ar: 'لم يتم إعداد صلاحيات المسؤولين. تواصل مع الفريق التقني.',
  },
  'Accès refusé': {
    fr: 'Accès refusé',
    en: 'Access denied',
    ar: 'تم رفض الوصول',
  },
  'Compte non autorisé': {
    fr: 'Compte non autorisé',
    en: 'Unauthorized account',
    ar: 'حساب غير مصرح به',
  },
  'Votre compte est authentifié mais ne figure pas sur la liste des administrateurs autorisés.': {
    fr: 'Votre compte est authentifié mais ne figure pas sur la liste des administrateurs autorisés.',
    en: 'Your account is authenticated but is not on the list of authorized administrators.',
    ar: 'حسابك موثّق لكنه غير مدرج في قائمة المسؤولين المصرح لهم.',
  },
  'Requête refusée': {
    fr: 'Requête refusée',
    en: 'Request rejected',
    ar: 'تم رفض الطلب',
  },
  'Requête non valide': {
    fr: 'Requête non valide',
    en: 'Invalid request',
    ar: 'طلب غير صالح',
  },
  'Cette requête ne peut pas être traitée.': {
    fr: 'Cette requête ne peut pas être traitée.',
    en: 'This request cannot be processed.',
    ar: 'لا يمكن معالجة هذا الطلب.',
  },
  'Authentification': {
    fr: 'Authentification',
    en: 'Authentication',
    ar: 'المصادقة',
  },
  'Session expirée': {
    fr: 'Session expirée',
    en: 'Session expired',
    ar: 'انتهت الجلسة',
  },
  'Votre session d’administration a expiré ou est invalide. Reconnectez-vous pour continuer.': {
    fr: 'Votre session d’administration a expiré ou est invalide. Reconnectez-vous pour continuer.',
    en: 'Your admin session has expired or is invalid. Sign in again to continue.',
    ar: 'انتهت جلستك الإدارية أو أصبحت غير صالحة. سجّل الدخول مرة أخرى للمتابعة.',
  },
  'Méthode non autorisée.': {
    fr: 'Méthode non autorisée.',
    en: 'Method not allowed.',
    ar: 'الطريقة غير مسموح بها.',
  },
  'Réessayer': {
    fr: 'Réessayer',
    en: 'Retry',
    ar: 'إعادة المحاولة',
  },
  'Se déconnecter de Cloudflare Access': {
    fr: 'Se déconnecter de Cloudflare Access',
    en: 'Sign out of Cloudflare Access',
    ar: 'تسجيل الخروج من Cloudflare Access',
  },
  'Administration': {
    fr: 'Administration',
    en: 'Administration',
    ar: 'الإدارة',
  },
  'Session Cloudflare Access absente. Reconnectez-vous.': {
    fr: 'Session Cloudflare Access absente. Reconnectez-vous.',
    en: 'Cloudflare Access assertion is missing. Sign in again.',
    ar: 'تأكيد Cloudflare Access مفقود. سجّل الدخول مرة أخرى.',
  },
  'Ce compte n’est pas autorisé à administrer le site.': {
    fr: 'Ce compte n’est pas autorisé à administrer le site.',
    en: 'This account is not allowed to administer the site.',
    ar: 'هذا الحساب غير مسموح له بإدارة الموقع.',
  },
  'Session expirée ou assertion invalide. Reconnectez-vous.': {
    fr: 'Session expirée ou assertion invalide. Reconnectez-vous.',
    en: 'Session expired or invalid assertion. Sign in again.',
    ar: 'انتهت الجلسة أو كان التأكيد غير صالح. سجّل الدخول مرة أخرى.',
  },
  'Adresse e-mail ou mot de passe incorrect.': {
    fr: 'Adresse e-mail ou mot de passe incorrect.',
    en: 'Email address or password is incorrect.',
    ar: 'عنوان البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  },
  'Lien de configuration invalide ou expiré.': {
    fr: 'Lien de configuration invalide ou expiré.',
    en: 'This setup link is invalid or expired.',
    ar: 'رابط الإعداد غير صالح أو منتهي الصلاحية.',
  },
  'Mot de passe trop court.': {
    fr: 'Mot de passe trop court.',
    en: 'Password is too short.',
    ar: 'كلمة المرور قصيرة جداً.',
  },
  'Mot de passe trop long.': {
    fr: 'Mot de passe trop long.',
    en: 'Password is too long.',
    ar: 'كلمة المرور طويلة جداً.',
  },
  'Mot de passe modifié.': {
    fr: 'Mot de passe modifié.',
    en: 'Password changed.',
    ar: 'تم تغيير كلمة المرور.',
  },
  'Données invalides.': {
    fr: 'Données invalides.',
    en: 'Invalid data.',
    ar: 'بيانات غير صالحة.',
  },
  'Corps JSON invalide.': {
    fr: 'Corps JSON invalide.',
    en: 'Invalid JSON body.',
    ar: 'نص JSON غير صالح.',
  },
  'Ressource introuvable.': {
    fr: 'Ressource introuvable.',
    en: 'Resource not found.',
    ar: 'المورد غير موجود.',
  },
  'Données indisponibles.': {
    fr: 'Données indisponibles.',
    en: 'Data unavailable.',
    ar: 'البيانات غير متاحة.',
  },
  'Médiathèque indisponible.': {
    fr: 'Médiathèque indisponible.',
    en: 'Media library unavailable.',
    ar: 'مكتبة الوسائط غير متاحة.',
  },
  'Stockage média indisponible.': {
    fr: 'Stockage média indisponible.',
    en: 'Media storage unavailable.',
    ar: 'تخزين الوسائط غير متاح.',
  },
  'Session d’envoi introuvable.': {
    fr: 'Session d’envoi introuvable.',
    en: 'Upload session not found.',
    ar: 'جلسة الرفع غير موجودة.',
  },
  'Taille de fichier invalide.': {
    fr: 'Taille de fichier invalide.',
    en: 'Invalid file size.',
    ar: 'حجم الملف غير صالح.',
  },
  'Fichier média introuvable.': {
    fr: 'Fichier média introuvable.',
    en: 'Media file not found.',
    ar: 'ملف الوسيط غير موجود.',
  },
  'Média introuvable.': {
    fr: 'Média introuvable.',
    en: 'Media not found.',
    ar: 'الوسيط غير موجود.',
  },
  'Plat introuvable.': {
    fr: 'Plat introuvable.',
    en: 'Dish not found.',
    ar: 'الطبق غير موجود.',
  },
  'Liaisons de publication indisponibles.': {
    fr: 'Liaisons de publication indisponibles.',
    en: 'Publication links unavailable.',
    ar: 'روابط النشر غير متاحة.',
  },
  'La publication a changé entre-temps. Rechargez la page.': {
    fr: 'La publication a changé entre-temps. Rechargez la page.',
    en: 'The publication changed in the meantime. Reload the page.',
    ar: 'تغيّر النشر في هذه الأثناء. أعد تحميل الصفحة.',
  },
  'Administration indisponible: configuration manquante.': {
    fr: 'Administration indisponible: configuration manquante.',
    en: 'Administration unavailable: missing configuration.',
    ar: 'الإدارة غير متاحة: إعداد مفقود.',
  },
  'Administration indisponible: origine HTTPS administrative non configurée.': {
    fr: 'Administration indisponible: origine HTTPS administrative non configurée.',
    en: 'Administration unavailable: HTTPS admin origin is not configured.',
    ar: 'الإدارة غير متاحة: لم يتم إعداد أصل HTTPS الإداري.',
  },
  'Une erreur interne est survenue.': {
    fr: 'Une erreur interne est survenue.',
    en: 'An internal error occurred.',
    ar: 'حدث خطأ داخلي.',
  },
  'Saisissez un texte alternatif ou marquez le média comme décoratif.': {
    fr: 'Saisissez un texte alternatif ou marquez le média comme décoratif.',
    en: 'Enter alt text or mark the media as decorative.',
    ar: 'أدخل نصاً بديلاً أو اعتبر الوسيط زخرفياً.',
  },
  'La confirmation explicite du propriétaire est requise.': {
    fr: 'La confirmation explicite du propriétaire est requise.',
    en: 'Explicit owner confirmation is required.',
    ar: 'مطلوب تأكيد صريح من المالك.',
  },
  'La langue par défaut ne peut pas être désactivée.': {
    fr: 'La langue par défaut ne peut pas être désactivée.',
    en: 'The default language cannot be deactivated.',
    ar: 'لا يمكن إيقاف اللغة الافتراضية.',
  },
} satisfies Record<string, LocalizedString>

export const ADMIN_SERVER_MESSAGES = MSG

const GENERIC_BY_CODE: Partial<Record<AdminApiErrorCode, LocalizedString>> = {
  ACCESS_REQUIRED: {
    fr: 'Authentification requise.',
    en: 'Authentication required.',
    ar: 'المصادقة مطلوبة.',
  },
  PASSWORD_CHANGE_REQUIRED: {
    fr: 'Modifiez votre mot de passe avant de continuer.',
    en: 'Change your password before continuing.',
    ar: 'غيّر كلمة المرور قبل المتابعة.',
  },
  RATE_LIMITED: {
    fr: 'Trop de tentatives. Réessayez plus tard.',
    en: 'Too many attempts. Try again later.',
    ar: 'محاولات كثيرة. حاول لاحقاً.',
  },
  PERMISSION_DENIED: {
    fr: 'Action non autorisée.',
    en: 'Action not allowed.',
    ar: 'الإجراء غير مسموح به.',
  },
  SESSION_INVALID: {
    fr: 'Session expirée ou assertion invalide. Reconnectez-vous.',
    en: 'Session expired or invalid assertion. Sign in again.',
    ar: 'انتهت الجلسة أو كان التأكيد غير صالح. سجّل الدخول مرة أخرى.',
  },
  EMAIL_NOT_ALLOWED: {
    fr: 'Ce compte n’est pas autorisé à administrer le site.',
    en: 'This account is not allowed to administer the site.',
    ar: 'هذا الحساب غير مسموح له بإدارة الموقع.',
  },
  ADMIN_NOT_CONFIGURED: MSG['Administration indisponible: configuration manquante.'],
  REQUEST_REJECTED: {
    fr: 'Requête refusée.',
    en: 'Request rejected.',
    ar: 'تم رفض الطلب.',
  },
  VALIDATION_FAILED: MSG['Données invalides.'],
  METHOD_NOT_ALLOWED: MSG['Méthode non autorisée.'],
  NOT_FOUND: MSG['Ressource introuvable.'],
  CONFLICT: {
    fr: 'La page a changé entre-temps. Rechargez puis réessayez.',
    en: 'The page changed in the meantime. Reload and try again.',
    ar: 'تغيّرت الصفحة في هذه الأثناء. أعد التحميل ثم حاول مجدداً.',
  },
  DATA_UNAVAILABLE: MSG['Données indisponibles.'],
  INTERNAL_ERROR: MSG['Une erreur interne est survenue.'],
}

/**
 * Known French UI messages are translated exactly. Unknown server messages fall
 * back to a localized, non-revealing message for the API error code so no French
 * detail leaks into an EN or AR interface.
 */
export function translateAdminMessage(
  locale: AdminServerLocale,
  message: string,
  code?: AdminApiErrorCode,
): string {
  if (locale === 'fr') return message
  const exact = (MSG as Record<string, LocalizedString>)[message]
  if (exact) return exact[locale]
  const fallback = code ? GENERIC_BY_CODE[code] : undefined
  return fallback?.[locale] ?? MSG['Une erreur interne est survenue.'][locale]
}

export type AdminAuthCopyKind = 'config' | 'denied' | 'request' | 'session'

export interface AdminAuthCopy {
  eyebrow: string
  title: string
  message: string
}

export function adminAuthCopy(locale: AdminServerLocale, kind: AdminAuthCopyKind): AdminAuthCopy {
  const keys: Record<AdminAuthCopyKind, [string, string, string]> = {
    config: [
      'Configuration',
      'Administration indisponible',
      'Les accès administrateurs ne sont pas configurés. Contactez l’équipe technique.',
    ],
    denied: [
      'Accès refusé',
      'Compte non autorisé',
      'Votre compte est authentifié mais ne figure pas sur la liste des administrateurs autorisés.',
    ],
    request: ['Requête refusée', 'Requête non valide', 'Cette requête ne peut pas être traitée.'],
    session: [
      'Authentification',
      'Session expirée',
      'Votre session d’administration a expiré ou est invalide. Reconnectez-vous pour continuer.',
    ],
  }
  const [eyebrow, title, message] = keys[kind]
  return {
    eyebrow: translateAdminMessage(locale, eyebrow),
    title: translateAdminMessage(locale, title),
    message: translateAdminMessage(locale, message),
  }
}
