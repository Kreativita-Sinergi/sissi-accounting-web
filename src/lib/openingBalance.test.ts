import { describe, expect, it } from 'vitest'
import { openingLines, summarizeOpening, type OpeningRow } from './openingBalance'

const row = (key: number, accountId: string, side: OpeningRow['side'], amount: string): OpeningRow => ({ key, accountId, side, amount })

describe('saldo awal', () => {
  it('menyeimbangkan selisih ke akun Saldo Awal', () => {
    const lines = openingLines([row(1, 'kas', 'DEBIT', '5000000'), row(2, 'utang', 'CREDIT', '2000000')], 'ekuitas')
    expect(lines).toHaveLength(3)
    expect(lines[2]).toMatchObject({ account_id: 'ekuitas', debit: '0', credit: '3000000' })
  })
  it('tidak menambah penyeimbang bila sudah seimbang', () => {
    expect(openingLines([row(1, 'kas', 'DEBIT', '100'), row(2, 'modal', 'CREDIT', '100')], 'ekuitas')).toHaveLength(2)
  })
  it('memindahkan nilai minus ke posisi seberang', () => {
    const [line, balance] = openingLines([row(1, 'kas', 'DEBIT', '-250')], 'ekuitas')
    expect(line).toMatchObject({ debit: '0', credit: '250' })
    expect(balance).toMatchObject({ debit: '250', credit: '0' })
  })
  it('mengabaikan baris kosong dan menolak isian yang belum lengkap', () => {
    expect(summarizeOpening([row(1, 'kas', 'DEBIT', '')]).error).toContain('minimal satu')
    expect(summarizeOpening([row(1, '', 'DEBIT', '10')]).error).toContain('belum punya akun')
    expect(summarizeOpening([row(1, 'kas', 'DEBIT', '10'), row(2, 'kas', 'DEBIT', '5')]).error).toContain('dua kali')
    expect(summarizeOpening([row(1, 'kas', 'DEBIT', '10'), row(2, '', 'DEBIT', '0')])).toMatchObject({ filled: 1, error: null })
  })
})
