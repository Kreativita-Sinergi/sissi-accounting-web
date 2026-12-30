/**
 * Kode dari server diterjemahkan di satu tempat ini. Pengguna tidak boleh
 * melihat SALES_INVOICE atau PARTIALLY_PAID; kode yang belum dikenal ditulis
 * sebagai kata biasa supaya tetap terbaca.
 */
function readable(code: string) {
  const text = code.replace(/[_.]+/g, ' ').trim().toLowerCase()
  return text ? text[0].toUpperCase() + text.slice(1) : '—'
}

const lookup = (labels: Record<string, string>) => (code: string | null | undefined) =>
  code ? labels[code] ?? labels[code.toUpperCase()] ?? readable(code) : '—'

export const documentTypeLabels: Record<string, string> = {
  SALES_QUOTE: 'Penawaran penjualan',
  SALES_ORDER: 'Pesanan penjualan',
  DELIVERY: 'Pengiriman barang',
  SALES_INVOICE: 'Faktur penjualan',
  SALES_RETURN: 'Retur penjualan',
  PURCHASE_REQUISITION: 'Permintaan pembelian',
  PURCHASE_ORDER: 'Pesanan pembelian',
  GOODS_RECEIPT: 'Penerimaan barang',
  PURCHASE_INVOICE: 'Faktur pembelian',
  PURCHASE_RETURN: 'Retur pembelian',
}
/** Nomor kas ikut diatur di Penomoran, tetapi bukan dokumen jual beli. */
export const documentTypeLabel = lookup({ ...documentTypeLabels, RECEIPT: 'Kas masuk', PAYMENT: 'Kas keluar', TRANSFER: 'Transfer kas & bank' })

export const documentStatusLabels: Record<string, string> = {
  DRAFT: 'Draf',
  PENDING_APPROVAL: 'Menunggu persetujuan',
  APPROVED: 'Disetujui',
  OPEN: 'Diajukan',
  PARTIAL: 'Sebagian selesai',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
}
export const documentStatusLabel = lookup(documentStatusLabels)

export const paymentStatusLabel = lookup({ OPEN: 'Belum dibayar', PARTIALLY_PAID: 'Dibayar sebagian', PAID: 'Lunas', VOID: 'Batal', CANCELLED: 'Batal' })
export const contactTypeLabel = lookup({ CUSTOMER: 'Pelanggan', SUPPLIER: 'Pemasok', BOTH: 'Pelanggan dan pemasok' })
export const reservationStatusLabel = lookup({ ACTIVE: 'Ditahan', RELEASED: 'Dilepas', CONSUMED: 'Terpakai', FULFILLED: 'Terpakai' })
export const requestStatusLabel = lookup({ PENDING: 'Menunggu', APPROVED: 'Disetujui', REJECTED: 'Ditolak', ACCEPTED: 'Diterima', EXPIRED: 'Kedaluwarsa', REVOKED: 'Dicabut' })
export const postingStatusLabel = lookup({ POSTED: 'Sudah dijurnal', DRAFT: 'Draf', COMPLETED: 'Selesai', VOID: 'Dibatalkan', REVERSED: 'Dibatalkan' })
export const resetPolicyLabel = lookup({ YEARLY: 'Tiap tahun', MONTHLY: 'Tiap bulan', NEVER: 'Tidak pernah' })
export const conditionModeLabel = lookup({ OR: 'Salah satu terpenuhi', AND: 'Keduanya terpenuhi' })
export const assetStatusLabel = lookup({ ACTIVE: 'Dipakai', DISPOSED: 'Sudah dilepas', FULLY_DEPRECIATED: 'Habis disusutkan' })
export const depreciationMethodLabel = lookup({ STRAIGHT_LINE: 'Garis lurus', DOUBLE_DECLINING: 'Saldo menurun berganda' })
export const paymentMethodLabel = lookup({ CASH: 'Kas', BANK: 'Bank', QRIS: 'QRIS', DEBIT_CARD: 'Kartu debit', CREDIT_CARD: 'Kartu kredit', E_WALLET: 'Dompet digital' })
export const roleLabel = lookup({ OWNER: 'Pemilik', ACCOUNTANT: 'Akuntan', FINANCE: 'Keuangan', AUDITOR: 'Auditor', READ_ONLY: 'Staf' })

export const movementLabel = lookup({
  OPENING: 'Stok awal', ADJUSTMENT: 'Penyesuaian', TRANSFER_IN: 'Pindah masuk', TRANSFER_OUT: 'Pindah keluar',
  DELIVERY: 'Barang keluar',
  RECEIPT: 'Barang masuk', RETURN_IN: 'Retur masuk', RETURN_OUT: 'Retur keluar',
  PRODUCTION_IN: 'Hasil produksi', PRODUCTION_OUT: 'Bahan dipakai',
})

export const sourceTypeLabel = lookup({
  MANUAL: 'Jurnal manual', MANUAL_JOURNAL: 'Jurnal manual', OPENING_BALANCE: 'Saldo awal', RECURRING_JOURNAL: 'Jurnal berulang', REVERSAL: 'Pembatalan',
  RECEIPT: 'Kas masuk', PAYMENT: 'Kas keluar', TRANSFER: 'Transfer kas', RECEIVABLE: 'Piutang', RECEIVABLE_PAYMENT: 'Pelunasan piutang',
  PAYABLE: 'Utang', PAYABLE_PAYMENT: 'Pembayaran utang', PAYROLL: 'Penggajian', WITHHOLDING_TAX: 'Bukti potong PPh', INVENTORY_ADJUSTMENT: 'Penyesuaian stok',
  EXPENSE: 'Beban', PURCHASE: 'Pembelian', SALES_INVOICE: 'Faktur penjualan', PURCHASE_INVOICE: 'Faktur pembelian',
})
export const mappingLabel = lookup({
  ACCOUNTS_RECEIVABLE: 'Piutang usaha', ACCOUNTS_PAYABLE: 'Utang usaha', CASH_OVER_SHORT: 'Selisih kas', COGS: 'Harga pokok penjualan',
  GOODS_RECEIVED_NOT_INVOICED: 'Barang diterima, belum ditagih', INPUT_TAX_RECEIVABLE: 'PPN masukan', TAX_PAYABLE: 'PPN keluaran',
  INVENTORY: 'Persediaan', OPERATING_EXPENSE: 'Beban operasional', SALES_DISCOUNT: 'Potongan penjualan', SALES_RETURN: 'Retur penjualan',
  SALES_REVENUE: 'Penjualan', SERVICE_CHARGE_REVENUE: 'Pendapatan biaya layanan',
  'PAYMENT:CASH': 'Pembayaran tunai', 'PAYMENT:BANK': 'Pembayaran lewat bank', 'PAYMENT:QRIS': 'Pembayaran QRIS',
  'PAYMENT:DEBIT_CARD': 'Pembayaran kartu debit', 'PAYMENT:CREDIT_CARD': 'Pembayaran kartu kredit', 'PAYMENT:E_WALLET': 'Pembayaran dompet digital',
})
export const sourceSystemLabel = lookup({ DEFAULT: 'Semua transaksi', SISSI_POS: 'Sissi Kasir', INVENTORY: 'Persediaan', ACCOUNTING: 'Accounting', MANUAL: 'Manual' })
export const projectStatusLabels: Record<string, string> = { PLANNED: 'Direncanakan', ACTIVE: 'Berjalan', ON_HOLD: 'Ditunda', COMPLETED: 'Selesai', CANCELLED: 'Dibatalkan' }
export const projectStatusLabel = lookup(projectStatusLabels)
