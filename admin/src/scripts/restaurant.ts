import { trAdmin } from '../lib/i18n'
import {
  apiGet,
  apiMutate,
  showPageError,
  type AdminRestaurantDetails,
  type AdminRestaurantFact,
  type AdminRestaurantHour,
  type AdminRestaurantLink,
  type AdminRestaurantSpecialHour,
  type AdminRestaurantState,
} from '../lib/api-client'
import { actionButton, el, field, statusBanner, textInput } from '../lib/dom'

interface SelectOption {
  value: string
  label: string
}

interface VerificationCandidate {
  id: string
  label: string
}

const DAY_LABELS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']

const linkKinds: SelectOption[] = [
  { value: 'maps', label: trAdmin('Google Maps') },
  { value: 'google_reviews', label: trAdmin('Avis Google') },
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'website', label: trAdmin('Site web') },
  { value: 'glovo', label: 'Glovo' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'other', label: trAdmin('Autre') },
]

const verificationStatuses: SelectOption[] = [
  { value: 'unverified', label: trAdmin('À vérifier') },
  { value: 'verified', label: trAdmin('Vérifié') },
  { value: 'needs_rechecking', label: trAdmin('À revérifier') },
]

const locales = ['fr', 'en', 'ar']

function required<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error(`Élément introuvable: ${selector}`)
  return node
}

const statusRoot = required<HTMLElement>('[data-restaurant-status]')
const detailsRoot = required<HTMLElement>('[data-restaurant-details]')
const linksRoot = required<HTMLElement>('[data-restaurant-links]')
const linkCreateRoot = required<HTMLElement>('[data-restaurant-link-create]')
const linksCount = required<HTMLElement>('[data-restaurant-links-count]')
const hoursRoot = required<HTMLElement>('[data-restaurant-hours]')
const hoursCount = required<HTMLElement>('[data-restaurant-hours-count]')
const verificationRoot = required<HTMLElement>('[data-restaurant-hours-verification]')
const specialHoursRoot = required<HTMLElement>('[data-restaurant-special-hours]')
const specialHoursCount = required<HTMLElement>('[data-restaurant-special-hours-count]')
const specialHourCreateRoot = required<HTMLElement>('[data-restaurant-special-hour-create]')
const factsRoot = required<HTMLElement>('[data-restaurant-facts]')
const factsCount = required<HTMLElement>('[data-restaurant-facts-count]')
const reloadButton = required<HTMLButtonElement>('[data-restaurant-reload]')

let hourCandidates: VerificationCandidate[] = []
let specialHourCandidates: VerificationCandidate[] = []

function setStatus(message: string, tone: 'info' | 'success' | 'error' = 'info'): void {
  statusRoot.replaceChildren(statusBanner(message, tone))
}

function reportError(error: unknown, retry?: () => void): void {
  showPageError(error, statusRoot, retry ?? (() => void load()))
}

function textArea(value: string, rows = 3): HTMLTextAreaElement {
  const area = el('textarea', { className: 'input', attrs: { rows: String(rows) } })
  area.value = value
  return area
}

function selectControl(value: string, options: string[] | SelectOption[]): HTMLSelectElement {
  const select = el('select', { className: 'input' })
  for (const option of options) {
    const optionValue = typeof option === 'string' ? option : option.value
    const optionLabel = typeof option === 'string' ? option : option.label
    select.append(el('option', { attrs: { value: optionValue }, text: optionLabel }))
  }
  select.value = value
  return select
}

function toggle(label: string, checked: boolean): { node: HTMLElement; input: HTMLInputElement } {
  const input = el('input', { type: 'checkbox' })
  input.checked = checked
  return {
    node: el('label', { className: 'checkbox' }, [input, el('span', { text: label })]),
    input,
  }
}

function timeInput(value: string): HTMLInputElement {
  const input = el('input', { className: 'input', type: 'time' })
  input.value = value
  return input
}

