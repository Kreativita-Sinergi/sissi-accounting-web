import { describe, expect, it } from 'vitest'
import { fiscalYearStart, localToday, monthLabel, monthRange } from './period'
import { vatPercentOf } from './taxOptions'

describe('periode', () => {
  it('menulis nama bulan dalam bahasa Indonesia', () => expect(monthLabel('2026-04')).toBe('April 2026'))

  it('menghitung akhir bulan, termasuk kabisat', () => {
    expect(monthRange('2028-02')).toEqual({ month: '2028-02', start: '2028-02-01', end: '2028-02-29' })
  })
  it('memakai tanggal lokal', () => {
    expect(localToday(new Date(2026, 0, 5, 1))).toBe('2026-01-05')
  })
  it('mencari awal tahun buku berjalan', () => {
    expect(fiscalYearStart(4, new Date(2026, 1, 1))).toBe('2025-04-01')
    expect(fiscalYearStart(1, new Date(2026, 11, 30))).toBe('2026-01-01')
  })
})

describe('PPN dari dokumen sumber', () => {
  it('tetap 11 walau pajaknya dibulatkan ke rupiah', () => {
    expect(vatPercentOf([{ tax_minor: 3663, line_total_minor: 33_300 + 3663 }])).toBe('11')
    expect(vatPercentOf([{ tax_minor: 0, line_total_minor: 100 }])).toBe('0')
  })
  it('mengenali tarif campuran', () => {
    expect(vatPercentOf([{ tax_minor: 110, line_total_minor: 1110 }, { tax_minor: 0, line_total_minor: 1000 }])).toBe('5.50')
  })
})
