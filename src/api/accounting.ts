import { api } from './client'
import { notifyLedgerChanged, notifyMasterChanged } from '../lib/refresh'
import { normalizeLines } from '../lib/journal'
import { getPaged, type PageRequest } from './paging'
import type {
  Account,
  AccountingSettings,
  ApiEnvelope,
  BalanceSheet,
  JournalLineInput,
  LedgerRow,
  Contact,
  OpenItem,
  BankAccount,
  AccountMapping,
  ProfitLoss,
  TrialBalance,
  LocalizationProfile, StatutoryTaxPeriod, PayrollRun, ManufacturingOrder, FXRate,
  AgingReport,
} from '../types/accounting'

export async function getSettings() {
  const { data } = await api.get<ApiEnvelope<AccountingSettings>>('/settings')
  return data.data
}
export async function updateSettings(input: { timezone: string; fiscal_year_start_month: number; enabled_modules: string[] }) { const { data } = await api.put<ApiEnvelope<AccountingSettings>>('/settings', input); return data.data }
/**
 * Saldo awal. Nominal minus dinormalkan lebih dulu (lihat `lib/journal.ts`):
 * saldo negatif berarti akunnya berada di sisi seberang, bukan angka negatif.
 */
export async function postOpeningBalance(input: { transaction_date: string; description: string; lines: JournalLineInput[] }) { const { data } = await api.post<ApiEnvelope<unknown>>('/opening-balances', { ...input, lines: normalizeLines(input.lines) }); notifyLedgerChanged(); return data.data }

export type OpeningBalance = { journal_id: string; journal_number: string; transaction_date: string; account_id: string; account_code: string; account_name: string; debit_minor: number; credit_minor: number }
export async function listOpeningBalances() { const { data } = await api.get<ApiEnvelope<OpeningBalance[]>>('/opening-balances'); return data.data ?? [] }
export async function getLocalization() { const { data } = await api.get<ApiEnvelope<LocalizationProfile>>('/localization/profile'); return data.data }
export async function saveLocalization(input: Partial<LocalizationProfile>) { const { data } = await api.put<ApiEnvelope<LocalizationProfile>>('/localization/profile', input); return data.data }
export async function listTaxPeriods() { const { data } = await api.get<ApiEnvelope<StatutoryTaxPeriod[]>>('/statutory/tax-periods'); return data.data }
export async function createTaxPeriod(input: Record<string, unknown>) { const { data } = await api.post<ApiEnvelope<StatutoryTaxPeriod>>('/statutory/tax-periods', input); return data.data }
export async function listPayrollRuns() { const { data } = await api.get<ApiEnvelope<PayrollRun[]>>('/payroll/runs'); return data.data }
export async function postPayroll(input: Record<string, unknown>) { const { data } = await api.post<ApiEnvelope<PayrollRun>>('/payroll/runs', input); return data.data }
export async function listManufacturingOrders() { const { data } = await api.get<ApiEnvelope<ManufacturingOrder[]>>('/manufacturing/orders'); return data.data }
export async function completeManufacturing(input: Record<string, unknown>) { const { data } = await api.post<ApiEnvelope<ManufacturingOrder>>('/manufacturing/orders/complete', input); notifyLedgerChanged(); return data.data }
export async function listFXRates() { const { data } = await api.get<ApiEnvelope<FXRate[]>>('/fx/rates'); return data.data }
export async function saveFXRate(input: Record<string, unknown>) { const { data } = await api.post<ApiEnvelope<FXRate>>('/fx/rates', input); return data.data }
export async function saveForeignBalance(input: Record<string, unknown>) { const { data } = await api.put<ApiEnvelope<unknown>>('/fx/balances', input); return data.data }
export async function remeasureFX(input: Record<string, unknown>) { const { data } = await api.post<ApiEnvelope<unknown>>('/fx/remeasurements', input); return data.data }

export async function getLedger(startDate: string, endDate: string, hideCancelled = false, accountId?: string) {
  const { data } = await api.get<ApiEnvelope<LedgerRow[]>>('/ledger', { params: { start_date: startDate, end_date: endDate, hide_cancelled: hideCancelled, account_id: accountId || undefined } })
  return data.data
}

export async function listContacts() {
  const { data } = await api.get<ApiEnvelope<Contact[]>>('/contacts')
  return data.data
}

