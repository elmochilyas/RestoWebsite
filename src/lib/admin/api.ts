import { z, type ZodType } from 'zod'
import {
  AccessDeniedError,
  authenticateAdminRequest,
  type JwtVerifier,
  type VerifiedAdminIdentity,
} from '../auth/cloudflare-access'
import {
  ApplicationAuthError,
  authenticateApplicationRequest,
  changePassword,
  completeSetup,
  listApplicationSessions,
  listAdminAccounts,
  loginWithPassword,
  logoutApplicationSession,
  issueRecoveryToken,
  provisionAdminAccount,
  revokeAllApplicationSessions,
  revokeApplicationSession,
  updateAdminAccount,
  type AdminRole,
  type ApplicationIdentity,
} from '../auth/application-auth'
import { AdminAccessConfigurationError } from '../contracts/admin-access'
import {
  adminSecurityHeaders,
  assertAdminBinaryUploadRequest,
  assertAdminMutationRequest,
  assertAdminReadRequest,
  jsonResponse,
  readBoundedBytes,
  readBoundedUtf8,
  MAX_ADMIN_MUTATION_BODY_BYTES,
  MAX_MEDIA_UPLOAD_BODY_BYTES,
  RequestSecurityError,
} from '../auth/request-security'
import {
  archiveCategory,
  archiveDish,
  archiveVariant,
  countPendingChanges,
  createCategory,
  createDish,
  createVariant,
  readAdminDish,
  readAdminFeatured,
  readAdminMenu,
  readHistory,
  reorderCategories,
  reorderDishes,
  reorderVariants,
  restoreCategory,
  restoreDish,
  setFeaturedSelection,
  updateCategory,
  updateDish,
  updateVariant,
  type AdminActor,
} from '../db/menu-admin'
import {
  contentAdminReadQuerySchema,
  contentBlockUpdateSchema,
  galleryItemArchiveSchema,
  flavorUpdateSchema,
  galleryItemUpdateSchema,
  reviewUpdateSchema,
  seoPageUpdateSchema,
} from '../contracts/content-admin'
import {
  mediaActionSchema,
  mediaFinalizeSchema,
  mediaListQuerySchema,
  mediaUpdateSchema,
  mediaUploadCreateSchema,
} from '../contracts/media-admin'
import {
  archiveMediaAsset,
  createUploadSession,
  deleteMediaAsset,
  finalizeMediaAsset,
  getUploadSessionMime,
  listMediaAssets,
  readMediaAsset,
  readMediaBytes,
  readMediaUsage,
  restoreMediaAsset,
  revokeMediaAsset,
  storeUploadedObject,
  updateMediaAsset,
  MediaConflictError,
  MediaValidationError,
} from '../db/media-admin'
import {
  factVerificationUpdateSchema,
  hoursVerificationUpdateSchema,
  linkVerificationUpdateSchema,
  restaurantDetailsUpdateSchema,
  restaurantHoursUpdateSchema,
  restaurantLinkCreateSchema,
  restaurantLinkUpdateSchema,
  specialHourCreateSchema,
  specialHourDeleteSchema,
  specialHourUpdateSchema,
} from '../contracts/restaurant-admin'
import { archiveGalleryItem, readAdminContent, updateContentBlock, updateFlavor, updateGalleryItem, updateReview, updateSeoPage } from '../db/content-admin'
import {
  approveTranslations,
  readTranslationOverview,
  setLocalePublished,
} from '../db/translations-admin'
import { MenuNotFoundError, MenuValidationError } from '../db/menu-errors'
import { publishSite } from '../db/mutations'
import {
  checkPublication,
  readDraftPreview,
  readPublicationHistory,
  rollbackPublication,
} from '../db/publication-admin'
import { getPublicationStateRow } from '../db/read'
import {
  archiveSpecialHour,
  createRestaurantLink,
  createSpecialHour,
  readAdminRestaurant,
  updateFactVerification,
  updateHoursVerification,
  updateLinkVerification,
  updateRestaurantDetails,
  updateRestaurantHours,
  updateRestaurantLink,
  updateSpecialHour,
} from '../db/restaurant-admin'
import { DataConflictError, type CloudflareEnv } from '../db/types'
import {
  categoryArchiveSchema,
  categoryCreateSchema,
  categoryReorderSchema,
  categoryRestoreSchema,
  categoryUpdateSchema,
  dishArchiveSchema,
  dishCreateSchema,
  dishReorderSchema,
  dishRestoreSchema,
  dishUpdateSchema,
  featuredSelectionSchema,
  historyQuerySchema,
  menuListQuerySchema,
  publicationCreateSchema,
  publicationRollbackSchema,
  variantArchiveSchema,
  variantCreateSchema,
  variantReorderSchema,
  variantUpdateSchema,
} from '../contracts/menu-admin'
import { resolveAdminUiLocale, translateAdminMessage } from './server-copy'
import { accessLogoutUrl, type AdminRuntimeSettings } from './settings'
import { readAdminOverview } from './overview'

export type AdminApiErrorCode =
  | 'ACCESS_REQUIRED'
  | 'PASSWORD_CHANGE_REQUIRED'
  | 'RATE_LIMITED'
  | 'PERMISSION_DENIED'
  | 'SESSION_INVALID'
  | 'EMAIL_NOT_ALLOWED'
  | 'ADMIN_NOT_CONFIGURED'
  | 'REQUEST_REJECTED'
  | 'VALIDATION_FAILED'
  | 'METHOD_NOT_ALLOWED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'DATA_UNAVAILABLE'
  | 'INTERNAL_ERROR'