function numberInput(value: number, min: number, max: number, step: string): HTMLInputElement {
  const input = el('input', {
    className: 'input',
    type: 'number',
    attrs: { min: String(min), max: String(max), step },
  })
  input.value = String(value)
  return input
}

function minuteToTime(value: number | null): string {
  if (value === null || !Number.isInteger(value) || value < 0 || value > 1439) return ''
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

function timeToMinute(value: string, label: string): number | null {
  const raw = value.trim()
  if (!raw) return null
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(raw)) {
    throw new Error(`${label} doit être au format HH:mm.`)
  }
  const [hours, minutes] = raw.split(':').map((part) => Number(part))
  return (hours ?? 0) * 60 + (minutes ?? 0)
}

function integerFrom(input: HTMLInputElement, label: string): number {
  const raw = input.value.trim()
  const value = Number(raw)
  if (!raw || !Number.isInteger(value)) throw new Error(`${label} doit être un nombre entier.`)
  return value
}

function stateBadge(status: string, hasUnpublishedChanges: boolean): HTMLElement {
  const isDraft = hasUnpublishedChanges || status === 'draft'
  const labels: Record<string, string> = {
    published: trAdmin('Publié'),
    draft: 'Brouillon',
    archived: trAdmin('Archivé'),
  }
  const text = isDraft ? 'Brouillon' : (labels[status] ?? status)
  return el('span', { className: `state-chip ${isDraft ? 'draft' : status}`, text })
}

function verificationBadge(status: string): HTMLElement {
  const verified = status === 'verified'
  const needsRechecking = status === 'needs_rechecking'
  return el('span', {
    className: `verification-badge ${verified ? 'verified' : 'needs-check'}`,
    text: verified ? trAdmin('Vérifié') : needsRechecking ? trAdmin('À revérifier') : trAdmin('À vérifier'),
    attrs: { title: status },
  })
}

function verificationPayload(
  status: string,
  source: string,
  notes: string,
  subject: string,
): { status: string; source: string; notes: string } {
  if (status === 'verified' && source.trim().length < 3) {
    throw new Error(`Une source est requise pour ${subject}.`)
  }
  return { status, source: source.trim(), notes }
}

function editorShell(
  heading: string,
  meta: string,
  badge: HTMLElement,
  fields: HTMLElement[],
  actions: HTMLElement[],
  selector: string,
  id: string,
  extra?: HTMLElement,
): HTMLElement {
  return el('article', { className: 'content-edit-card', attrs: { [selector]: id } }, [
    el('div', { className: 'content-edit-head' }, [
      el('div', {}, [el('strong', { text: heading }), el('span', { className: 'list-row-meta', text: meta })]),
      badge,
    ]),
    el('div', { className: 'form-grid' }, fields),
    extra ?? null,
    el('div', { className: 'form-actions' }, actions),
  ])
}

function verificationEditor(status: string, source: string, subject: string): {
  node: HTMLElement
  read(): { status: string; source: string; notes: string }
} {
  const statusSelect = selectControl(status, verificationStatuses)
  const sourceInput = textInput(source)
  const notesInput = textInput('')
  return {
    node: el('details', { className: 'context-help' }, [
      el('summary', { text: `Vérification — ${subject}` }),
      el('div', {}, [
        el('div', { className: 'form-grid' }, [
          field(trAdmin('Statut de vérification'), statusSelect),
          field('Source', sourceInput, trAdmin('Obligatoire pour marquer comme vérifié.')),
          field('Notes', notesInput),
        ]),
      ]),
    ]),
    read: () => verificationPayload(statusSelect.value, sourceInput.value, notesInput.value, subject),
  }
}

