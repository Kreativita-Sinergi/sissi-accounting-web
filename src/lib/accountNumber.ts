import type { Account, AccountType } from '../types/accounting'

/** Awalan nomor yang lazim per tipe akun, sama dengan daftar akun bawaan. */
const prefixes: Record<AccountType, string> = {
  ASSET: '1', LIABILITY: '2', EQUITY: '3', REVENUE: '4', COGS: '5', EXPENSE: '6', OTHER_INCOME: '7', OTHER_EXPENSE: '8',
}

const sameCode = (left: string, right: string) => left.trim().toUpperCase() === right.trim().toUpperCase()

/** Nomor kosong pertama setelah `base` (1010 → 1011), melewati yang terpakai. */
export function nextAccountCode(accounts: Account[], base: string): string {
  const match = /^(.*?)(\d{1,15})$/.exec(base.trim())
  const [prefix, digits] = match ? [match[1], match[2]] : [`${base.trim()}-`, '0']
  const used = new Set(accounts.map((account) => account.code.toUpperCase()))
  let number = Number(digits)
  let candidate: string
  do {
    number += 1
    candidate = `${prefix}${String(number).padStart(digits.length, '0')}`
  } while (used.has(candidate.toUpperCase()))
  return candidate
}

/**
 * Saran nomor akun baru. Dengan induk: nomor setelah induk atau anak
 * terakhirnya. Tanpa induk: kelipatan sepuluh berikutnya dalam kelompok
 * tipenya, supaya masih ada ruang untuk anak akun.
 */
export function suggestAccountCode(accounts: Account[], type: AccountType, parentId: string | null): string {
  const parent = parentId ? accounts.find((account) => account.id === parentId) : undefined
  if (parent) return nextAccountCode(accounts, parent.code)
  const prefix = prefixes[type]
  const used = new Set(accounts.map((account) => account.code))
  const siblings = accounts
    .filter((account) => account.type === type && /^\d+$/.test(account.code) && account.code.startsWith(prefix))
    .map((account) => account.code)
  if (siblings.length === 0) return `${prefix}000`
  const width = Math.max(...siblings.map((code) => code.length))
  const highest = Math.max(...siblings.filter((code) => code.length === width).map(Number))
  let candidate = (Math.floor(highest / 10) + 1) * 10
  while (used.has(String(candidate))) candidate += 10
  // Kelompok penuh (mis. 1990 → 2000): pakai nomor kosong biasa.
  return String(candidate).startsWith(prefix) ? String(candidate) : nextAccountCode(accounts, String(highest))
}

export type AccountCheck = {
  /** Menghalangi penyimpanan. */
  codeError: string | null
  /** Sekadar peringatan; pengguna tetap boleh menyimpan. */
  codeWarning: string | null
  nameWarning: string | null
}

export function checkAccount(accounts: Account[], input: { id?: string; code: string; name: string; type: AccountType }): AccountCheck {
  const others = accounts.filter((account) => account.id !== input.id)
  const code = input.code.trim()
  const name = input.name.trim().toLowerCase()
  const taken = code ? others.find((account) => sameCode(account.code, code)) : undefined
  const twin = name ? others.find((account) => account.name.trim().toLowerCase() === name) : undefined
  const mismatch = /^[1-8]/.test(code) && !code.startsWith(prefixes[input.type])
  return {
    codeError: taken ? `Nomor ${taken.code} sudah dipakai ${taken.name}.` : null,
    codeWarning: !taken && mismatch ? `Akun bertipe ini biasanya berawalan ${prefixes[input.type]}.` : null,
    nameWarning: twin ? `Nama ini sama dengan akun ${twin.code} · ${twin.name}.` : null,
  }
}
