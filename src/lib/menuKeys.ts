import type { KeyboardEvent } from 'react'

const entriesOf = (menu: HTMLElement) => [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])')]

export function focusFirstItem(menu: HTMLElement | null) {
  if (menu) entriesOf(menu)[0]?.focus({ preventScroll: true })
}

/** Panah atas/bawah berpindah antar pilihan menu, Tab menutupnya. */
export function menuKeyDown(event: KeyboardEvent<HTMLElement>, close: () => void) {
  if (event.key === 'Tab') { close(); return }
  const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
  if (!step) return
  event.preventDefault()
  const entries = entriesOf(event.currentTarget)
  const current = entries.indexOf(document.activeElement as HTMLButtonElement)
  entries[(current + step + entries.length) % entries.length]?.focus()
}