function renderDetails(details: AdminRestaurantDetails): void {
  detailsRoot.replaceChildren()

  const name = textInput(details.name)
  const locationName = textInput(details.locationName)
  const city = textInput(details.city)
  const tagline = textInput(details.tagline)
  const address = textInput(details.address)
  const description = textArea(details.description, 3)
  const phoneDisplay = textInput(details.phoneDisplay)
  const phoneNormalized = textInput(details.phoneNormalized)
  const timezone = textInput(details.timezone)
  const defaultLocale = selectControl(details.defaultLocale, locales)

  const save = actionButton(
    trAdmin('Enregistrer les coordonnées'),
    () => {
      void mutate(
        () =>
          apiMutate<{ id: string }>('PATCH', '/api/restaurant/details', {
            expectedVersion: details.version,
            phoneDisplay: phoneDisplay.value,
            phoneNormalized: phoneNormalized.value.trim(),
            timezone: timezone.value.trim(),
            defaultLocale: defaultLocale.value,
            translations: {
              fr: {
                name: name.value,
                locationName: locationName.value,
                city: city.value,
                tagline: tagline.value,
                address: address.value,
                description: description.value,
              },
            },
          }),
        trAdmin('Coordonnées enregistrées en brouillon.'),
      )
    },
    'button primary',
  )
  save.setAttribute('data-restaurant-details-save', details.id)

  const group = (title: string, hint: string, fields: HTMLElement[]): HTMLElement =>
    el('div', { className: 'field-group' }, [
      el('h4', { className: 'field-group-title', text: title }),
      el('p', { className: 'field-group-hint', text: hint }),
      el('div', { className: 'form-grid field-grid' }, fields),
    ])

  detailsRoot.append(
    el('div', { className: 'content-edit-head' }, [
      el('div', {}, [
        el('strong', { text: details.name || 'Restaurant' }),
        el('span', { className: 'list-row-meta', text: `${details.id} · v${details.version}` }),
      ]),
      stateBadge(details.status, details.hasUnpublishedChanges),
    ]),
    group(trAdmin('Identité'), trAdmin('Les informations telles qu’elles apparaissent sur le site.'), [
      field(trAdmin('Nom du restaurant'), name),
      field(trAdmin('Nom du lieu'), locationName),
      field('Signature', tagline),
    ]),
    group(trAdmin('Adresse et localisation'), trAdmin('N’ajoutez que des adresses déjà confirmées.'), [
      field('Adresse', address, undefined, 'field field-wide'),
      field('Ville', city),
      field('Description', description, undefined, 'field field-wide'),
    ]),
    group(trAdmin('Contact et réseaux'), trAdmin('Les liens officiels se gèrent dans la section dédiée.'), [
      field(trAdmin('Téléphone affiché'), phoneDisplay),
      field(trAdmin('Téléphone normalisé'), phoneNormalized, trAdmin('Format : + suivi de 8 à 15 chiffres.')),
    ]),
    el('details', { className: 'context-help' }, [
      el('summary', { text: trAdmin('Paramètres avancés') }),
      el('div', {}, [
        el('div', { className: 'form-grid field-grid two' }, [
          field(trAdmin('Fuseau horaire'), timezone),
          field(trAdmin('Langue par défaut'), defaultLocale),
        ]),
      ]),
    ]),
    el('div', { className: 'form-actions' }, [save]),
  )
}

function renderLinkCreate(): void {
  const kind = selectControl('website', linkKinds)
  const url = textInput('')
  const label = textInput('')
  const sortOrder = numberInput(0, 0, 99, '1')

  const create = actionButton(
    trAdmin('Ajouter le lien'),
    () => {
      void mutate(
        () =>
          apiMutate<{ id: string }>('POST', '/api/restaurant/links', {
            kind: kind.value,
            url: url.value.trim(),
            label: label.value,
            sortOrder: integerFrom(sortOrder, 'L’ordre'),
          }),
        trAdmin('Lien ajouté en brouillon.'),
      )
    },
    'button primary small',
  )
  create.setAttribute('data-restaurant-link-create-submit', '')

  linkCreateRoot.replaceChildren(
    el('div', { className: 'nested-card' }, [
      el('h4', { className: 'section-title', text: trAdmin('Nouveau lien') }),
      el('div', { className: 'form-grid' }, [
        field(trAdmin('Type de lien'), kind),
        field(trAdmin('URL HTTPS'), url),
        field(trAdmin('Libellé'), label),
        field('Ordre', sortOrder),
      ]),
      el('div', { className: 'form-actions' }, [create]),
    ]),
  )
}

