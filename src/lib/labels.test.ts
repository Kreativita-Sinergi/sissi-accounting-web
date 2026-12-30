import { describe, expect, it } from 'vitest'
import { documentStatusLabel, documentTypeLabel } from './labels'

describe('label kode', () => {
  it('menerjemahkan jenis dan status dokumen', () => {
    expect(documentTypeLabel('SALES_INVOICE')).toMatch(/faktur penjualan/i)
    expect(documentStatusLabel('DRAFT')).toBe('Draf')
  })
  it('tidak pernah menampilkan kode mentah untuk kode yang belum dikenal', () => {
    expect(documentTypeLabel('SOMETHING_NEW')).not.toMatch(/_/)
  })
})
