export type BankTransactionStatus = 'UNMATCHED' | 'MATCHED' | 'RECONCILED'

/** Satu baris rekening koran yang sudah diimpor. Nilai negatif berarti uang keluar. */
export interface BankTransaction {
  id: string
  transaction_date: string
  description: string
  reference: string | null
  amount_minor: number
  status: BankTransactionStatus
  matched_journal_id: string | null
  matched_journal_number: string | null
}

/** Nomor kolom di berkas; -1 berarti kolom itu tidak ada. */
export interface StatementMapping {
  header_row: number
  date: number
  description: number
  amount: number
  direction: number
  debit: number
  credit: number
  balance: number
  reference: number
}

export interface StatementLine {
  line: number
  external_id: string
  transaction_date: string
  description: string
  reference: string | null
  amount: string
  amount_minor: number
  duplicate: boolean
}

export interface StatementPreview {
  columns: string[]
  sample: string[][]
  mapping: StatementMapping
  ready: boolean
  rows: StatementLine[]
  problems: Array<{ line: number; text: string; reason: string }>
  rounded: number
  direction_missing: boolean
}

export interface BankSummary {
  unmatched: number
  matched: number
  reconciled: number
  ledger_minor: number
  ledger_at: string
  last_imported: string
}

export interface BankMatchCandidate {
  transaction_id: string
  journal_id: string
  journal_number: string
  transaction_date: string
  description: string
  days_apart: number
}
