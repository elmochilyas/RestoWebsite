import { apiGet, showPageError, type AdminMeView } from '../lib/api-client'
import { el } from '../lib/dom'
import { getActiveAdminDict } from '../lib/i18n'

function required<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error(`Élément introuvable: ${selector}`)
  return node
}

const root = required<HTMLElement>('[data-session-info]')
const reloadButton = required<HTMLButtonElement>('[data-session-reload]')
const passwordForm = document.querySelector<HTMLFormElement>('[data-password-form]')
const passwordMessage = document.querySelector<HTMLElement>('[data-password-message]')
const passwordSubmit = document.querySelector<HTMLButtonElement>('[data-password-submit]')
const sessionsRoot = document.querySelector<HTMLElement>('[data-auth-sessions]')
const sessionsReload = document.querySelector<HTMLButtonElement>('[data-sessions-reload]')
const sessionsRevokeAll = document.querySelector<HTMLButtonElement>('[data-sessions-revoke-all]')

const authCopy = {
  fr: { current: 'Session actuelle', remember: 'Session persistante', standard: 'Session standard', revoke: 'Révoquer', noSessions: 'Aucune autre session active.', changed: 'Mot de passe modifié.', mismatch: 'Les mots de passe ne correspondent pas.', weak: 'Utilisez au moins 15 caractères.', generic: 'Cette action n’a pas pu être effectuée.' },
  en: { current: 'Current session', remember: 'Persistent session', standard: 'Standard session', revoke: 'Revoke', noSessions: 'No other active sessions.', changed: 'Password changed.', mismatch: 'Passwords do not match.', weak: 'Use at least 15 characters.', generic: 'This action could not be completed.' },
  ar: { current: 'الجلسة الحالية', remember: 'جلسة مستمرة', standard: 'جلسة عادية', revoke: 'إلغاء', noSessions: 'لا توجد جلسات نشطة أخرى.', changed: 'تم تغيير كلمة المرور.', mismatch: 'كلمتا المرور غير متطابقتين.', weak: 'استخدم 15 حرفاً على الأقل.', generic: 'تعذر تنفيذ هذا الإجراء.' },
} as const

function authLocale(): keyof typeof authCopy {
  const value = document.documentElement.lang
  return value === 'en' || value === 'ar' ? value : 'fr'
}

async function authRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { ...init, credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers ?? {}) } })
  const payload = await response.json().catch(() => ({})) as { data?: T; error?: { message?: string } }
  if (!response.ok) throw new Error(payload.error?.message || authCopy[authLocale()].generic)
  return (payload.data ?? payload) as T
}

interface AuthSessionView { id: string; createdAt: string; lastSeenAt: string; expiresAt: string; rememberMe: boolean; current: boolean }

function renderSessions(sessions: AuthSessionView[]): void {
  if (!sessionsRoot) return
  const c = authCopy[authLocale()]
  sessionsRoot.replaceChildren(...(sessions.length ? sessions : []).map((session) => {
    const wrapper = el('div', { className: 'auth-session-row' })
    const details = el('div', {}, [
      el('strong', { text: session.current ? c.current : (session.rememberMe ? c.remember : c.standard) }),
      el('small', { text: `${new Date(session.lastSeenAt).toLocaleString()} · ${session.id.slice(0, 8)}` }),
    ])
    const button = el('button', { className: 'button secondary small', text: c.revoke, attrs: { type: 'button' } }) as HTMLButtonElement
    button.addEventListener('click', async () => {
      button.disabled = true
      try { await authRequest(`/api/auth/sessions/${encodeURIComponent(session.id)}`, { method: 'DELETE' }); await loadSessions() } catch { button.disabled = false }
    })
    wrapper.append(details, button)
    return wrapper
  }))
  if (!sessions.length) sessionsRoot.append(el('p', { className: 'notice', text: c.noSessions }))
}

async function loadSessions(): Promise<void> {
  if (!sessionsRoot) return
  try { renderSessions(await authRequest<AuthSessionView[]>('/api/auth/sessions')) } catch { sessionsRoot.replaceChildren() }
}

function row(label: string, value: string): HTMLElement {
  const dict = getActiveAdminDict()
  const fallback = dict.locale === 'ar' ? 'غير محدد' : dict.locale === 'en' ? 'Not specified' : 'Non renseigné'
  return el('li', {}, [el('strong', { text: label }), el('span', { text: value || fallback })])
}

async function load(): Promise<void> {
  const dict = getActiveAdminDict()
  root.setAttribute('aria-busy', 'true')
  try {
    const me = await apiGet<AdminMeView>('/api/me')
    const capabilities = Object.entries(me.capabilities)
    const noneText = dict.common.none
    const envText = me.environment === 'local' ? (dict.locale === 'ar' ? 'محلي' : dict.locale === 'en' ? 'Local' : 'Local') : me.environment
    root.replaceChildren(
      el('ul', { className: 'settings-list' }, [
        row(dict.settingsPage.connectedEmail, me.email),
        row(dict.settingsPage.connectionMode, dict.settingsPage.authSources[me.authenticationSource] ?? me.authenticationSource),
        row(dict.settingsPage.environment, envText),
        row(
          dict.settingsPage.availableFeatures,
          capabilities.length === 0
            ? noneText
            : capabilities
                .filter(([, status]) => status === 'available')
                .map(([key]) => dict.settingsPage.capabilities[key] ?? key)
                .join(', ') || noneText,
        ),
      ]),
    )
    const logout = root.parentElement?.querySelector<HTMLAnchorElement>('[data-session-logout]')
    if (logout) {
      if (me.logoutUrl) logout.href = me.logoutUrl
      else logout.hidden = true
    }
  } catch (error) {
    showPageError(error, root, () => void load())
  } finally {
    root.removeAttribute('aria-busy')
  }
}

reloadButton.addEventListener('click', () => void load())
sessionsReload?.addEventListener('click', () => void loadSessions())
sessionsRevokeAll?.addEventListener('click', async () => {
  if (!confirm(document.documentElement.lang === 'ar' ? 'إلغاء كل الجلسات الأخرى؟' : document.documentElement.lang === 'en' ? 'Revoke all other sessions?' : 'Révoquer toutes les autres sessions ?')) return
  sessionsRevokeAll.disabled = true
  try { await authRequest('/api/auth/sessions/revoke-all', { method: 'POST', body: '{}' }); await loadSessions() } finally { sessionsRevokeAll.disabled = false }
})

passwordForm?.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (!passwordMessage || !passwordSubmit) return
  const form = new FormData(passwordForm)
  const currentPassword = String(form.get('currentPassword') ?? '')
  const newPassword = String(form.get('newPassword') ?? '')
  const confirmPassword = String(form.get('confirmPassword') ?? '')
  const c = authCopy[authLocale()]
  if (newPassword.length < 15 || new TextEncoder().encode(newPassword).length > 1024) { passwordMessage.textContent = c.weak; return }
  if (newPassword !== confirmPassword) { passwordMessage.textContent = c.mismatch; return }
  passwordSubmit.disabled = true
  passwordMessage.textContent = ''
  try {
    await authRequest('/api/auth/password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) })
    passwordForm.reset()
    passwordMessage.textContent = c.changed
    await loadSessions()
  } catch (error) { passwordMessage.textContent = error instanceof Error ? error.message : c.generic }
  finally { passwordSubmit.disabled = false }
})
void load()
void loadSessions()
