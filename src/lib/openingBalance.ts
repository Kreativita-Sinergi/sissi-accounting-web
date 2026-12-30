import type { Account, JournalLineInput } from '../types/accounting'

export type OpeningRow = { key: number; accountId: string; side: 'DEBIT' | 'CREDIT'; amount: string }

/** Akun yang hampir selalu punya saldo saat pindah pembukuan. */
const usual = ['CASH', 'BANK', 'ACCOUNTS_RECEIVABLE', 'INVENTORY', 'ACCOUNTS_PAYABLE']
/** Akun yang rinciannya hidup di faktur atau barang, bukan di buku besar. */
const detailed = ['ACCOUNTS_RECEIVABLE', 'ACCOUNTS_PAYABLE', 'INVENTORY']

export function usualOpeningRows(accounts: Account[]): OpeningRow[] {
  const rows = usual
    .map((key) => accounts.find((account) => account.system_key === key))
    .filter((account): account is Account => Boolean(account))
  return rows.map((account, index) => ({ key: index + 1, accountId: account.id, side: account.normal_balance, amount: '' }))
}

export const isDetailed = (account?: Account) => Boolean(account?.system_key && detailed.includes(account.system_key))

const isFilled = (row: OpeningRow) => Number(row.amount) !== 0 && !Number.isNaN(Number(row.amount))

/**
 * Pembukuan tidak mengenal nominal negatif, jadi saldo minus dipindah ke
 * posisi seberangnya: kas −5.000.000 di Debit sama dengan 5.000.000 di Kredit.
 */
function normalized(row: OpeningRow) {
  const negative = row.amount.trim().startsWith('-')
  const side = negative ? (row.side === 'DEBIT' ? 'CREDIT' : 'DEBIT') : row.side
  return { ...row, side, amount: row.amount.replace(/^-\s*/, '') }
}

export type OpeningSummary = { filled: number; debit: number; credit: number; difference: number; error: string | null }

export function summarizeOpening(rows: OpeningRow[]): OpeningSummary {
  const filled = rows.filter(isFilled).map(normalized)
  const sum = (side: OpeningRow['side']) => filled.filter((row) => row.side === side).reduce((total, row) => total + Number(row.amount), 0)
  const debit = sum('DEBIT')
  const credit = sum('CREDIT')
  const orphan = filled.some((row) => !row.accountId)
  const seen = new Set<string>()
  const repeated = filled.some((row) => row.accountId && (seen.has(row.accountId) || !seen.add(row.accountId)))
  const error = filled.length === 0 ? 'Isi saldo minimal satu akun.'
    : orphan ? 'Ada nominal yang belum punya akun. Pilih akunnya atau kosongkan nominalnya.'
      : repeated ? 'Ada akun yang diisi dua kali. Gabungkan menjadi satu baris.'
        : null
  return { filled: filled.length, debit, credit, difference: Math.round((debit - credit) * 100) / 100, error }
}

/** Baris jurnal saldo awal; selisihnya diseimbangkan ke akun Saldo Awal. */
export function openingLines(rows: OpeningRow[], equityId: string): JournalLineInput[] {
  const lines: JournalLineInput[] = rows.filter(isFilled).map(normalized).map((row) => ({
    account_id: row.accountId,
    description: 'Saldo awal',
    debit: row.side === 'DEBIT' ? row.amount : '0',
    credit: row.side === 'CREDIT' ? row.amount : '0',
  }))
  const { difference } = summarizeOpening(rows)
  if (difference !== 0) {
    const amount = String(Math.abs(difference))
    lines.push({ account_id: equityId, description: 'Penyeimbang saldo awal', debit: difference < 0 ? amount : '0', credit: difference > 0 ? amount : '0' })
  }
  return lines
}
