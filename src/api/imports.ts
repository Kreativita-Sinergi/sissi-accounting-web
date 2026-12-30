import { api } from './client'
import { localToday } from '../lib/period'
import { downloadBlob } from '../lib/download'
import { notifyLedgerChanged, notifyMasterChanged } from '../lib/refresh'
import type { ApiEnvelope } from '../types/accounting'
import type { ImportResult } from '../types/reports'

export const IMPORT_KINDS = ['accounts', 'units', 'warehouses', 'items', 'contacts', 'opening-balances'] as const
export type ImportKind = (typeof IMPORT_KINDS)[number]

export async function downloadImportTemplate(kind: ImportKind) {
  await downloadBlob(() => api.get(`/imports/templates/${kind}`, { responseType: 'blob' }), `template-${kind}.xlsx`)
}

export async function uploadImport(kind: ImportKind, file: File, effectiveDate?: string) {
  const body = new FormData()
  body.append('file', file)
  const { data } = await api.post<ApiEnvelope<ImportResult>>(`/imports/files/${kind}`, body, {
    params: effectiveDate ? { effective_date: effectiveDate } : undefined,
  })
  if (kind === 'opening-balances') notifyLedgerChanged()
  notifyMasterChanged()
  return data.data
}

/** Semua data pembukuan dalam satu Excel. Buku besar yang panjang butuh waktu lebih lama. */
export async function downloadAllData() {
  await downloadBlob(() => api.get('/exports/all.xlsx', { responseType: 'blob', timeout: 180_000 }), `sissi-semua-data-${localToday()}.xlsx`)
}
