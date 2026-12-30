import type { AuditLog } from '../types/operations'
import { formatDate } from './money'

/**
 * Log audit menyimpan perubahan sebagai metode dan alamat API. Pembaca log
 * adalah pemilik usaha, jadi alamat itu diterjemahkan menjadi kalimat.
 */

/** Potongan alamat yang paling khas lebih dulu; yang pertama cocok dipakai. */
const resources: Array<[pattern: string, label: string, entity: string]> = [
  ['auth/mfa', 'verifikasi dua langkah', 'Keamanan'],
  ['organization/access-rules', 'hak akses', 'Pengaturan'],
  ['organization/members', 'anggota tim', 'Pengguna'],
  ['organization/invitations', 'undangan', 'Pengguna'],
  ['organization/security', 'keamanan masuk', 'Keamanan'],
  ['organization/profile', 'info perusahaan', 'Perusahaan'],
  ['organization/branches', 'cabang', 'Perusahaan'],
  ['integration/mappings', 'akun otomatis', 'Pengaturan'],
  ['document-sequences', 'format nomor dokumen', 'Pengaturan'],
  ['approval-policies', 'aturan persetujuan', 'Persetujuan'],
  ['approvals', 'persetujuan', 'Persetujuan'],
  ['api-keys', 'kunci API', 'Integrasi'],
  ['webhooks', 'webhook', 'Integrasi'],
  ['billing', 'langganan', 'Langganan'],
  ['subscriptions', 'langganan', 'Langganan'],
  ['fixed-asset-sources', 'kartu aset', 'Aset tetap'],
  ['fixed-assets', 'aset tetap', 'Aset tetap'],
  ['bank-transactions', 'mutasi bank', 'Kas & bank'],
  ['bank-accounts', 'rekening bank', 'Kas & bank'],
  ['cash-transactions', 'transaksi kas', 'Kas & bank'],
  ['inventory/adjustments', 'penyesuaian stok', 'Persediaan'],
  ['inventory/transfers', 'pemindahan stok', 'Persediaan'],
  ['inventory/stock-opname', 'hasil hitung stok', 'Persediaan'],
  ['inventory/reservations', 'stok yang ditahan', 'Persediaan'],
  ['inventory-valuations', 'nilai persediaan', 'Persediaan'],
  ['item-categories', 'kategori barang', 'Barang & jasa'],
  ['item-brands', 'merek barang', 'Barang & jasa'],
  ['items', 'barang atau jasa', 'Barang & jasa'],
  ['units', 'satuan barang', 'Barang & jasa'],
  ['warehouses', 'gudang', 'Persediaan'],
  ['fx/', 'kurs mata uang', 'Mata uang'],
  ['tax/coretax', 'file Coretax', 'Pajak'],
  ['tax/withholdings', 'bukti potong PPh', 'Pajak'],
  ['tax/fiscal', 'rekonsiliasi fiskal', 'Pajak'],
  ['tax', 'pengaturan pajak', 'Pajak'],
  ['localization', 'identitas pajak', 'Pajak'],
  ['statutory', 'masa pajak', 'Pajak'],
  ['fiscal-periods', 'tutup buku', 'Periode'],
  ['periods', 'kunci periode', 'Periode'],
  ['opening-balances', 'saldo awal', 'Jurnal'],
  ['recurring-journals', 'jurnal berulang', 'Jurnal'],
  ['journals', 'jurnal', 'Jurnal'],
  ['imports', 'impor data', 'Impor'],
  ['accounts', 'akun', 'Daftar akun'],
  ['attachments', 'lampiran', 'Lampiran'],
  ['dimension', 'departemen', 'Perusahaan'],
  ['projects', 'proyek', 'Proyek'],
  ['budgets', 'anggaran', 'Anggaran'],
  ['contacts', 'pelanggan atau pemasok', 'Kontak'],
  ['documents', 'dokumen', 'Penjualan & pembelian'],
  ['receivables', 'piutang', 'Piutang'],
  ['payables', 'utang', 'Utang'],
  ['expenses', 'beban', 'Beban'],
  ['purchases', 'pembelian', 'Pembelian'],
  ['payroll', 'penggajian', 'Penggajian'],
  ['manufacturing', 'produksi', 'Produksi'],
  ['onboarding', 'persiapan awal', 'Pengaturan'],
  ['settings', 'pengaturan pembukuan', 'Pengaturan'],
]

