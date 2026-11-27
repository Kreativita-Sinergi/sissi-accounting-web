import type { Account, BankAccount } from '../types/accounting'

export type SelectableAccountOption = {
  value: string
  label: string
  code: string
  name: string
  searchText: string
  disabled?: boolean
  badge?: string
}

const CASH_BANK_NAME_PATTERN = /\b(kas|bank|petty\s*cash|giro|deposito)\b/i

/**
 * Menentukan apakah sebuah akun COA termasuk akun Kas/Bank yang dapat dipilih
 * sebagai rekening sumber/tujuan pada Kas Masuk, Kas Keluar, dan Transfer Kas.
 *
 * Selain akun sistem bawaan (`CASH`/`BANK`) dan rekening yang terdaftar pada
 * Register Bank, fungsi ini juga mengenali akun aset aktif bersaldo normal
 * Debit yang:
 * - ditandai kategori arus kas `CASH` (Kas dan setara kas),
 * - berada di bawah induk akun Kas/Bank, atau
 * - bernama Kas / Bank / Petty Cash / Giro (mis. `1001 · Kas Kecil`, `1011 · Bank BRI`).
 */
export function isCashOrBankAccount(
  account: Account,
  allAccounts: Account[],
  bankAccounts: BankAccount[],
): boolean {
  if (account.type !== 'ASSET' || !account.is_active || account.normal_balance === 'CREDIT') {
    return false
  }
  if (account.system_key === 'CASH' || account.system_key === 'BANK') return true
  if (account.cash_flow_category === 'CASH') return true
  if (bankAccounts.some((bank) => bank.account_id === account.id && bank.is_active !== false)) return true
  if (CASH_BANK_NAME_PATTERN.test(account.name)) return true

  const byId = new Map(allAccounts.map((item) => [item.id, item]))
  const visited = new Set<string>([account.id])
  let parentId = account.parent_id
  while (parentId && !visited.has(parentId)) {
    visited.add(parentId)
    const parent = byId.get(parentId)
    if (!parent) break
    if (
      parent.system_key === 'CASH' ||
      parent.system_key === 'BANK' ||
      parent.cash_flow_category === 'CASH' ||
      CASH_BANK_NAME_PATTERN.test(parent.name)
    ) {
      return true
    }
    parentId = parent.parent_id
  }

  return false
}

export function toAccountOptions(
  accounts: Account[],
  config?: {
    separator?: string
    disabledId?: string
    disabledBadge?: string
  },
): SelectableAccountOption[] {
  const separator = config?.separator ?? ' · '
  return accounts.map((account) => {
    const isDisabled = Boolean(config?.disabledId && account.id === config.disabledId)
    return {
      value: account.id,
      code: account.code,
      name: account.name,
      label: `${account.code}${separator}${account.name}`,
      searchText: `${account.code} ${account.name}`.toLowerCase(),
      disabled: isDisabled,
      badge: isDisabled ? config?.disabledBadge : undefined,
    }
  })
}

/**
 * Menyaring opsi berdasarkan kata kunci kode atau nama (mendukung banyak kata
 * dalam urutan apa pun) dan memprioritaskan kecocokan awalan kode/nama.
 */
export function filterSelectOptions<T extends { label: string; code?: string; name?: string; searchText?: string }>(
  options: T[],
  rawQuery: string,
): T[] {
  const trimmed = rawQuery.trim().toLowerCase()
  if (!trimmed) return options
  const terms = trimmed.split(/\s+/).filter(Boolean)

  const scored: Array<{ option: T; score: number }> = []
  for (const option of options) {
    const code = (option.code ?? '').toLowerCase()
    const name = (option.name ?? option.label).toLowerCase()
    const haystack = (option.searchText ?? `${code} ${name} ${option.label}`).toLowerCase()

    const matched = terms.every((term) => {
      if (/^\d+$/.test(term) && code) {
        return code.startsWith(term) || name.includes(term)
      }
      return haystack.includes(term)
    })
    if (!matched) continue

    let score = 3
    if (code === trimmed || name === trimmed) score = 0
    else if (code.startsWith(trimmed) || name.startsWith(trimmed)) score = 1
    else if (name.split(/\s+/).some((word) => word.startsWith(trimmed))) score = 2

    scored.push({ option, score })
  }

  return scored
    .sort((left, right) => left.score - right.score)
    .map((entry) => entry.option)
}
