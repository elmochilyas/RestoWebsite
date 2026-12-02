import { getActiveAdminDict, type AdminUiDictionary } from './i18n'

type Child = Node | string | null | undefined | false

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: { className?: string; text?: string; attrs?: Record<string, string>; type?: string } = {},
  children: Child[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (options.className) node.className = options.className
  if (options.text !== undefined) node.textContent = options.text
  if (options.type && 'type' in node) (node as unknown as { type: string }).type = options.type
  for (const [name, value] of Object.entries(options.attrs ?? {})) {
    node.setAttribute(name, value)
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue
    node.append(typeof child === 'string' ? document.createTextNode(child) : child)
  }
  return node
}

export function actionButton(label: string, onClick: () => void, className = 'button secondary'): HTMLButtonElement {
  const button = el('button', { className, text: label, type: 'button' })
  button.addEventListener('click', onClick)
  return button
}

export function field(
  label: string,
  input: HTMLElement,
  hint?: string,
  className = 'field',
): HTMLLabelElement {
  return el('label', { className }, [
    el('span', { className: 'field-label', text: label }),
    input,
    hint ? el('span', { className: 'field-hint', text: hint }) : null,
  ])
}

export function textInput(value: string, options: { placeholder?: string; maxLength?: number } = {}): HTMLInputElement {
  const input = el('input', { className: 'input', type: 'text' })
  input.value = value
  if (options.placeholder) input.placeholder = options.placeholder
  if (options.maxLength) input.maxLength = options.maxLength
  return input
}

export function checkbox(checked: boolean, label: string): HTMLLabelElement {
  const input = el('input', { type: 'checkbox' })
  input.checked = checked
  return el('label', { className: 'checkbox' }, [input, el('span', { text: label })])
}

export function statusBanner(message: string, tone: 'info' | 'success' | 'error' = 'info'): HTMLElement {
  return el('div', { className: `status-banner ${tone}`, text: message, attrs: { role: 'status' } })
}

export function publicationStateLabel(status: string, customDict?: AdminUiDictionary): string {
  const dict = customDict ?? getActiveAdminDict()
  return dict.publicationStates[status] ?? status
}