export interface AdminApiErrorBody {
  error: {
    code: AdminApiErrorCode
    message: string
  }
  logoutUrl: string | null
}

export interface AdminApiContext {
  env: CloudflareEnv
  settings: AdminRuntimeSettings
  verifier?: JwtVerifier
}

function errorResponse(
  code: AdminApiErrorCode,
  message: string,
  settings: AdminRuntimeSettings,
  status: number,
): Response {
  const body: AdminApiErrorBody = {
    error: { code, message: translateAdminMessage(settings.uiLocale ?? 'fr', message, code) },
    logoutUrl: accessLogoutUrl(settings),
  }
  return jsonResponse(body, status, settings.environment)
}

function deniedResponse(error: AccessDeniedError, settings: AdminRuntimeSettings): Response {
  switch (error.reason) {
    case 'missing-assertion':
      return errorResponse(
        'ACCESS_REQUIRED',
        'Session Cloudflare Access absente. Reconnectez-vous.',
        settings,
        401,
      )
    case 'email-not-allowed':
      return errorResponse(
        'EMAIL_NOT_ALLOWED',
        'Ce compte n’est pas autorisé à administrer le site.',
        settings,
        403,
      )
    default:
      return errorResponse(
        'SESSION_INVALID',
        'Session expirée ou assertion invalide. Reconnectez-vous.',
        settings,
        401,
      )
  }
}

function applicationDeniedResponse(error: ApplicationAuthError, settings: AdminRuntimeSettings): Response {
  if (error.reason === 'rate-limited') {
    const response = errorResponse('RATE_LIMITED', 'Trop de tentatives. Réessayez plus tard.', settings, 429)
    if (error.retryAfterSeconds) response.headers.set('retry-after', String(error.retryAfterSeconds))
    return response
  }
  if (error.reason === 'request-rejected') return errorResponse('DATA_UNAVAILABLE', 'Authentification indisponible.', settings, 503)
  if (error.reason === 'invalid-password') return errorResponse('VALIDATION_FAILED', error.message, settings, 422)
  if (error.reason === 'invalid-token') return errorResponse('REQUEST_REJECTED', 'Lien de configuration invalide ou expiré.', settings, 400)
  if (error.reason === 'forbidden') return errorResponse('PERMISSION_DENIED', error.message, settings, 403)
  if (error.reason === 'invalid-credentials') return errorResponse('SESSION_INVALID', 'Adresse e-mail ou mot de passe incorrect.', settings, 401)
  return errorResponse('ACCESS_REQUIRED', 'Authentification requise. Connectez-vous.', settings, 401)
}

function methodNotAllowed(settings: AdminRuntimeSettings): Response {
  return errorResponse('METHOD_NOT_ALLOWED', 'Méthode non autorisée.', settings, 405)
}

function validationMessage(error: z.ZodError, locale: AdminRuntimeSettings['uiLocale']): string {
  const first = error.issues[0]
  const fallback = translateAdminMessage(locale ?? 'fr', 'Données invalides.', 'VALIDATION_FAILED')
  if (!first) return fallback
  const path = first.path.join('.')
  const detail = translateAdminMessage(locale ?? 'fr', first.message, 'VALIDATION_FAILED')
  return `${path ? `${path}: ` : ''}${detail}`.slice(0, 300) || fallback
}

function actorFromIdentity(identity: VerifiedAdminIdentity, request: Request): AdminActor {
  const supplied = request.headers.get('x-correlation-id') ?? ''
  const parsed = z.uuid().safeParse(supplied)
  return {
    email: identity.email,
    correlationId: parsed.success ? parsed.data : crypto.randomUUID(),
  }
}

async function readJsonBody<T extends ZodType>(
  request: Request,
  schema: T,
  settings: AdminRuntimeSettings,
): Promise<z.infer<T>> {
  assertAdminMutationRequest(request, settings.adminBaseUrl)
  const text = await readBoundedUtf8(request, MAX_ADMIN_MUTATION_BODY_BYTES)
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new RequestSecurityError('Corps JSON invalide.')
  }
  return schema.parse(value)
}

function readQuery<T extends ZodType>(request: Request, schema: T): z.infer<T> {
  assertAdminReadRequest(request)
  const url = new URL(request.url)
  return schema.parse(Object.fromEntries(url.searchParams.entries()))
}

const loginBodySchema = z.object({
  email: z.string().max(320),
  password: z.string().min(1).max(1024),
  rememberMe: z.boolean().optional().default(false),
  returnTo: z.string().max(2048).optional(),
})

const setupBodySchema = z.object({
  token: z.string().min(1).max(256),
  password: z.string().min(1).max(1024),
})

const passwordBodySchema = z.object({
  currentPassword: z.string().min(1).max(1024),
  newPassword: z.string().min(1).max(1024),
})

const adminAccountCreateSchema = z.object({
  email: z.string().max(320),
  role: z.enum(['restaurant_owner', 'technical_admin']),
})

const adminAccountUpdateSchema = z.object({
  status: z.enum(['active', 'disabled']).optional(),
  role: z.enum(['restaurant_owner', 'technical_admin']).optional(),
}).refine((value) => value.status !== undefined || value.role !== undefined, 'Une modification est requise.')

