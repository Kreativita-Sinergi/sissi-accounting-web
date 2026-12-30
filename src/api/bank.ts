import { api } from './client'
import { notifyLedgerChanged } from '../lib/refresh'
import type { ApiEnvelope } from '../types/accounting'
import type { BankMatchCandidate, BankSummary, BankTransaction, StatementLine, StatementMapping, StatementPreview } from '../types/bank'

const data = async <T>(request: Promise<{ data: ApiEnvelope<T> }>) => (await request).data.data

/** Membaca berkas dari bank tanpa menyimpan apa pun. */
export function previewStatement(bankId: string, file: File, mapping?: StatementMapping) {
  const body = new FormData()
  body.append('file', file)
  if (mapping) body.append('mapping', JSON.stringify(mapping))
  return data<StatementPreview>(api.post(`/bank-accounts/${bankId}/transactions/preview`, body, { timeout: 60_000 }))
}

export const importStatement = (bankId: string, rows: StatementLine[]) =>
  data<BankTransaction[]>(api.post(`/bank-accounts/${bankId}/transactions/import`, {
    rows: rows.map(({ external_id, transaction_date, description, reference, amount }) => ({ external_id, transaction_date, description, reference, amount })),
  }, { timeout: 60_000 }))
export const listBankTransactions = (bankId: string) => data<BankTransaction[]>(api.get(`/bank-accounts/${bankId}/transactions`))
export const getBankSummary = (bankId: string, date?: string) => data<BankSummary>(api.get(`/bank-accounts/${bankId}/summary`, { params: date ? { date } : undefined }))
export const autoMatchBank = (bankId: string) => data<{ matched: number }>(api.post(`/bank-accounts/${bankId}/transactions/auto-match`))
export const deleteBankTransactions = (bankId: string, ids: string[]) => data<{ deleted: number }>(api.delete(`/bank-accounts/${bankId}/transactions`, { data: { transaction_ids: ids } }))
export const listMatchCandidates = (id: string) => data<BankMatchCandidate[]>(api.get(`/bank-transactions/${id}/candidates`))
export const matchBankTransaction = (id: string, journalId: string) => data(api.post(`/bank-transactions/${id}/match`, { journal_id: journalId }))
export const unmatchBankTransaction = (id: string) => data(api.post(`/bank-transactions/${id}/unmatch`))

export async function recordBankTransactions(bankId: string, input: { transaction_ids: string[]; account_id: string; contact_id: string | null; description: string }) {
  const value = await data<unknown[]>(api.post(`/bank-accounts/${bankId}/transactions/record`, input, { timeout: 60_000 }))
  notifyLedgerChanged()
  return value
}

export const reconcileBank = (bankId: string, input: { start_date: string; end_date: string; statement_end: string; transaction_ids: string[] }) =>
  data(api.post(`/bank-accounts/${bankId}/reconciliations`, input))