export type ContactInput = { type: string; name: string; email?: string | null; phone?: string | null; tax_identifier?: string | null; address?: string | null; tax_id_type?: 'NPWP' | 'NIK'; tax_branch_code?: string | null; external_reference?: string | null }

export async function createContact(input: ContactInput) {
  const { data } = await api.post<ApiEnvelope<Contact>>('/contacts', input)
  notifyMasterChanged()
  return data.data
}

export async function updateContact(id: string, input: ContactInput) {
  const { data } = await api.put<ApiEnvelope<Contact>>(`/contacts/${id}`, input)
  notifyMasterChanged()
  return data.data
}

export async function setContactActive(id: string, isActive: boolean) {
  const { data } = await api.patch<ApiEnvelope<Contact>>(`/contacts/${id}/status`, { is_active: isActive })
  notifyMasterChanged()
  return data.data
}

export async function deleteContact(id: string) {
  const { data } = await api.delete<ApiEnvelope<Contact>>(`/contacts/${id}`)
  notifyMasterChanged()
  return data.data
}

export async function listReceivables() {
  const { data } = await api.get<ApiEnvelope<OpenItem[]>>('/receivables')
  return data.data
}

export async function listPayables() {
  const { data } = await api.get<ApiEnvelope<OpenItem[]>>('/payables')
  return data.data
}

export async function createOpenItem(kind: 'receivables' | 'payables', input: Record<string, unknown>) { const { data } = await api.post<ApiEnvelope<OpenItem>>(`/${kind}`, input); notifyLedgerChanged(); return data.data }
export async function allocateOpenItem(kind: 'receivables' | 'payables', id: string, input: Record<string, unknown>) { const { data } = await api.post<ApiEnvelope<OpenItem>>(`/${kind}/${id}/payments`, input); notifyLedgerChanged(); return data.data }
export async function getAging(asOf: string) { const { data } = await api.get<ApiEnvelope<AgingReport>>('/reports/aging', { params: { as_of: asOf } }); return data.data }

export async function createExpense(input: { transaction_date: string; description: string; amount: string; payment_method: string; expense_account_id: string }) {
  const { data } = await api.post<ApiEnvelope<unknown>>('/expenses', input)
  notifyLedgerChanged()
  return data.data
}

export async function listBankAccounts() {
  const { data } = await api.get<ApiEnvelope<BankAccount[]>>('/bank-accounts')
  return data.data
}

export type BankAccountInput = { account_id?: string; account_code?: string; account_name?: string; name: string; bank_name?: string | null; account_number?: string | null }

export async function createBankAccount(input: BankAccountInput) {
  const { data } = await api.post<ApiEnvelope<BankAccount>>('/bank-accounts', input)
  // Rekening baru bisa sekaligus membuat akunnya di daftar akun.
  notifyMasterChanged()
  return data.data
}

export async function updateBankAccount(id: string, input: BankAccountInput) {
  const { data } = await api.put<ApiEnvelope<BankAccount>>(`/bank-accounts/${id}`, input)
  return data.data
}

export async function setBankAccountActive(id: string, isActive: boolean) {
  const { data } = await api.patch<ApiEnvelope<BankAccount>>(`/bank-accounts/${id}/status`, { is_active: isActive })
  return data.data
}

export async function deleteBankAccount(id: string) {
  const { data } = await api.delete<ApiEnvelope<BankAccount>>(`/bank-accounts/${id}`)
  return data.data
}

export async function listMappings() {
  const { data } = await api.get<ApiEnvelope<AccountMapping[]>>('/integration/mappings')
  return data.data
}

export type Dimension = { id: string; code: string; name: string; is_active: boolean }
export type DimensionInput = { code: string; name: string }

export async function listDimensions() {
  const { data } = await api.get<ApiEnvelope<Dimension[]>>('/dimensions')
  return data.data
}

export async function createDimension(input: DimensionInput) {
  const { data } = await api.post<ApiEnvelope<Dimension>>('/dimensions', input)
  return data.data
}

export async function updateDimension(id: string, input: DimensionInput) {
  const { data } = await api.put<ApiEnvelope<Dimension>>(`/dimensions/${id}`, input)
  return data.data
}

export async function setDimensionActive(id: string, isActive: boolean) {
  const { data } = await api.patch<ApiEnvelope<Dimension>>(`/dimensions/${id}/status`, { is_active: isActive })
  return data.data
}

export async function deleteDimension(id: string) {
  const { data } = await api.delete<ApiEnvelope<Dimension>>(`/dimensions/${id}`)
  return data.data
}

