import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { filterSelectOptions } from '../lib/accounts'
import { Icon } from './Icon'
import { cx } from './ui'

export type SearchSelectOption = {
  value: string
  label: string
  code?: string
  name?: string
  searchText?: string
  disabled?: boolean
  badge?: string
}

type DropdownRect = {
  top?: number
  bottom?: number
  left: number
  width: number
  maxHeight: number
}

/**
 * Dropdown pencarian cepat (ketik kode atau nama akun/item langsung muncul).
 * Dirender melalui portal `position: fixed` agar tidak pernah terpotong oleh
 * kontainer tabel `.table-wrap` (`overflow-x: auto`) maupun modal.
 */
export function AccountSelect({
  options,
  value: controlledValue,
  defaultValue = '',
  onChange,
  name,
  placeholder = 'Pilih akun',
  searchPlaceholder = 'Ketik kode atau nama akun…',
  emptyOptionLabel,
  actionMode = false,
  disabled = false,
  required = false,
  ariaLabel,
  className,
}: {
  options: SearchSelectOption[]
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  name?: string
  placeholder?: string
  searchPlaceholder?: string
  /** Bila diisi, menampilkan opsi kosong di paling atas (mis. "— bukan aset —"). */
  emptyOptionLabel?: string
  /** Mode pencari cepat untuk menambah baris baru (nilai langsung direset setelah memilih). */
  actionMode?: boolean
  disabled?: boolean
  required?: boolean
  ariaLabel?: string
  className?: string
}) {
  const listboxId = useId()
  const isControlled = controlledValue !== undefined
  const [internalValue, setInternalValue] = useState(defaultValue)
  const currentValue = isControlled ? controlledValue : internalValue

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [rect, setRect] = useState<DropdownRect | null>(null)

  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const selected = useMemo(
    () => (actionMode ? undefined : options.find((option) => option.value === currentValue)),
    [actionMode, currentValue, options],
  )

  const filtered = useMemo(() => filterSelectOptions(options, query), [options, query])

  const selectableIndices = useMemo(() => {
    const indices: number[] = []
    filtered.forEach((item, idx) => {
      if (!item.disabled) indices.push(idx)
    })
    return indices
  }, [filtered])

  const updatePosition = useCallback(() => {
    const anchor = actionMode ? rootRef.current : triggerRef.current
    if (!anchor) return
    const box = anchor.getBoundingClientRect()
    const viewportHeight = window.innerHeight
    const viewportWidth = window.innerWidth
    const spaceBelow = viewportHeight - box.bottom - 12
    const spaceAbove = box.top - 12
    const flipUp = spaceBelow < 220 && spaceAbove > spaceBelow
    const width = Math.min(Math.max(box.width, 300), viewportWidth - 16)
    const left = Math.max(8, Math.min(box.left, viewportWidth - width - 8))

    if (flipUp) {
      setRect({
        bottom: viewportHeight - box.top + 4,
        left,
        width,
        maxHeight: Math.max(150, Math.min(280, spaceAbove - 44)),
      })
    } else {
      setRect({
        top: box.bottom + 4,
        left,
        width,
        maxHeight: Math.max(150, Math.min(280, spaceBelow - 44)),
      })
    }
  }, [actionMode])

  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
    if (!actionMode) {
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open, actionMode, updatePosition])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return
      setOpen(false)
      if (actionMode) setQuery('')
    }
    const onScrollOrResize = (event: Event) => {
      if (panelRef.current && event.target instanceof Node && panelRef.current.contains(event.target)) return
      updatePosition()
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('resize', onScrollOrResize)
    window.addEventListener('scroll', onScrollOrResize, true)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('resize', onScrollOrResize)
      window.removeEventListener('scroll', onScrollOrResize, true)
    }
  }, [open, actionMode, updatePosition])

  useEffect(() => {
    if (!open) return
    const firstEnabled = filtered.findIndex((option) => !option.disabled)
    if (!actionMode && currentValue && !query.trim()) {
      const currentIdx = filtered.findIndex((option) => option.value === currentValue && !option.disabled)
      setActiveIndex(currentIdx >= 0 ? currentIdx : Math.max(0, firstEnabled))
    } else {
      setActiveIndex(Math.max(0, firstEnabled))
    }
  }, [open, query, filtered, actionMode, currentValue])

  useEffect(() => {
    if (!open || !listRef.current) return
    const activeEl = listRef.current.querySelector<HTMLElement>(`[data-opt-idx="${activeIndex}"]`)
    activeEl?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, open])

  function commit(nextValue: string) {
    if (!isControlled) setInternalValue(nextValue)
    onChange?.(nextValue)
    setOpen(false)
    setQuery('')
    if (!actionMode) {
      requestAnimationFrame(() => triggerRef.current?.focus())
    }
  }

  function moveCursor(delta: 1 | -1) {
    if (selectableIndices.length === 0) return
    const pos = selectableIndices.indexOf(activeIndex)
    if (pos === -1) {
      setActiveIndex(selectableIndices[0])
      return
    }
    const nextPos = (pos + delta + selectableIndices.length) % selectableIndices.length
    setActiveIndex(selectableIndices[nextPos])
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) setOpen(true)
      else moveCursor(1)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) setOpen(true)
      else moveCursor(-1)
      return
    }
    if (event.key === 'Enter') {
      if (!open) {
        event.preventDefault()
        setOpen(true)
        return
      }
      event.preventDefault()
      event.stopPropagation()
      const picked = filtered[activeIndex]
      if (picked && !picked.disabled) {
        commit(picked.value)
      }
      return
    }
    if (event.key === 'Escape') {
      if (open) {
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
        setQuery('')
        if (!actionMode) triggerRef.current?.focus()
      }
    }
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      setQuery('')
      setOpen(true)
      return
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      setQuery(event.key)
      setOpen(true)
    }
  }

  const dropdown = open && rect && typeof document !== 'undefined'
    ? createPortal(
      <div
        ref={panelRef}
        className="account-select-popover"
        style={{
          position: 'fixed',
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          width: rect.width,
          zIndex: 9999,
        }}
      >
        {!actionMode && (
          <div className="account-select-search">
            <Icon name="search" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              autoComplete="off"
            />
            {query && (
              <button
                type="button"
                className="account-select-clear"
                onClick={() => { setQuery(''); inputRef.current?.focus() }}
                aria-label="Hapus pencarian"
              >
                <Icon name="close" />
              </button>
            )}
          </div>
        )}
        <div
          ref={listRef}
          id={listboxId}
          role="listbox"
          className="account-select-list"
          style={{ maxHeight: rect.maxHeight }}
        >
          {emptyOptionLabel && !query.trim() && (
            <button
              type="button"
              role="option"
              aria-selected={currentValue === ''}
              className={cx('account-select-option is-empty-option', currentValue === '' && 'is-selected')}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => commit('')}
            >
              <span>{emptyOptionLabel}</span>
            </button>
          )}
          {filtered.length === 0 ? (
            <p className="account-select-empty">Tidak ada akun yang cocok dengan “{query}”.</p>
          ) : (
            filtered.map((option, index) => {
              const isSelected = !actionMode && option.value === currentValue
              const isActive = index === activeIndex && !option.disabled
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  data-opt-idx={index}
                  disabled={option.disabled}
                  aria-selected={isSelected}
                  aria-disabled={option.disabled || undefined}
                  className={cx(
                    'account-select-option',
                    isActive && 'is-active',
                    isSelected && 'is-selected',
                    option.disabled && 'is-disabled',
                  )}
                  onMouseEnter={() => { if (!option.disabled) setActiveIndex(index) }}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => { if (!option.disabled) commit(option.value) }}
                >
                  <span className="account-select-option-main">
                    {option.code ? (
                      <>
                        <code className="account-select-code">{option.code}</code>
                        <span className="account-select-name">{option.name ?? option.label}</span>
                      </>
                    ) : (
                      <span className="account-select-name">{option.label}</span>
                    )}
                  </span>
                  {option.badge && <small className="account-select-badge">{option.badge}</small>}
                </button>
              )
            })
          )}
        </div>
      </div>,
      document.body,
    )
    : null

  if (actionMode) {
    return (
      <div ref={rootRef} className={cx('account-select-action', className)}>
        <Icon name="search" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={ariaLabel ?? placeholder}
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value)
            if (!open) setOpen(true)
          }}
          onKeyDown={handleSearchKeyDown}
        />
        {dropdown}
      </div>
    )
  }

  return (
    <div ref={rootRef} className={cx('account-select', className)}>
      {name && <input type="hidden" name={name} value={currentValue} required={required} />}
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel ?? placeholder}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        className={cx('account-select-trigger', !selected && 'is-placeholder', open && 'is-open')}
        onClick={() => {
          if (disabled) return
          if (open) {
            setOpen(false)
            setQuery('')
          } else {
            setQuery('')
            setOpen(true)
          }
        }}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="account-select-trigger-label">
          {selected ? selected.label : placeholder}
        </span>
        <Icon name="chevron" className="account-select-caret" />
      </button>
      {dropdown}
    </div>
  )
}