function safeReturnTo(value: string | undefined, request: Request, settings: AdminRuntimeSettings): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return '/'
  try {
    const candidate = new URL(value, request.url)
    const base = new URL(settings.adminBaseUrl || request.url)
    return candidate.origin === base.origin ? `${candidate.pathname}${candidate.search}${candidate.hash}` : '/'
  } catch {
    return '/'
  }
}

function authJsonResponse(
  body: unknown,
  status: number,
  settings: AdminRuntimeSettings,
  setCookie?: string,
  retryAfter?: number,
): Response {
  const response = jsonResponse(body, status, settings.environment)
  if (setCookie) response.headers.set('set-cookie', setCookie)
  if (retryAfter) response.headers.set('retry-after', String(retryAfter))
  return response
}

function isApplicationAuthPath(pathname: string): boolean {
  return pathname === '/api/auth/login'
    || pathname === '/api/auth/setup'
    || pathname === '/api/auth/logout'
    || pathname === '/api/auth/me'
    || pathname === '/api/auth/password'
    || pathname === '/api/auth/sessions'
    || pathname.startsWith('/api/auth/sessions/')
    || pathname === '/api/auth/admins'
    || pathname.startsWith('/api/auth/admins/')
}

async function handleApplicationAuthApiRequest(
  request: Request,
  context: AdminApiContext,
): Promise<Response> {
  const settings = { ...context.settings, uiLocale: resolveAdminUiLocale(request) }
  const pathname = new URL(request.url).pathname
  const method = request.method.toUpperCase()
  try {
    if (pathname === '/api/auth/login') {
      if (method !== 'POST') return methodNotAllowed(settings)
      const input = await readJsonBody(request, loginBodySchema, settings)
      const result = await loginWithPassword(context.env.DB, request, input.email, input.password, input.rememberMe)
      return authJsonResponse({
        ok: true,
        redirect: safeReturnTo(input.returnTo, request, settings),
        passwordChangeRequired: result.identity.mustChangePassword,
      }, 200, settings, result.setCookie)
    }
    if (pathname === '/api/auth/setup') {
      if (method !== 'POST') return methodNotAllowed(settings)
      const input = await readJsonBody(request, setupBodySchema, settings)
      const result = await completeSetup(context.env.DB, request, input.token, input.password)
      return authJsonResponse({ ok: true, redirect: '/', passwordChangeRequired: false }, 200, settings, result.setCookie)
    }
    if (pathname === '/api/auth/logout') {
      if (method !== 'POST') return methodNotAllowed(settings)
      let identity: ApplicationIdentity | undefined
      try { identity = await authenticateApplicationRequest(request, context.env.DB) } catch { /* clearing remains idempotent */ }
      const cookie = await logoutApplicationSession(context.env.DB, request, identity)
      return authJsonResponse({ ok: true, redirect: '/login' }, 200, settings, cookie)
    }

    const identity = await authenticateApplicationRequest(request, context.env.DB)
    if (pathname === '/api/auth/me') {
      if (method !== 'GET') return methodNotAllowed(settings)
      return authJsonResponse({ data: { email: identity.email, role: identity.role, mustChangePassword: identity.mustChangePassword } }, 200, settings)
    }
    if (pathname === '/api/auth/password') {
      if (method !== 'POST') return methodNotAllowed(settings)
      const input = await readJsonBody(request, passwordBodySchema, settings)
      const result = await changePassword(context.env.DB, request, identity, input.currentPassword, input.newPassword)
      return authJsonResponse({ ok: true, message: 'Mot de passe modifié.' }, 200, settings, result.setCookie)
    }
    if (pathname === '/api/auth/sessions') {
      if (method !== 'GET') return methodNotAllowed(settings)
      return authJsonResponse({ data: await listApplicationSessions(context.env.DB, identity) }, 200, settings)
    }
    if (pathname === '/api/auth/admins') {
      if (method === 'GET') return authJsonResponse({ data: await listAdminAccounts(context.env.DB, identity) }, 200, settings)
      if (method === 'POST') {
        const input = await readJsonBody(request, adminAccountCreateSchema, settings)
        const provisioned = await provisionAdminAccount(context.env.DB, request, identity, input.email, input.role as AdminRole)
        const setupUrl = `${settings.adminBaseUrl || new URL(request.url).origin}/login?setup=1#setup=${encodeURIComponent(provisioned.setupToken)}`
        return authJsonResponse({ data: { id: provisioned.id, email: provisioned.email, role: provisioned.role, setupUrl } }, 201, settings)
      }
      return methodNotAllowed(settings)
    }
    if (pathname === '/api/auth/sessions/revoke-all') {
      if (method !== 'POST') return methodNotAllowed(settings)
      const result = await revokeAllApplicationSessions(context.env.DB, request, identity)
      return authJsonResponse({ ok: true }, 200, settings, result.setCookie)
    }
    if (pathname.startsWith('/api/auth/admins/')) {
      const adminParts = pathname.slice('/api/auth/admins/'.length).split('/').filter(Boolean)
      const accountId = adminParts[0] ?? ''
      if (adminParts[1] === 'recovery') {
        if (method !== 'POST') return methodNotAllowed(settings)
        const token = await issueRecoveryToken(context.env.DB, request, identity, accountId)
        const recoveryUrl = `${settings.adminBaseUrl || new URL(request.url).origin}/login?setup=1#setup=${encodeURIComponent(token)}`
        return authJsonResponse({ data: { recoveryUrl } }, 201, settings)
      }
      if (method !== 'PATCH') return methodNotAllowed(settings)
      const input = await readJsonBody(request, adminAccountUpdateSchema, settings)
      await updateAdminAccount(context.env.DB, request, identity, accountId, input.status, input.role as AdminRole | undefined)
      return authJsonResponse({ ok: true }, 200, settings)
    }
    const sessionId = pathname.slice('/api/auth/sessions/'.length)
    if (sessionId) {
      if (method !== 'DELETE') return methodNotAllowed(settings)
      const cookie = await revokeApplicationSession(context.env.DB, request, identity, decodeURIComponent(sessionId))
      return authJsonResponse({ ok: true }, 200, settings, cookie ?? undefined)
    }
    return errorResponse('NOT_FOUND', 'Ressource introuvable.', settings, 404)
  } catch (error) {
    if (error instanceof ApplicationAuthError) return applicationDeniedResponse(error, settings)
    if (error instanceof z.ZodError) return errorResponse('VALIDATION_FAILED', validationMessage(error, settings.uiLocale), settings, 422)
    if (error instanceof RequestSecurityError) return errorResponse('REQUEST_REJECTED', error.message, settings, 400)
    return errorResponse('INTERNAL_ERROR', 'Une erreur interne est survenue.', settings, 500)
  }
}

