import type { ImportKind } from '../api/imports'
import { requestTab } from './menu'

export const IMPORT_EVENT = 'sissi:import-kind'
let pending: ImportKind | null = null

/** Membuka Impor Data langsung pada jenis data yang sedang dikerjakan. */
export function openImport(kind: ImportKind) {
  pending = kind
  requestTab('settings.import')
  window.dispatchEvent(new CustomEvent<ImportKind>(IMPORT_EVENT, { detail: kind }))
}

/** Dibaca sekali saat halaman impor baru dibuka. */
export function takeImportTarget(): ImportKind | null {
  const kind = pending
  pending = null
  return kind
}
