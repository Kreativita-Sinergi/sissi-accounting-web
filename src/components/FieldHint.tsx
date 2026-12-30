import type { ReactNode } from 'react'
import { cx } from './ui'

/** Keterangan kecil di bawah isian; nada galat dibaca pembaca layar. */
export function FieldHint({ id, tone = 'neutral', children }: { id?: string; tone?: 'neutral' | 'warning' | 'error'; children: ReactNode }) {
  return <small id={id} className={cx('field-hint', tone !== 'neutral' && `is-${tone}`)} role={tone === 'error' ? 'alert' : undefined}>{children}</small>
}