function renderLinks(links: AdminRestaurantLink[]): void {
  linksRoot.replaceChildren()
  linksCount.textContent = `${links.length} lien(s)`
  if (links.length === 0) {
    linksRoot.append(el('p', { className: 'muted', text: trAdmin('Aucun lien officiel enregistré.') }))
    return
  }

  const sorted = [...links].sort((left, right) => left.sortOrder - right.sortOrder || left.id.localeCompare(right.id))
  for (const link of sorted) {
    const status =
      link.status === 'verified' || link.isVerified
        ? 'verified'
        : link.needsRechecking
          ? 'needs_rechecking'
          : 'unverified'

    const url = textInput(link.url)
    const label = textInput(link.label)
    const sortOrder = numberInput(link.sortOrder, 0, 99, '1')
    const save = actionButton(
      trAdmin('Enregistrer le lien'),
      () => {
        void mutate(
          () =>
            apiMutate<{ id: string }>('PATCH', `/api/restaurant/links/${encodeURIComponent(link.id)}`, {
              expectedVersion: link.version,
              url: url.value.trim(),
              label: label.value,
              sortOrder: integerFrom(sortOrder, 'L’ordre'),
            }),
          trAdmin('Lien enregistré en brouillon.'),
        )
      },
      'button primary small',
    )
    save.setAttribute('data-restaurant-link-save', link.id)

    const verification = verificationEditor(
      status === 'verified' ? 'verified' : status,
      link.verificationSource,
      `ce lien (${link.label || link.id})`,
    )
    const verify = actionButton(
      trAdmin('Appliquer la vérification'),
      () => {
        void mutate(
          () =>
            apiMutate<{ id: string }>('POST', `/api/restaurant/verification/links/${encodeURIComponent(link.id)}`, {
              expectedVersion: link.version,
              ...verification.read(),
            }),
          trAdmin('Vérification du lien enregistrée.'),
        )
      },
      'button secondary small',
    )
    verify.setAttribute('data-restaurant-link-verify', link.id)

    const verificationCard = el('div', {}, [
      verification.node,
      el('div', { className: 'form-actions' }, [verify]),
    ])

    linksRoot.append(
      editorShell(
        link.label || link.id,
        `${link.kind} · v${link.version}`,
        verificationBadge(status),
        [field(trAdmin('URL HTTPS'), url), field(trAdmin('Libellé'), label), field('Ordre', sortOrder)],
        [save],
        'data-restaurant-link',
        link.id,
        verificationCard,
      ),
    )
  }
}

