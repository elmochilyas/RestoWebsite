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
void load()
