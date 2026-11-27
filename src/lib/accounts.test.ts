import { describe, expect, it } from 'vitest'
import type { Account, BankAccount } from '../types/accounting'
import { filterSelectOptions, isCashOrBankAccount, toAccountOptions } from './accounts'

const makeAccount = (overrides: Partial<Account> & Pick<Account, 'id' | 'code' | 'name'>): Account => ({
  type: 'ASSET',
  normal_balance: 'DEBIT',
  parent_id: null,
  system_key: null,
  is_system: false,
  is_active: true,
  ...overrides,
})

describe('accounts helpers', () => {
  const accounts: Account[] = [
    makeAccount({ id: 'kas-utama', code: '1000', name: 'Kas', system_key: 'CASH', is_system: true }),
    makeAccount({ id: 'kas-kecil', code: '1001', name: 'Kas Kecil' }),
    makeAccount({ id: 'bank-induk', code: '1010', name: 'Bank', system_key: 'BANK', is_system: true }),
    makeAccount({ id: 'bank-bri', code: '1011', name: 'Bank BRI' }),
    makeAccount({ id: 'ewallet', code: '1015', name: 'Dompet Operasional', parent_id: 'kas-utama' }),
    makeAccount({ id: 'setara-kas', code: '1020', name: 'Dana Likuid', cash_flow_category: 'CASH' }),
    makeAccount({ id: 'sewa-dimuka', code: '1110', name: 'Sewa Dibayar Dimuka' }),
    makeAccount({ id: 'piutang', code: '1100', name: 'Piutang Usaha' }),
    makeAccount({ id: 'akum-penyusutan', code: '1310', name: 'Akumulasi Penyusutan Kas Register', normal_balance: 'CREDIT' }),
    makeAccount({ id: 'beban-gaji', code: '6100', name: 'Beban Gaji', type: 'EXPENSE' }),
  ]

  const bankAccounts: BankAccount[] = []

  it('recognizes system, custom Kas/Bank, cash_flow_category CASH, and child cash accounts while excluding non-cash assets', () => {
    const matchedIds = accounts
      .filter((account) => isCashOrBankAccount(account, accounts, bankAccounts))
      .map((account) => account.id)

    expect(matchedIds).toEqual([
      'kas-utama',
      'kas-kecil',
      'bank-induk',
      'bank-bri',
      'ewallet',
      'setara-kas',
    ])
  })

  it('keeps header cash account visible with an explanatory badge instead of hiding it silently', () => {
    const options = toAccountOptions(accounts, {
      disabledId: 'kas-utama',
      disabledBadge: 'Akun Kas/Bank aktif',
    })
    const kas = options.find((item) => item.value === 'kas-utama')
    expect(kas).toBeDefined()
    expect(kas?.disabled).toBe(true)
    expect(kas?.badge).toBe('Akun Kas/Bank aktif')
  })

  it('filters accounts by typed name or code without requiring scrolling', () => {
    const options = toAccountOptions(accounts)
    expect(filterSelectOptions(options, 'sewa').map((item) => item.code)).toEqual(['1110'])
    expect(filterSelectOptions(options, 'bri').map((item) => item.code)).toEqual(['1011'])
    expect(filterSelectOptions(options, '100').map((item) => item.code)).toEqual(['1000', '1001'])
    expect(filterSelectOptions(options, 'gaji beban').map((item) => item.code)).toEqual(['6100'])
  })
})