function renderHours(hours: AdminRestaurantHour[]): void {
  hoursRoot.replaceChildren()
  hoursCount.textContent = `${hours.length} jour(s)`

  const sorted = [...hours].sort(
    (left, right) => left.dayOfWeek - right.dayOfWeek || left.periodIndex - right.periodIndex,
  )
  if (sorted.length === 0) {
    hoursRoot.append(el('p', { className: 'muted', text: trAdmin('Aucun horaire hebdomadaire enregistré.') }))
    hourCandidates = []
    renderVerificationPanel()
    return
  }

  const rows: Array<{
    hour: AdminRestaurantHour
    opens: HTMLInputElement
    closes: HTMLInputElement
    closed: { node: HTMLElement; input: HTMLInputElement }
    nextDay: { node: HTMLElement; input: HTMLInputElement }
  }> = []

  const list = el('div', { className: 'restaurant-hour-list' })
  for (const hour of sorted) {
    const opens = timeInput(minuteToTime(hour.opensMinute))
    const closes = timeInput(minuteToTime(hour.closesMinute))
    const closed = toggle(trAdmin('Fermé'), hour.isClosed)
    const nextDay = toggle(trAdmin('Fermeture après minuit'), hour.closesNextDay)
    const status =
      hour.status === 'verified' || hour.isVerified
        ? 'verified'
        : hour.needsRechecking
          ? 'needs_rechecking'
          : 'unverified'

    list.append(
      el('article', { className: 'editable-row', attrs: { 'data-restaurant-hour': hour.id } }, [
        el('div', { className: 'content-edit-head' }, [
          el('div', {}, [
            el('strong', { text: DAY_LABELS[hour.dayOfWeek] ?? `Jour ${hour.dayOfWeek + 1}` }),
            el('span', {
              className: 'list-row-meta',
              text: `${hour.id} · période ${hour.periodIndex + 1} · v${hour.version}`,
            }),
          ]),
          verificationBadge(status),
        ]),
        el('div', { className: 'form-grid' }, [
          field('Ouverture', opens),
          field('Fermeture', closes),
          el('div', { className: 'field-checkbox' }, [closed.node]),
          el('div', { className: 'field-checkbox' }, [nextDay.node]),
        ]),
      ]),
    )
    rows.push({ hour, opens, closes, closed, nextDay })
  }

  const save = actionButton(
    trAdmin('Enregistrer les sept horaires'),
    () => {
      void mutate(
        () => {
          if (rows.length !== 7) throw new Error(trAdmin('Les sept horaires hebdomadaires sont requis.'))
          const days = rows.map((row) => ({
            id: row.hour.id,
            expectedVersion: row.hour.version,
            dayOfWeek: row.hour.dayOfWeek,
            periodIndex: row.hour.periodIndex,
            opensMinute: row.closed.input.checked ? null : timeToMinute(row.opens.value, 'L’ouverture'),
            closesMinute: row.closed.input.checked ? null : timeToMinute(row.closes.value, trAdmin('La fermeture')),
            closesNextDay: row.nextDay.input.checked,
            isClosed: row.closed.input.checked,
          }))
          return apiMutate<{ ok?: boolean }>('PATCH', '/api/restaurant/hours', { days })
        },
        trAdmin('Horaires enregistrés en brouillon.'),
      )
    },
    'button primary',
  )
  save.setAttribute('data-restaurant-hours-save', '')

  hoursRoot.append(list, el('div', { className: 'form-actions' }, [save]))

  hourCandidates = sorted.map((hour) => ({
    id: hour.id,
    label: `${trAdmin(DAY_LABELS[hour.dayOfWeek] ?? `${trAdmin('Jour ')}${hour.dayOfWeek + 1}`)} · ${minuteToTime(hour.opensMinute) || trAdmin('fermé')}–${minuteToTime(hour.closesMinute) || ''}`,
  }))
  renderVerificationPanel()
}

function renderSpecialHourCreate(): void {
  const date = el('input', { className: 'input', type: 'date' })
  const opens = timeInput('')
  const closes = timeInput('')
  const closed = toggle(trAdmin('Fermé'), false)
  const nextDay = toggle(trAdmin('Fermeture après minuit'), false)
  const reason = textInput('')

  const create = actionButton(
    trAdmin('Ajouter l’horaire exceptionnel'),
    () => {
      void mutate(
        () =>
          apiMutate<{ id: string }>('POST', '/api/restaurant/special-hours', {
            date: date.value,
            opensMinute: closed.input.checked ? null : timeToMinute(opens.value, 'L’ouverture'),
            closesMinute: closed.input.checked ? null : timeToMinute(closes.value, trAdmin('La fermeture')),
            closesNextDay: nextDay.input.checked,
            isClosed: closed.input.checked,
            reason: reason.value,
          }),
        trAdmin('Horaire exceptionnel ajouté en brouillon.'),
      )
    },
    'button primary small',
  )
  create.setAttribute('data-restaurant-special-hour-create-submit', '')

  specialHourCreateRoot.replaceChildren(
    el('div', { className: 'nested-card' }, [
      el('h4', { className: 'section-title', text: trAdmin('Nouvel horaire exceptionnel') }),
      el('div', { className: 'form-grid' }, [
        field('Date', date),
        field('Ouverture', opens),
        field('Fermeture', closes),
        el('div', { className: 'field-checkbox' }, [closed.node]),
        el('div', { className: 'field-checkbox' }, [nextDay.node]),
        field('Motif', reason),
      ]),
      el('div', { className: 'form-actions' }, [create]),
    ]),
  )
}

