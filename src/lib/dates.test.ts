import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatRate, rateToFraction } from './money'
import { relativeTime } from './notifications'
import { fiscalYearStart, localToday, monthRange } from './period'

describe('tanggal mengikuti jam setempat', () => {
  // Pukul 06.00 WIB masih tanggal sebelumnya menurut UTC.
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 30, 6, 0)) })
  afterEach(() => { vi.useRealTimers() })

  it('memakai tanggal hari ini, bukan tanggal UTC', () => {
    expect(localToday()).toBe('2026-12-30')
  })
  it('menghitung jarak hari dari tanggal', () => {
    expect(relativeTime('2026-12-30')).toBe('hari ini')
    expect(relativeTime('2026-12-31')).toBe('besok')
    expect(relativeTime('2026-12-29')).toBe('kemarin')
    expect(relativeTime('2026-12-20')).toBe('10 hari lalu')
    expect(relativeTime(undefined)).toBe('')
  })
  it('menutup rentang bulan pada hari terakhirnya', () => {
    expect(JSON.stringify(monthRange('2028-02'))).toContain('2028-02-29')
  })
  it('memulai tahun buku di tahun lalu bila bulannya belum tiba', () => {
    expect(fiscalYearStart(4, new Date(2026, 1, 10))).toBe('2025-04-01')
  })
})

describe('kurs', () => {
  it('menjadi pecahan persis dan terbaca lagi dengan format Indonesia', () => {
    const rate = rateToFraction('16500.25')
    expect(rate).toEqual({ numerator: 1650025, denominator: 100 })
    expect(formatRate(rate.numerator, rate.denominator)).toBe('16.500,25')
    expect(rateToFraction('16500')).toEqual({ numerator: 16500, denominator: 1 })
  })
})