/**
 * Protected admin API. Authentication and exact-email authorization run before
 * routing so unknown API paths cannot be probed anonymously. All mutations are
 * same-origin, JSON-only, and validated by shared strict Zod contracts.
 */
export async function handleAdminApiRequest(request: Request, context: AdminApiContext): Promise<Response> {
  const { env, verifier } = context
  const settings: AdminRuntimeSettings = {
    ...context.settings,
    uiLocale: resolveAdminUiLocale(request),
  }
  const method = request.method.toUpperCase()
  const pathname = new URL(request.url).pathname
  const segments = pathname.split('/').filter(Boolean)

  if (settings.authMode === 'application' && isApplicationAuthPath(pathname)) {
    return handleApplicationAuthApiRequest(request, { ...context, settings })
  }

  try {
    const identity = settings.authMode === 'application'
      ? await authenticateApplicationRequest(request, env.DB)
      : await authenticateAdminRequest(request, settings, verifier)
    if (settings.authMode === 'application' && identity.mustChangePassword && pathname !== '/api/me') {
      return errorResponse('PASSWORD_CHANGE_REQUIRED', 'Modifiez votre mot de passe avant de continuer.', settings, 403)
    }
    const actor = actorFromIdentity(identity, request)

    if (segments[0] !== 'api') {
      return errorResponse('NOT_FOUND', 'Ressource introuvable.', settings, 404)
    }

    if (segments.length === 2) {
      switch (segments[1]) {
        case 'overview': {
          if (method !== 'GET') return methodNotAllowed(settings)
          if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
          assertAdminReadRequest(request)
          return jsonResponse({ data: await readAdminOverview(env.DB) }, 200, settings.environment)
        }
        case 'translations': {
          if (method !== 'GET') return methodNotAllowed(settings)
          if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
          assertAdminReadRequest(request)
          return jsonResponse({ data: await readTranslationOverview(env.DB) }, 200, settings.environment)
        }
        case 'me': {
          if (method !== 'GET') return methodNotAllowed(settings)
          assertAdminReadRequest(request)
          return jsonResponse(
            {
              data: {
                email: identity.email,
                authenticationSource: identity.source,
                environment: settings.environment,
                logoutUrl: accessLogoutUrl(settings),
                capabilities: {
                  overview: 'available',
                  menuEditing: 'available',
                  featuredEditing: 'available',
                  publication: 'available',
                  preview: 'available',
                  mediaUploads: env.DB && env.MEDIA_PUBLIC && env.MEDIA_STAGING ? 'available' : 'unavailable',
                  contentEditing: 'available',
                  seoEditing: 'available',
                },
              },
            },
            200,
            settings.environment,
          )
        }
        case 'health': {
          if (method !== 'GET') return methodNotAllowed(settings)
          assertAdminReadRequest(request)
          return jsonResponse(
            {
              data: {
                status: 'ok',
                environment: settings.environment,
                generatedAt: new Date().toISOString(),
                bindings: {
                  database: Boolean(env.DB),
                  snapshots: Boolean(env.CONTENT_SNAPSHOTS),
                  media: Boolean(env.MEDIA_PUBLIC && env.MEDIA_STAGING),
                  publicationState: Boolean(env.PUBLICATION_STATE),
                },
              },
            },
            200,
            settings.environment,
          )
        }
        case 'media': {
          if (!env.DB || !env.MEDIA_STAGING) {
            return errorResponse('DATA_UNAVAILABLE', 'Médiathèque indisponible.', settings, 503)
          }
          if (method === 'GET') {
            const query = readQuery(request, mediaListQuerySchema)
            return jsonResponse({ data: await listMediaAssets(env.DB, query) }, 200, settings.environment)
          }
          if (method === 'POST') {
            const input = await readJsonBody(request, mediaFinalizeSchema, settings)
            return jsonResponse({ data: await finalizeMediaAsset(env, input, actor) }, 201, settings.environment)
          }
          return methodNotAllowed(settings)
        }
        case 'media-usage': {
          if (method !== 'GET') return methodNotAllowed(settings)
          if (!env.DB || !env.MEDIA_STAGING) {
            return errorResponse('DATA_UNAVAILABLE', 'Médiathèque indisponible.', settings, 503)
          }
          assertAdminReadRequest(request)
          return jsonResponse({ data: await readMediaUsage(env) }, 200, settings.environment)
        }
        case 'media-uploads': {
          if (method !== 'POST') return methodNotAllowed(settings)
          const input = await readJsonBody(request, mediaUploadCreateSchema, settings)
          return jsonResponse(
            { data: await createUploadSession(env, input, actor) },
            201,
            settings.environment,
          )
        }
        case 'menu': {
          if (method !== 'GET') return methodNotAllowed(settings)
          assertAdminReadRequest(request)
          if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
          const query = readQuery(request, menuListQuerySchema)
          return jsonResponse({ data: await readAdminMenu(env.DB, query, query.locale) }, 200, settings.environment)
        }
        case 'featured': {
          if (method === 'GET') {
            assertAdminReadRequest(request)
            if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
            return jsonResponse({ data: await readAdminFeatured(env.DB) }, 200, settings.environment)
          }
          if (method === 'POST') {
            if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
            const input = await readJsonBody(request, featuredSelectionSchema, settings)
            const data = await setFeaturedSelection(env.DB, input, actor)
            return jsonResponse({ data }, 200, settings.environment)
          }
          return methodNotAllowed(settings)
        }
        case 'content': {
          if (method !== 'GET') return methodNotAllowed(settings)
          assertAdminReadRequest(request)
          if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
          const query = readQuery(request, contentAdminReadQuerySchema)
          return jsonResponse({ data: await readAdminContent(env.DB, query.locale) }, 200, settings.environment)
        }
        case 'restaurant': {
          if (method !== 'GET') return methodNotAllowed(settings)
          if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
          assertAdminReadRequest(request)
          return jsonResponse({ data: await readAdminRestaurant(env.DB) }, 200, settings.environment)
        }
        case 'preview': {
          if (method !== 'GET') return methodNotAllowed(settings)
          assertAdminReadRequest(request)
          if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
          return jsonResponse({ data: await readDraftPreview(env) }, 200, settings.environment)
        }
        case 'history': {
          if (method !== 'GET') return methodNotAllowed(settings)
          assertAdminReadRequest(request)
          if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
          const query = readQuery(request, historyQuerySchema)
          return jsonResponse({ data: await readHistory(env.DB, query.limit) }, 200, settings.environment)
        }
        case 'categories': {
          if (method === 'GET') {
            assertAdminReadRequest(request)
            if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
            return jsonResponse(
              {
                data: {
                  categories: (await readAdminMenu(env.DB, menuListQuerySchema.parse({}))).categories,
                  pending: await countPendingChanges(env.DB),
                },
              },
              200,
              settings.environment,
            )
          }
          if (method === 'POST') {
            if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
            const input = await readJsonBody(request, categoryCreateSchema, settings)
            return jsonResponse(
              { data: await createCategory(env.DB, input, actor) },
              201,
              settings.environment,
            )
          }
          return methodNotAllowed(settings)
        }
        case 'dishes': {
          if (method === 'POST') {
            if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
            const input = await readJsonBody(request, dishCreateSchema, settings)
            return jsonResponse(
              { data: await createDish(env.DB, input, actor) },
              201,
              settings.environment,
            )
          }
          return methodNotAllowed(settings)
        }
        case 'variants': {
          if (method === 'POST') {
            if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
            const input = await readJsonBody(request, variantCreateSchema, settings)
            return jsonResponse(
              { data: await createVariant(env.DB, input, actor) },
              201,
              settings.environment,
            )
          }
          return methodNotAllowed(settings)
        }
        default:
          return errorResponse('NOT_FOUND', 'Ressource introuvable.', settings, 404)
      }
    }

    if (segments.length === 3 && segments[1] === 'media-uploads' && method === 'PUT') {
      if (!env.DB || !env.MEDIA_STAGING) {
        return errorResponse('DATA_UNAVAILABLE', 'Stockage média indisponible.', settings, 503)
      }
      const expectedContentType = await getUploadSessionMime(env.DB, segments[2])
      if (!expectedContentType) {
        return errorResponse('NOT_FOUND', 'Session d’envoi introuvable.', settings, 404)
      }
      assertAdminBinaryUploadRequest(request, settings.adminBaseUrl, expectedContentType)
      const bytes = await readBoundedBytes(request, MAX_MEDIA_UPLOAD_BODY_BYTES)
      if (bytes.byteLength === 0) {
        throw new RequestSecurityError('Taille de fichier invalide.')
      }
      const data = await storeUploadedObject(env, segments[2], bytes, actor)
      return jsonResponse({ data }, 200, settings.environment)
    }

    if (segments.length === 4 && segments[1] === 'media' && segments[3] === 'bytes' && method === 'GET') {
      assertAdminReadRequest(request)
      if (!env.DB || !env.MEDIA_STAGING) {
        return errorResponse('DATA_UNAVAILABLE', 'Médiathèque indisponible.', settings, 503)
      }
      const role = new URL(request.url).searchParams.get('role') ?? undefined
      const object = await readMediaBytes(env, segments[2], role ?? undefined)
      if (!object) return errorResponse('NOT_FOUND', 'Fichier média introuvable.', settings, 404)
      const headers = adminSecurityHeaders(settings.environment, object.contentType)
      headers.set('content-disposition', `inline; filename="${object.fileName}"`)
      headers.set('cache-control', 'private, no-store, max-age=0')
      return new Response(object.bytes.buffer as ArrayBuffer, { status: 200, headers })
    }

    if (segments.length === 3 && segments[1] === 'media') {
      if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
      if (method === 'GET') {
        assertAdminReadRequest(request)
        const asset = await readMediaAsset(env.DB, segments[2])
        if (!asset) return errorResponse('NOT_FOUND', 'Média introuvable.', settings, 404)
        return jsonResponse({ data: asset }, 200, settings.environment)
      }
      return methodNotAllowed(settings)
    }

    if (segments.length === 3 && segments[1] === 'menu') {
      if (method !== 'GET') return methodNotAllowed(settings)
      assertAdminReadRequest(request)
      if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
      const detail = await readAdminDish(env.DB, segments[2])
      if (!detail) return errorResponse('NOT_FOUND', 'Plat introuvable.', settings, 404)
      return jsonResponse({ data: detail }, 200, settings.environment)
    }

    if (segments.length === 3 && segments[1] === 'publication') {
      if (segments[2] === 'check') {
        if (method !== 'GET') return methodNotAllowed(settings)
        assertAdminReadRequest(request)
        if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
        const check = await checkPublication(env)
        const pending = await countPendingChanges(env.DB)
        return jsonResponse({ data: { ...check, pending } }, 200, settings.environment)
      }
      if (segments[2] === 'history') {
        if (method !== 'GET') return methodNotAllowed(settings)
        assertAdminReadRequest(request)
        if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
        return jsonResponse(
          { data: await readPublicationHistory(env.DB) },
          200,
          settings.environment,
        )
      }
      if (segments[2] === 'publish') {
        if (method !== 'POST') return methodNotAllowed(settings)
        if (!env.DB || !env.CONTENT_SNAPSHOTS) {
          return errorResponse('DATA_UNAVAILABLE', 'Liaisons de publication indisponibles.', settings, 503)
        }
        const input = await readJsonBody(request, publicationCreateSchema, settings)
        if (input.expectedVersion !== undefined) {
          const current = await getPublicationStateRow(env.DB)
          if (input.expectedVersion !== current.version) {
            throw new DataConflictError('La publication a changé entre-temps. Rechargez la page.')
          }
        }
        const data = await publishSite(
          env,
          { correlationId: input.correlationId, notes: input.notes },
          actor.email,
        )
        return jsonResponse({ data }, 200, settings.environment)
      }
      if (segments[2] === 'rollback') {
        if (method !== 'POST') return methodNotAllowed(settings)
        if (!env.DB || !env.CONTENT_SNAPSHOTS) {
          return errorResponse('DATA_UNAVAILABLE', 'Liaisons de publication indisponibles.', settings, 503)
        }
        const input = await readJsonBody(request, publicationRollbackSchema, settings)
        const data = await rollbackPublication(
          env,
          input.version,
          input.expectedVersion,
          actor,
        )
        return jsonResponse({ data }, 200, settings.environment)
      }
      return errorResponse('NOT_FOUND', 'Ressource introuvable.', settings, 404)
    }

    if (segments.length === 3 && method === 'POST') {
      if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
      if (segments[1] === 'restaurant' && segments[2] === 'links') {
        const input = await readJsonBody(request, restaurantLinkCreateSchema, settings)
        return jsonResponse({ data: await createRestaurantLink(env.DB, input, actor) }, 201, settings.environment)
      }
      if (segments[1] === 'restaurant' && segments[2] === 'special-hours') {
        const input = await readJsonBody(request, specialHourCreateSchema, settings)
        return jsonResponse({ data: await createSpecialHour(env.DB, input, actor) }, 201, settings.environment)
      }
      if (segments[1] === 'translations' && segments[2] === 'approve') {
        const schema = z.object({
          locale: z.enum(['fr', 'en', 'ar']),
          items: z.array(
            z.object({
              entityType: z.enum([
                'restaurant',
                'menu_category',
                'menu_item',
                'menu_item_variant',
                'flavor',
                'gallery_item',
                'media_asset',
                'content_block',
                'seo_page',
              ]),
              entityId: z.string().min(1).max(128),
            }),
          ).min(1).max(500),
          status: z.enum(['reviewed', 'verified']).optional(),
          correlationId: z.uuid(),
        })
        const input = await readJsonBody(request, schema, settings)
        return jsonResponse({ data: await approveTranslations(env.DB, actor, input) }, 200, settings.environment)
      }
      if (segments[1] === 'translations' && segments[2] === 'locale') {
        const schema = z.object({
          locale: z.enum(['fr', 'en', 'ar']),
          isPublished: z.boolean(),
          correlationId: z.uuid(),
        })
        const input = await readJsonBody(request, schema, settings)
        return jsonResponse({ data: await setLocalePublished(env.DB, actor, input) }, 200, settings.environment)
      }
      return errorResponse('NOT_FOUND', 'Ressource introuvable.', settings, 404)
    }

    if (segments.length === 3 && method === 'PUT') {
      if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
      if (segments[1] === 'categories' && segments[2] === 'reorder') {
        const input = await readJsonBody(request, categoryReorderSchema, settings)
        await reorderCategories(env.DB, input.ids, actor)
        return jsonResponse({ data: { ok: true } }, 200, settings.environment)
      }
      if (segments[1] === 'dishes' && segments[2] === 'reorder') {
        const input = await readJsonBody(request, dishReorderSchema, settings)
        await reorderDishes(env.DB, input.categoryId, input.ids, actor)
        return jsonResponse({ data: { ok: true } }, 200, settings.environment)
      }
      if (segments[1] === 'variants' && segments[2] === 'reorder') {
        const input = await readJsonBody(request, variantReorderSchema, settings)
        await reorderVariants(env.DB, input.itemId, input.ids, actor)
        return jsonResponse({ data: { ok: true } }, 200, settings.environment)
      }
      return errorResponse('NOT_FOUND', 'Ressource introuvable.', settings, 404)
    }

    if (segments.length === 3 && method === 'PATCH') {
      if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
      if (segments[1] === 'content' && segments[2] === 'seo') {
        const input = await readJsonBody(request, seoPageUpdateSchema, settings)
        return jsonResponse({ data: await updateSeoPage(env.DB, input, actor) }, 200, settings.environment)
      }
      if (segments[1] === 'restaurant' && segments[2] === 'details') {
        const input = await readJsonBody(request, restaurantDetailsUpdateSchema, settings)
        return jsonResponse({ data: await updateRestaurantDetails(env.DB, input, actor) }, 200, settings.environment)
      }
      if (segments[1] === 'restaurant' && segments[2] === 'hours') {
        const input = await readJsonBody(request, restaurantHoursUpdateSchema, settings)
        return jsonResponse({ data: await updateRestaurantHours(env.DB, input, actor) }, 200, settings.environment)
      }
      if (segments[1] === 'media') {
        const input = await readJsonBody(request, mediaUpdateSchema, settings)
        return jsonResponse({ data: await updateMediaAsset(env.DB, segments[2], input, actor) }, 200, settings.environment)
      }
      if (segments[1] === 'categories') {
        const input = await readJsonBody(request, categoryUpdateSchema, settings)
        return jsonResponse(
          { data: await updateCategory(env.DB, segments[2], input, actor) },
          200,
          settings.environment,
        )
      }
      if (segments[1] === 'dishes') {
        const input = await readJsonBody(request, dishUpdateSchema, settings)
        return jsonResponse(
          { data: await updateDish(env.DB, segments[2], input, actor) },
          200,
          settings.environment,
        )
      }
      if (segments[1] === 'variants') {
        const input = await readJsonBody(request, variantUpdateSchema, settings)
        return jsonResponse(
          { data: await updateVariant(env.DB, segments[2], input, actor) },
          200,
          settings.environment,
        )
      }
      return errorResponse('NOT_FOUND', 'Ressource introuvable.', settings, 404)
    }

    if (segments.length === 4 && method === 'PATCH') {
      if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
      const [, resource, group, id] = segments
      if (resource === 'content' && group === 'blocks') {
        const input = await readJsonBody(request, contentBlockUpdateSchema, settings)
        return jsonResponse({ data: await updateContentBlock(env.DB, id, input, actor) }, 200, settings.environment)
      }
      if (resource === 'content' && group === 'flavors') {
        const input = await readJsonBody(request, flavorUpdateSchema, settings)
        return jsonResponse({ data: await updateFlavor(env.DB, id, input, actor) }, 200, settings.environment)
      }
      if (resource === 'content' && group === 'reviews') {
        const input = await readJsonBody(request, reviewUpdateSchema, settings)
        return jsonResponse({ data: await updateReview(env.DB, id, input, actor) }, 200, settings.environment)
      }
      if (resource === 'content' && group === 'gallery') {
        const input = await readJsonBody(request, galleryItemUpdateSchema, settings)
        return jsonResponse({ data: await updateGalleryItem(env.DB, id, input, actor) }, 200, settings.environment)
      }
      if (resource === 'restaurant' && group === 'links') {
        const input = await readJsonBody(request, restaurantLinkUpdateSchema, settings)
        return jsonResponse({ data: await updateRestaurantLink(env.DB, id, input, actor) }, 200, settings.environment)
      }
      if (resource === 'restaurant' && group === 'special-hours') {
        const input = await readJsonBody(request, specialHourUpdateSchema, settings)
        return jsonResponse({ data: await updateSpecialHour(env.DB, id, input, actor) }, 200, settings.environment)
      }
      return errorResponse('NOT_FOUND', 'Ressource introuvable.', settings, 404)
    }

    if (segments.length === 4 && method === 'POST') {
      if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
      const [, resource, id, action] = segments
      if (resource === 'restaurant' && id === 'verification' && action === 'hours') {
        const input = await readJsonBody(request, hoursVerificationUpdateSchema, settings)
        return jsonResponse({ data: await updateHoursVerification(env.DB, input, actor) }, 200, settings.environment)
      }
      if (resource === 'categories' && action === 'archive') {
        const input = await readJsonBody(request, categoryArchiveSchema, settings)
        return jsonResponse(
          { data: await archiveCategory(env.DB, id, input, actor) },
          200,
          settings.environment,
        )
      }
      if (resource === 'categories' && action === 'restore') {
        const input = await readJsonBody(request, categoryRestoreSchema, settings)
        return jsonResponse(
          { data: await restoreCategory(env.DB, id, input.expectedVersion, actor) },
          200,
          settings.environment,
        )
      }
      if (resource === 'dishes' && action === 'archive') {
        const input = await readJsonBody(request, dishArchiveSchema, settings)
        return jsonResponse(
          { data: await archiveDish(env.DB, id, input.expectedVersion, actor) },
          200,
          settings.environment,
        )
      }
      if (resource === 'dishes' && action === 'restore') {
        const input = await readJsonBody(request, dishRestoreSchema, settings)
        return jsonResponse(
          { data: await restoreDish(env.DB, id, input.expectedVersion, actor) },
          200,
          settings.environment,
        )
      }
      if (resource === 'variants' && action === 'archive') {
        const input = await readJsonBody(request, variantArchiveSchema, settings)
        return jsonResponse(
          { data: await archiveVariant(env.DB, id, input.expectedVersion, actor) },
          200,
          settings.environment,
        )
      }
      if (resource === 'media' && action === 'archive') {
        const input = await readJsonBody(request, mediaActionSchema, settings)
        return jsonResponse({ data: await archiveMediaAsset(env, id, input, actor) }, 200, settings.environment)
      }
      if (resource === 'media' && action === 'restore') {
        const input = await readJsonBody(request, mediaActionSchema, settings)
        return jsonResponse({ data: await restoreMediaAsset(env, id, input, actor) }, 200, settings.environment)
      }
      if (resource === 'media' && action === 'delete') {
        const input = await readJsonBody(request, mediaActionSchema, settings)
        return jsonResponse({ data: await deleteMediaAsset(env, id, input, actor) }, 200, settings.environment)
      }
      if (resource === 'media' && action === 'revoke') {
        const input = await readJsonBody(request, mediaActionSchema, settings)
        return jsonResponse({ data: await revokeMediaAsset(env, id, input, actor) }, 200, settings.environment)
      }
      return errorResponse('NOT_FOUND', 'Ressource introuvable.', settings, 404)
    }

    if (segments.length === 5 && method === 'POST') {
      if (!env.DB) return errorResponse('DATA_UNAVAILABLE', 'Données indisponibles.', settings, 503)
      const [, resource, section, groupOrId, idOrAction] = segments
      if (resource === 'content' && section === 'gallery' && idOrAction === 'archive') {
        const input = await readJsonBody(request, galleryItemArchiveSchema, settings)
        return jsonResponse({ data: await archiveGalleryItem(env.DB, groupOrId, input, actor) }, 200, settings.environment)
      }
      if (resource === 'restaurant' && section === 'special-hours' && idOrAction === 'archive') {
        const input = await readJsonBody(request, specialHourDeleteSchema, settings)
        return jsonResponse(
          { data: await archiveSpecialHour(env.DB, groupOrId, input.expectedVersion, actor) },
          200,
          settings.environment,
        )
      }
      if (resource === 'restaurant' && section === 'verification' && groupOrId === 'facts') {
        const input = await readJsonBody(request, factVerificationUpdateSchema, settings)
        return jsonResponse(
          { data: await updateFactVerification(env.DB, idOrAction, input, actor) },
          200,
          settings.environment,
        )
      }
      if (resource === 'restaurant' && section === 'verification' && groupOrId === 'links') {
        const input = await readJsonBody(request, linkVerificationUpdateSchema, settings)
        return jsonResponse(
          { data: await updateLinkVerification(env.DB, idOrAction, input, actor) },
          200,
          settings.environment,
        )
      }
      return errorResponse('NOT_FOUND', 'Ressource introuvable.', settings, 404)
    }

    return methodNotAllowed(settings)
  } catch (error) {
    if (error instanceof AdminAccessConfigurationError) {
      return errorResponse(
        'ADMIN_NOT_CONFIGURED',
        'Administration indisponible: configuration manquante.',
        settings,
        503,
      )
    }
    if (error instanceof ApplicationAuthError) return applicationDeniedResponse(error, settings)
    if (error instanceof AccessDeniedError) return deniedResponse(error, settings)
    if (error instanceof RequestSecurityError) {
      return errorResponse('REQUEST_REJECTED', error.message, settings, 400)
    }
    if (error instanceof z.ZodError) {
      return errorResponse('VALIDATION_FAILED', validationMessage(error, settings.uiLocale), settings, 422)
    }
    if (error instanceof MenuValidationError) {
      return errorResponse('VALIDATION_FAILED', error.message, settings, 422)
    }
    if (error instanceof MenuNotFoundError) {
      return errorResponse('NOT_FOUND', error.message, settings, 404)
    }
    if (error instanceof MediaValidationError) {
      return errorResponse('VALIDATION_FAILED', error.message, settings, 422)
    }
    if (error instanceof MediaConflictError || error instanceof DataConflictError) {
      return errorResponse('CONFLICT', error.message, settings, 409)
    }
    // Never expose database details, JWT errors, bindings, or stack traces.
    return errorResponse('INTERNAL_ERROR', 'Une erreur interne est survenue.', settings, 500)
  }
}