function renderSpecialHours(items: AdminRestaurantSpecialHour[]): void {
  specialHoursRoot.replaceChildren()
  specialHoursCount.textContent = `${items.length} date(s)`
  if (items.length === 0) {
    specialHoursRoot.append(el('p', { className: 'muted', text: trAdmin('Aucun horaire exceptionnel enregistré.') }))
    specialHourCandidates = []
    renderVerificationPanel()
    return
  }

  const sorted = [...items].sort((left, right) => left.date.localeCompare(right.date))
  for (const item of sorted) {
    const opens = timeInput(minuteToTime(item.opensMinute))
    const closes = timeInput(minuteToTime(item.closesMinute))
    const closed = toggle(trAdmin('Fermé'), item.isClosed)
    const nextDay = toggle(trAdmin('Fermeture après minuit'), item.closesNextDay)
    const reason = textInput(item.reason)
    const status =
      item.status === 'verified' || item.isVerified
        ? 'verified'
        : item.needsRechecking
          ? 'needs_rechecking'
          : 'unverified'

    const save = actionButton(
      trAdmin('Enregistrer cet horaire'),
      () => {
        void mutate(
          () =>
            apiMutate<{ id: string }>('PATCH', `/api/restaurant/special-hours/${encodeURIComponent(item.id)}`, {
              expectedVersion: item.version,
              opensMinute: closed.input.checked ? null : timeToMinute(opens.value, 'L’ouverture'),
              closesMinute: closed.input.checked ? null : timeToMinute(closes.value, trAdmin('La fermeture')),
              closesNextDay: nextDay.input.checked,
              isClosed: closed.input.checked,
              reason: reason.value,
            }),
          trAdmin('Horaire exceptionnel enregistré en brouillon.'),
        )
      },
      'button primary small',
    )
    save.setAttribute('data-restaurant-special-hour-save', item.id)

    const archive = actionButton(
      trAdmin('Archiver cette date'),
      () => {
        void mutate(
          () =>
            apiMutate<{ id: string }>(
              'POST',
              `/api/restaurant/special-hours/${encodeURIComponent(item.id)}/archive`,
              { expectedVersion: item.version },
            ),
          trAdmin('Horaire exceptionnel archivé.'),
        )
      },
      'button danger small',
    )
    archive.setAttribute('data-restaurant-special-hour-archive', item.id)

    specialHoursRoot.append(
      editorShell(
        item.date,
        `${item.id} · v${item.version}`,
        verificationBadge(status),
        [
          field('Ouverture', opens),
          field('Fermeture', closes),
          el('div', { className: 'field-checkbox' }, [closed.node]),
          el('div', { className: 'field-checkbox' }, [nextDay.node]),
          field('Motif', reason),
        ],
        [save, archive],
        'data-restaurant-special-hour',
        item.id,
      ),
    )
  }

  specialHourCandidates = sorted.map((item) => ({
    id: item.id,
    label: `${item.date} · ${minuteToTime(item.opensMinute) || trAdmin('fermé')}–${minuteToTime(item.closesMinute) || ''}`,
  }))
  renderVerificationPanel()
}