/** Langkah di ujung alamat yang artinya lebih tepat daripada tambah/ubah. */
const steps: Array<[pattern: RegExp, sentence: (label: string) => string]> = [
  [/\/(receivables|payables)\/[^/]+\/payments$/, (label) => `Mencatat pembayaran ${label}`],
  [/\/void$/, (label) => `Membatalkan ${label}`],
  [/\/reverse$/, (label) => `Membatalkan ${label}`],
  [/\/revoke$/, (label) => `Mencabut ${label}`],
  [/\/release$/, (label) => `Melepas ${label}`],
  [/\/decision$/, () => 'Memutuskan persetujuan'],
  [/\/transition$/, (label) => `Mengubah status ${label}`],
  [/\/status$/, (label) => `Mengaktifkan atau menonaktifkan ${label}`],
  [/\/role$/, () => 'Mengubah peran anggota tim'],
  [/\/password-reset$/, () => 'Membuat tautan kata sandi baru'],
  [/\/transactions\/import$/, () => 'Mengimpor mutasi bank'],
  [/\/transactions\/preview$/, () => 'Membaca berkas mutasi bank'],
  [/\/transactions\/auto-match$/, () => 'Mencocokkan mutasi bank otomatis'],
  [/\/transactions\/record$/, () => 'Mencatat mutasi bank ke pembukuan'],
  [/\/bank-accounts\/[^/]+\/transactions$/, () => 'Menghapus mutasi bank'],
  [/\/reconciliations$/, () => 'Menyelesaikan rekonsiliasi bank'],
  [/\/match$/, (label) => `Mencocokkan ${label}`],
  [/\/unmatch$/, (label) => `Melepas pasangan ${label}`],
  [/\/depreciations$/, () => 'Menyusutkan aset tetap'],
  [/\/disposal$/, () => 'Melepas aset tetap'],
  [/\/revaluations$/, () => 'Menilai ulang aset tetap'],
  [/\/estimate-changes$/, () => 'Mengubah umur aset tetap'],
  [/\/remeasurements$/, () => 'Menjurnal selisih kurs'],
  [/\/settings\/initialize$/, () => 'Mengaktifkan pembukuan'],
  [/\/fiscal-periods\/close$/, () => 'Menutup buku tahunan'],
  [/\/periods\/lock$/, () => 'Mengunci periode'],
  [/\/imports\//, () => 'Mengimpor data dari Excel'],
  [/\/tax\/coretax\//, () => 'Membuat file Coretax'],
  [/\/billing\/checkout$/, () => 'Membuat tagihan langganan'],
]

const actions: Record<string, string> = {
  JOURNAL_CREATED: 'Membuat jurnal', JOURNAL_POSTED: 'Memposting jurnal', JOURNAL_REVERSED: 'Membatalkan jurnal', JOURNAL_AMENDED: 'Mengubah jurnal',
  PERIOD_LOCKED: 'Mengunci periode', FISCAL_PERIOD_CLOSED: 'Menutup buku tahunan', BANK_RECONCILED: 'Mencocokkan mutasi bank',
  EXPENSE_RECORDED: 'Mencatat beban', PURCHASE_RECORDED: 'Mencatat pembelian', PAYABLE_CREATED: 'Mencatat utang', RECEIVABLE_CREATED: 'Mencatat piutang',
  PAYABLE_PAYMENT_ALLOCATED: 'Mencatat pembayaran utang', RECEIVABLE_PAYMENT_ALLOCATED: 'Mencatat pelunasan piutang',
  PAYROLL_POSTED: 'Mencatat penggajian', MANUFACTURING_COMPLETED: 'Menyelesaikan produksi', FX_REMEASURED: 'Menjurnal selisih kurs',
  WITHHOLDING_TAX_CREATED: 'Mencatat bukti potong PPh', TAX_MODULES_UPDATED: 'Mengubah pengaturan pajak',
}
const entities: Record<string, string> = {
  JOURNAL_ENTRY: 'Jurnal', ACCOUNTING_PERIOD: 'Periode', FISCAL_PERIOD: 'Periode', RECONCILIATION: 'Kas & bank', EXPENSE: 'Beban', PURCHASE: 'Pembelian',
  PAYABLE: 'Utang', RECEIVABLE: 'Piutang', PAYROLL_RUN: 'Penggajian', MANUFACTURING_ORDER: 'Produksi', FX_REMEASUREMENT_RUN: 'Mata uang',
  WITHHOLDING_TAX: 'Pajak', ACCOUNTING_SETTING: 'Pajak',
}
const fields: Record<string, string> = {
  journal_number: 'Nomor jurnal', reversal_number: 'Jurnal pembatal', replacement_number: 'Jurnal pengganti', amends_number: 'Menggantikan jurnal',
  number: 'Nomor', amount: 'Nominal', total: 'Total', description: 'Keterangan', reason: 'Alasan', transaction_date: 'Tanggal', reversal_date: 'Tanggal pembatalan',
  period_start: 'Awal periode', period_end: 'Akhir periode', payment_date: 'Tanggal bayar', due_date: 'Jatuh tempo',
}
/** Rincian teknis yang tidak berarti apa pun bagi pembaca log. */
const hidden = new Set(['source', 'path', 'method', 'status', 'request_id'])

const readable = (code: string) => {
  const words = code.toLowerCase().replaceAll('_', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}
/** Tanggal dari server (2026-12-30) dibaca sebagai tanggal biasa. */
const readableValue = (value: unknown) => /^\d{4}-\d{2}-\d{2}(T.*)?$/.test(String(value)) ? formatDate(String(value)) : String(value)
const matchOf = (log: AuditLog) => {
  const path = `${log.metadata?.path ?? ''}/`
  return resources.find(([pattern]) => path.includes(`/${pattern}`))
}

/** Satu kalimat: apa yang dilakukan orang itu. */
export function activityAction(log: AuditLog): string {
  const path = String(log.metadata?.path ?? '')
  if (!path) return actions[log.action] ?? readable(log.action)
  const label = matchOf(log)?.[1] ?? 'data'
  const step = steps.find(([pattern]) => pattern.test(path))
  if (step) return step[1](label)
  if (log.action === 'API_DELETE') return `Menghapus ${label}`
  return `${log.action === 'API_CREATE' ? 'Menambahkan' : 'Mengubah'} ${label}`
}

/** Bagian aplikasi tempat perubahan terjadi. */
export function activityArea(log: AuditLog): string {
  return matchOf(log)?.[2] ?? entities[log.entity_type] ?? readable(log.entity_type)
}

export function activityFields(log: AuditLog): Array<[label: string, value: string]> {
  return Object.entries(log.metadata ?? {})
    .filter(([key, value]) => !hidden.has(key) && !key.endsWith('_id') && value !== '' && value !== null)
    .map(([key, value]) => [fields[key] ?? readable(key), readableValue(value)])
}

/** Aksi yang menghapus atau membatalkan data; ditandai agar mudah ditemukan. */
export const isDestructive = (log: AuditLog) => log.action === 'JOURNAL_REVERSED' || log.action === 'API_DELETE' || /\/(void|reverse|disposal)$/.test(String(log.metadata?.path ?? ''))