export async function downloadExport(path: 'accounts' | 'ledger', startDate?: string, endDate?: string, hideCancelled = false) {
  const { data } = await api.get<Blob>(`/exports/${path}.csv`, {
    params: path === 'ledger' ? { start_date: startDate, end_date: endDate, hide_cancelled: hideCancelled } : undefined,
    responseType: 'blob',
  })
  const url = URL.createObjectURL(data)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = path === 'accounts' ? 'chart-of-accounts.csv' : 'general-ledger.csv'
  anchor.click()
  URL.revokeObjectURL(url)
}

export async function initializeAccounting() {
  const { data } = await api.post<ApiEnvelope<{ settings: AccountingSettings }>>(
    '/settings/initialize',
    {
      currency_code: 'IDR',
      currency_scale: 0,
      timezone: 'Asia/Jakarta',
      fiscal_year_start_month: 1,
      enabled_modules: [],
    },
  )
  return data.data.settings
}

export async function listAccounts() {
  const { data } = await api.get<ApiEnvelope<Account[]>>('/accounts')
  return data.data
}

export async function createAccount(input: { code: string; name: string; type: Account['type']; normal_balance?: Account['normal_balance']; parent_id: string | null }) {
  const { data } = await api.post<ApiEnvelope<Account>>('/accounts', input)
  return data.data
}

export async function updateAccount(id: string, input: { code: string; name: string; type: Account['type']; normal_balance?: Account['normal_balance']; parent_id: string | null }) {
  const { data } = await api.put<ApiEnvelope<Account>>(`/accounts/${id}`, input)
  return data.data
}

export async function setAccountActive(id: string, isActive: boolean) {
  const { data } = await api.patch<ApiEnvelope<Account>>(`/accounts/${id}/status`, { is_active: isActive })
  return data.data
}

export async function deleteAccount(id: string) {
  const { data } = await api.delete<ApiEnvelope<Account>>(`/accounts/${id}`)
  return data.data
}

export async function createJournal(input: {
  date: string
  description: string
  lines: JournalLineInput[]
}) {
  const { data } = await api.post<ApiEnvelope<unknown>>('/journals', {
    transaction_date: input.date,
    description: input.description,
    post: true,
    lines: normalizeLines(input.lines),
  })
  notifyLedgerChanged()
  return data.data
}

/**
 * Mengubah isi jurnal yang sudah diposting. Backend membatalkan jurnal lama dan
 * memposting penggantinya dalam satu transaksi, jadi tidak ada keadaan antara
 * di mana saldo jurnal lama sudah hilang tetapi penggantinya belum ada.
 * Wewenangnya sama dengan penghapusan: `accounting.journal.reverse`.
 */
export async function amendJournal(id: string, input: {
  date: string
  description: string
  lines: JournalLineInput[]
}) {
  const { data } = await api.post<ApiEnvelope<unknown>>(`/journals/${id}/amend`, {
    transaction_date: input.date,
    description: input.description,
    lines: normalizeLines(input.lines),
  })
  notifyLedgerChanged()
  return data.data
}

/**
 * Membatalkan satu jurnal yang sudah diposting. Jurnal terposting tidak pernah
 * dihapus dari buku besar — backend membuat jurnal `RV-…` berisi kebalikan
 * setiap barisnya, sehingga saldo akun kembali seperti sebelum jurnal itu ada
 * dan jejak auditnya tetap utuh. Hanya peran dengan wewenang
 * `accounting.journal.reverse` yang diizinkan.
 */
export async function reverseJournal(id: string, input: { date: string; description: string }) {
  const { data } = await api.post<ApiEnvelope<unknown>>(`/journals/${id}/reverse`, {
    transaction_date: input.date,
    description: input.description,
  })
  notifyLedgerChanged()
  return data.data
}

type ReportName = 'trial-balance' | 'profit-loss' | 'balance-sheet'

export async function getReport<T extends TrialBalance | ProfitLoss | BalanceSheet>(
  name: ReportName,
  startDate: string,
  endDate: string,
) {
  const { data } = await api.get<ApiEnvelope<T>>(`/reports/${name}`, {
    params: { start_date: startDate, end_date: endDate },
  })
  return data.data
}

/** Chart of accounts dengan paginasi, pengurutan, dan pencarian server-side. */
export const listAccountsPaged = (request: PageRequest) => getPaged<Account>('/accounts', request)