function renderVerificationPanel(): void {
  const candidates = [...hourCandidates, ...specialHourCandidates]
  verificationRoot.replaceChildren()

  const choices: Array<{ id: string; input: HTMLInputElement }> = []
  const list = el('div', { className: 'verification-list' })
  if (candidates.length === 0) {
    list.append(el('p', { className: 'muted', text: trAdmin('Aucun horaire disponible pour la vérification.') }))
  }
  for (const candidate of candidates) {
    const input = el('input', { type: 'checkbox' })
    choices.push({ id: candidate.id, input })
    list.append(el('label', { className: 'checkbox verification-choice' }, [input, el('span', { text: candidate.label })]))
  }

  const status = selectControl('unverified', verificationStatuses)
  const source = textInput('')
  const notes = textInput('')
  const apply = actionButton(
    trAdmin('Appliquer la vérification aux horaires sélectionnés'),
    () => {
      void mutate(
        () => {
          const ids = choices.filter((choice) => choice.input.checked).map((choice) => choice.id)
          if (ids.length === 0) throw new Error(trAdmin('Sélectionnez au moins un horaire à vérifier.'))
          return apiMutate<{ ok?: boolean }>('POST', '/api/restaurant/verification/hours', {
            ids,
            ...verificationPayload(status.value, source.value, notes.value, trAdmin('les horaires sélectionnés')),
          })
        },
        trAdmin('Vérification des horaires enregistrée.'),
      )
    },
    'button secondary',
  )
  apply.setAttribute('data-restaurant-hours-verify', '')

  verificationRoot.append(
    list,
    el('div', { className: 'form-grid' }, [
      field(trAdmin('Statut de vérification'), status),
      field('Source', source, trAdmin('Obligatoire pour marquer comme vérifié.')),
      field('Notes', notes),
    ]),
    el('div', { className: 'form-actions' }, [apply]),
  )
}

function renderFacts(facts: AdminRestaurantFact[]): void {
  factsRoot.replaceChildren()
  factsCount.textContent = `${facts.length} fait(s)`
  if (facts.length === 0) {
    factsRoot.append(el('p', { className: 'muted', text: trAdmin('Aucun fait en attente de confirmation.') }))
    return
  }

  for (const fact of facts) {
    const statusValue = verificationStatuses.some((option) => option.value === fact.status)
      ? fact.status
      : 'unverified'
    const currentValue = textInput(fact.currentValue)
    const verification = verificationEditor(statusValue, fact.source, `ce fait (${fact.fieldName})`)
    const save = actionButton(
      trAdmin('Appliquer la vérification'),
      () => {
        void mutate(
          () =>
            apiMutate<{ id: string }>(
              'POST',
              `/api/restaurant/verification/facts/${encodeURIComponent(fact.id)}`,
              { expectedVersion: fact.version, currentValue: currentValue.value, ...verification.read() },
            ),
          trAdmin('Vérification du fait enregistrée.'),
        )
      },
      'button secondary small',
    )
    save.setAttribute('data-restaurant-fact-verify', fact.id)

    factsRoot.append(
      editorShell(
        fact.fieldName,
        `${fact.entityType}/${fact.entityId} · v${fact.version}`,
        verificationBadge(fact.status),
        [field(trAdmin('Valeur actuelle'), currentValue, trAdmin('Ne saisissez que des valeurs déjà observées.'))],
        [],
        'data-restaurant-fact',
        fact.id,
        el('div', {}, [verification.node, el('div', { className: 'form-actions' }, [save])]),
      ),
    )
  }
}

function render(state: AdminRestaurantState): void {
  renderDetails(state.details)
  renderLinkCreate()
  renderLinks(state.links)
  renderHours(state.hours)
  renderSpecialHourCreate()
  renderSpecialHours(state.specialHours)
  renderFacts(state.facts)
  renderVerificationPanel()
}

async function mutate(action: () => Promise<unknown>, successMessage: string): Promise<void> {
  setStatus(trAdmin('Enregistrement en cours…'))
  try {
    await action()
    setStatus(successMessage, 'success')
    await load()
  } catch (error) {
    reportError(error, () => void load())
  }
}

async function load(): Promise<void> {
  setStatus(trAdmin('Chargement des informations du restaurant…'))
  try {
    const state = await apiGet<AdminRestaurantState>('/api/restaurant')
    render(state)
    setStatus(trAdmin('Informations chargées. Vérifiez chaque donnée avant publication.'), 'success')
  } catch (error) {
    reportError(error, () => void load())
  }
}

reloadButton.addEventListener('click', () => void load())
void load()
