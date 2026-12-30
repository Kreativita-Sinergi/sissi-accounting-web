import { describe, expect, it } from 'vitest'
import type { Account, AccountType } from '../types/accounting'
import { checkAccount, nextAccountCode, suggestAccountCode } from './accountNumber'

const account = (code: string, name: string, type: AccountType = 'ASSET'): Account => ({
  id: code, code, name, type, normal_balance: 'DEBIT', parent_id: null, system_key: null, is_system: false, is_active: true,
})
const chart = [account('1000', 'Kas'), account('1010', 'Bank'), account('1011', 'Bank BCA'), account('1200', 'Persediaan'), account('6000', 'Beban Operasional', 'EXPENSE')]

describe('nomor akun', () => {
  it('memberi nomor kosong setelah induk', () => {
    expect(suggestAccountCode(chart, 'ASSET', '1010')).toBe('1012')
  })
  it('memberi kelipatan sepuluh berikutnya tanpa induk', () => {
    expect(suggestAccountCode(chart, 'ASSET', null)).toBe('1210')
    expect(suggestAccountCode(chart, 'REVENUE', null)).toBe('4000')
  })
  it('tidak keluar dari kelompok tipenya', () => {
    expect(suggestAccountCode([account('1990', 'Aset lain')], 'ASSET', null)).toBe('1991')
  })
  it('menjaga nol di depan dan kode berhuruf', () => {
    expect(nextAccountCode([], '1-0009')).toBe('1-0010')
    expect(nextAccountCode([], 'KAS')).toBe('KAS-1')
  })
  it('menolak nomor kembar dan menyebut pemakainya', () => {
    expect(checkAccount(chart, { code: ' 1010 ', name: 'Bank Baru', type: 'ASSET' }).codeError).toContain('Bank')
    expect(checkAccount(chart, { id: '1010', code: '1010', name: 'Bank', type: 'ASSET' }).codeError).toBeNull()
  })
  it('hanya memperingatkan soal awalan dan nama kembar', () => {
    const result = checkAccount(chart, { code: '6010', name: 'kas', type: 'ASSET' })
    expect(result.codeError).toBeNull()
    expect(result.codeWarning).toContain('1')
    expect(result.nameWarning).toContain('1000')
  })
})
