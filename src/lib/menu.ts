import type { IconName } from '../components/Icon'

/**
 * Struktur menu mengikuti Accurate Online (Bagian 03 spesifikasi): icon rail
 * sepuluh modul, dan setiap modul membuka flyout berisi ubin. Satu ubin = satu
 * halaman = satu tab dokumen.
 */
export type PageKey = string

export type TileGroup = 'transaction' | 'master' | 'setting' | 'report'

/**
 * Wewenang semu untuk halaman yang selalu boleh dibuka siapa pun — notifikasi
 * dan bantuan tidak memuat data yang perlu dibatasi peran.
 */
export const PUBLIC_PERMISSION = 'public'

export type MenuTile = {
  key: PageKey
  label: string
  icon: IconName
  group: TileGroup
  hint: string
  /** Permission yang harus dimiliki peran untuk membuka halaman ini. */
  view: string
  /** Permission untuk membuat atau mengubah data pada halaman ini. */
  write: string
  /** Bagian pajak yang harus dinyalakan agar ubin tampil di menu. */
  feature?: TaxFeature
  /** Layarnya belum jadi: tidak ditampilkan di menu, pencarian, dan panduan. */
  planned?: boolean
}

/** Tiga bagian pajak yang dinyalakan sendiri-sendiri di Pengaturan Pajak. */
export type TaxFeature = 'vat' | 'withholding' | 'fiscal'

export type MenuModule = {
  id: string
  label: string
  icon: IconName
  tiles: MenuTile[]
}

/**
 * Wewenang bawaan per modul, memakai nama permission yang sama persis dengan
 * yang dipakai router backend. Halaman yang menyimpang dari bawaan modulnya
 * dicatat di `tileOverrides`.
 */
const modulePermissions: Record<string, { view: string; write: string }> = {
  settings: { view: 'accounting.settings.manage', write: 'accounting.settings.manage' },
  company: { view: 'accounting.settings.manage', write: 'accounting.settings.manage' },
  'general-ledger': { view: 'accounting.reports.view', write: 'accounting.journal.create' },
  'cash-bank': { view: 'accounting.bank.view', write: 'accounting.bank.manage' },
  sales: { view: 'accounting.documents.view', write: 'accounting.documents.manage' },
  purchase: { view: 'accounting.documents.view', write: 'accounting.documents.manage' },
  inventory: { view: 'accounting.inventory.view', write: 'accounting.inventory.manage' },
  'fixed-asset': { view: 'accounting.assets.manage', write: 'accounting.assets.manage' },
  tax: { view: 'accounting.localization.view', write: 'accounting.localization.manage' },
  reports: { view: 'accounting.reports.view', write: 'accounting.reports.view' },
}

const tileOverrides: Record<PageKey, Partial<{ view: string; write: string }>> = {
  'settings.activity': { view: 'accounting.audit.view' },
  'company.dashboard': { view: 'accounting.reports.view' },
  'company.monitor': { view: 'accounting.reports.view' },
  'company.project': { view: 'accounting.reports.view', write: 'accounting.dimensions.manage' },
  'company.currency': { view: 'accounting.fx.view', write: 'accounting.fx.manage' },
  'gl.account': { view: 'accounting.coa.manage', write: 'accounting.coa.manage' },
  'gl.budget': { write: 'accounting.budgets.manage' },
  'gl.period': { write: 'accounting.period.close' },
  'sales.customer': { view: 'accounting.contacts.view', write: 'accounting.contacts.manage' },
  'purchase.vendor': { view: 'accounting.contacts.view', write: 'accounting.contacts.manage' },
  'sales.receipt': { view: 'accounting.receivables.view', write: 'accounting.receivables.manage' },
  'purchase.payment': { view: 'accounting.payables.view', write: 'accounting.payables.manage' },
  'inventory.joborder': { view: 'accounting.manufacturing.view', write: 'accounting.manufacturing.manage' },
  'inventory.material': { view: 'accounting.manufacturing.view', write: 'accounting.manufacturing.manage' },
  'inventory.rollover': { view: 'accounting.manufacturing.view', write: 'accounting.manufacturing.manage' },
  'tax.payroll': { view: 'accounting.payroll.view', write: 'accounting.payroll.manage' },
}

const tile = (key: string, label: string, icon: IconName, group: TileGroup, hint: string, feature?: TaxFeature): MenuTile =>
  ({ key, label, icon, group, hint, feature, view: 'accounting.reports.view', write: 'accounting.reports.view' })

/**
 * Halaman yang belum bisa dipakai. Selama kuncinya ada di sini, halaman itu
 * tidak ditawarkan di mana pun; hapus barisnya begitu layarnya selesai.
 */
const planned = new Set<PageKey>([
  'company.branch', 'company.department', 'gl.recurring', 'gl.budget', 'gl.period',
  'sales.downpayment', 'sales.price', 'sales.salesperson', 'sales.fulfillment',
  'purchase.downpayment', 'purchase.payorder', 'purchase.transfer', 'purchase.vendorprice', 'purchase.vendorcategory',
  'inventory.joborder', 'inventory.material', 'inventory.request', 'inventory.opnameorder', 'inventory.minimumstock',
  'fa.category', 'fa.fiscal', 'fa.change', 'fa.disposal', 'fa.move', 'fa.bylocation',
])

export const modules: MenuModule[] = [
  {
    id: 'settings', label: 'Pengaturan', icon: 'settings', tiles: [
      tile('settings.setup', 'Persiapan Awal', 'check', 'setting', 'Panduan menyiapkan pembukuan'),
      tile('settings.preference', 'Akun Otomatis', 'accounts', 'setting', 'Akun yang dipakai saat transaksi dijurnal otomatis'),
      tile('settings.numbering', 'Penomoran', 'numbering', 'setting', 'Format nomor dokumen'),
      tile('settings.import', 'Impor Data', 'sheet', 'setting', 'Impor data awal dari Excel'),
      tile('settings.user', 'Pengguna', 'people', 'master', 'Anggota tim, undangan, dan keamanan masuk'),
      tile('settings.role', 'Peran & Persetujuan', 'compliance', 'setting', 'Peran, aturan persetujuan, dan antreannya'),
      tile('settings.access', 'Hak Akses', 'key', 'setting', 'Izin tambah, ubah, dan hapus per peran atau akun'),
      tile('settings.integration', 'Integrasi', 'operations', 'setting', 'Kunci API dan webhook'),
      tile('settings.activity', 'Log Aktivitas', 'clock', 'report', 'Riwayat perubahan data'),
    ],
  },
  {
    id: 'company', label: 'Perusahaan', icon: 'building', tiles: [
      tile('company.info', 'Info Perusahaan', 'building', 'master', 'Identitas dan alamat'),
      tile('company.branch', 'Cabang', 'building', 'master', 'Daftar cabang'),
      tile('company.department', 'Departemen', 'layers', 'master', 'Departemen dan penanda laporan lain'),
      tile('company.project', 'Proyek', 'project', 'master', 'Proyek dan pekerjaan'),
      tile('company.currency', 'Mata Uang', 'currency', 'setting', 'Kurs dan valuta asing'),
      tile('company.dashboard', 'Dashboard', 'home', 'report', 'Ringkasan perusahaan'),
      tile('company.monitor', 'Pantau Usaha', 'reports', 'report', 'Dashboard pemantauan usaha'),
    ],
  },
  {
    id: 'general-ledger', label: 'Buku Besar', icon: 'ledger', tiles: [
      tile('gl.journal', 'Jurnal Umum', 'journal', 'transaction', 'Input jurnal manual'),
      tile('gl.account', 'Daftar Akun', 'accounts', 'master', 'Daftar akun dan saldonya'),
      tile('gl.recurring', 'Jurnal Berulang', 'refresh', 'transaction', 'Template jurnal otomatis'),
      tile('gl.budget', 'Anggaran', 'reports', 'setting', 'Anggaran per akun'),
      tile('gl.ledger', 'Buku Besar', 'ledger', 'report', 'Mutasi per akun'),
      tile('gl.period', 'Tutup Buku', 'compliance', 'setting', 'Periode akuntansi'),
    ],
  },
  {
    id: 'cash-bank', label: 'Kas & Bank', icon: 'bank', tiles: [
      tile('cash.in', 'Kas Masuk', 'cashIn', 'transaction', 'Penerimaan kas non-penjualan'),
      tile('cash.out', 'Kas Keluar', 'cashOut', 'transaction', 'Pengeluaran kas non-pembelian'),
      tile('cash.transfer', 'Transfer Kas & Bank', 'operations', 'transaction', 'Pindah dana antar rekening'),
      tile('cash.reconcile', 'Mutasi Bank', 'bank', 'transaction', 'Impor rekening koran dan cocokkan'),
      tile('cash.account', 'Akun Kas & Bank', 'bankAdd', 'master', 'Rekening perusahaan'),
      tile('cash.history', 'Histori Bank', 'ledger', 'report', 'Mutasi rekening'),
    ],
  },
  {
    id: 'sales', label: 'Penjualan', icon: 'tag', tiles: [
      tile('sales.quote', 'Penawaran Penjualan', 'quote', 'transaction', 'Penawaran harga ke pelanggan'),
      tile('sales.order', 'Pesanan Penjualan', 'journal', 'transaction', 'Pesanan dari pelanggan'),
      tile('sales.delivery', 'Pengiriman Barang', 'truck', 'transaction', 'Surat jalan'),
      tile('sales.invoice', 'Faktur Penjualan', 'receipt', 'transaction', 'Tagihan ke pelanggan'),
      tile('sales.return', 'Retur Penjualan', 'returned', 'transaction', 'Barang kembali dari pelanggan'),
      tile('sales.receipt', 'Penerimaan Pembayaran', 'cashIn', 'transaction', 'Pelunasan piutang'),
      tile('sales.downpayment', 'Uang Muka Penjualan', 'currency', 'transaction', 'DP pelanggan'),
      tile('sales.customer', 'Pelanggan', 'user', 'master', 'Daftar pelanggan'),
      tile('sales.price', 'Harga Jual', 'tag', 'setting', 'Daftar harga dan diskon'),
      tile('sales.salesperson', 'Tenaga Penjual', 'people', 'master', 'Sales dan komisi'),
      tile('sales.fulfillment', 'Pemenuhan Pesanan', 'boxes', 'report', 'Pesanan siap dikirim'),
    ],
  },
  {
    id: 'purchase', label: 'Pembelian', icon: 'cart', tiles: [
      tile('purchase.requisition', 'Permintaan Pembelian', 'journal', 'transaction', 'Permintaan barang dari tim'),
      tile('purchase.order', 'Pesanan Pembelian', 'cart', 'transaction', 'Pesanan ke pemasok'),
      tile('purchase.receipt', 'Penerimaan Barang', 'truck', 'transaction', 'Barang datang dari pemasok'),
      tile('purchase.invoice', 'Faktur Pembelian', 'receipt', 'transaction', 'Tagihan pemasok'),
      tile('purchase.payment', 'Pembayaran Pembelian', 'cashOut', 'transaction', 'Pelunasan utang'),
      tile('purchase.return', 'Retur Pembelian', 'returned', 'transaction', 'Barang kembali ke pemasok'),
      tile('purchase.downpayment', 'Uang Muka Pembelian', 'currency', 'transaction', 'DP ke pemasok'),
      tile('purchase.payorder', 'Perintah Pembayaran', 'receipt', 'transaction', 'Instruksi transfer'),
      tile('purchase.transfer', 'Transfer Pemasok', 'bank', 'report', 'Antrean transfer bank'),
      tile('purchase.vendor', 'Pemasok', 'user', 'master', 'Daftar pemasok'),
      tile('purchase.vendorprice', 'Harga Pemasok', 'tag', 'setting', 'Harga beli per pemasok'),
      tile('purchase.vendorcategory', 'Kategori Pemasok', 'grid', 'setting', 'Pengelompokan pemasok'),
    ],
  },
  {
    id: 'inventory', label: 'Persediaan', icon: 'boxes', tiles: [
      tile('inventory.item', 'Barang & Jasa', 'boxes', 'master', 'Daftar barang dan jasa'),
      tile('inventory.warehouse', 'Gudang', 'warehouse', 'master', 'Lokasi stok'),
      tile('inventory.unit', 'Satuan Barang', 'ruler', 'master', 'Pcs, kg, dus, dan satuan lain'),
      tile('inventory.category', 'Kategori Barang', 'grid', 'master', 'Pengelompokan barang'),
      tile('inventory.brand', 'Merek Barang', 'tag', 'master', 'Merek barang'),
      tile('inventory.request', 'Permintaan Barang', 'journal', 'transaction', 'Permintaan dari gudang'),
      tile('inventory.transfer', 'Pemindahan Barang', 'operations', 'transaction', 'Pindah stok antar gudang'),
      tile('inventory.opening', 'Stok Awal Barang', 'layers', 'transaction', 'Stok yang sudah ada sebelum mulai'),
      tile('inventory.adjustment', 'Penyesuaian Persediaan', 'edit', 'transaction', 'Koreksi kuantitas dan nilai'),
      tile('inventory.joborder', 'Pekerjaan Pesanan', 'manufacturing', 'transaction', 'Produksi yang sedang berjalan'),
      tile('inventory.material', 'Penambahan Bahan Baku', 'layers', 'transaction', 'Ambil bahan untuk produksi'),
      tile('inventory.rollover', 'Produksi', 'manufacturing', 'transaction', 'Barang jadi dan bahan yang terpakai'),
      tile('inventory.opnameorder', 'Perintah Stok Opname', 'journal', 'transaction', 'SPK penghitungan stok'),
      tile('inventory.opnameresult', 'Stok Opname', 'check', 'transaction', 'Cocokkan stok dengan hitungan fisik'),
      tile('inventory.stockbywarehouse', 'Barang per Gudang', 'warehouse', 'report', 'Saldo stok per gudang'),
      tile('inventory.minimumstock', 'Barang Stok Minimum', 'warning', 'report', 'Barang di bawah batas minimum'),
    ],
  },
  {
    id: 'fixed-asset', label: 'Aset Tetap', icon: 'asset', tiles: [
      tile('fa.asset', 'Aset Tetap', 'asset', 'master', 'Daftar aset dan penyusutan'),
      tile('fa.category', 'Kategori Aset', 'grid', 'master', 'Pengelompokan aset'),
      tile('fa.fiscal', 'Kategori Aset Tetap Pajak', 'compliance', 'master', 'Kelompok penyusutan fiskal'),
      tile('fa.change', 'Perubahan Aset Tetap', 'edit', 'transaction', 'Ubah nilai atau umur aset'),
      tile('fa.disposal', 'Disposisi Aset Tetap', 'trash', 'transaction', 'Pelepasan atau penjualan aset'),
      tile('fa.move', 'Pindah Aset', 'operations', 'transaction', 'Pindah lokasi aset'),
      tile('fa.bylocation', 'Aset per Lokasi', 'ledger', 'report', 'Sebaran aset'),
    ],
  },
  {
    id: 'tax', label: 'Pajak', icon: 'taxes', tiles: [
      tile('tax.indonesia', 'Pengaturan Pajak', 'settings', 'setting', 'Pilih PPN, PPh Potong/Pungut, dan Rekonsiliasi Fiskal'),
      tile('tax.sptppn', 'PPN', 'vat', 'transaction', 'Rekap PPN keluaran dan masukan per masa', 'vat'),
      tile('tax.withholding', 'PPh Potong/Pungut', 'withholding', 'transaction', 'Bukti potong PPh 21, 22, 23, 26, 4(2), dan 15', 'withholding'),
      tile('tax.fiscal', 'Rekonsiliasi Fiskal', 'fiscal', 'transaction', 'Laba komersial ke laba fiskal dan PPh badan', 'fiscal'),
      tile('tax.payroll', 'Penggajian', 'payroll', 'transaction', 'Gaji karyawan dan potongannya'),
    ],
  },
  {
    id: 'reports', label: 'Laporan', icon: 'reports', tiles: [
      tile('reports.list', 'Daftar Laporan', 'reports', 'report', 'Semua laporan keuangan'),
      tile('reports.ledger', 'Buku Besar', 'ledger', 'report', 'Mutasi per akun'),
      tile('reports.aging', 'Piutang & Utang', 'scales', 'report', 'Umur piutang dan utang'),
    ],
  },
]

/**
 * Halaman sistem: dibuka dari top bar, bukan dari icon rail, tetapi tetap
 * menjadi tab dokumen biasa sehingga ikut tersimpan di URL dan strip tab.
 */
export const systemTiles: MenuTile[] = [
  { key: 'system.notification', label: 'Notifikasi', icon: 'bell', group: 'report', hint: 'Hal yang perlu ditindaklanjuti', view: PUBLIC_PERMISSION, write: PUBLIC_PERMISSION },
  { key: 'system.help', label: 'Bantuan', icon: 'help', group: 'report', hint: 'Panduan pemakaian dan pintasan papan ketik', view: PUBLIC_PERMISSION, write: PUBLIC_PERMISSION },
]

// Wewenang tiap ubin diselesaikan sekali di sini: bawaan modul, lalu
// penyimpangan per ubin.
const tileIndex = new Map<PageKey, MenuTile>()
for (const module of modules) {
  const fallback = modulePermissions[module.id] ?? { view: 'accounting.reports.view', write: 'accounting.reports.view' }
  for (const item of module.tiles) {
    const override = tileOverrides[item.key] ?? {}
    item.view = override.view ?? fallback.view
    item.write = override.write ?? fallback.write
    item.planned = planned.has(item.key)
    if (!tileIndex.has(item.key)) tileIndex.set(item.key, item)
  }
}

for (const key of ['settings.access', 'settings.activity']) {
  const item = tileIndex.get(key)
  if (item) item.view = 'owner'
}

for (const item of systemTiles) tileIndex.set(item.key, item)

export const allTiles = [...tileIndex.values()]

/** Modul beserta halaman yang benar-benar bisa dipakai. */
export const availableModules: MenuModule[] = modules
  .map((module) => ({ ...module, tiles: module.tiles.filter((item) => !item.planned) }))
  .filter((module) => module.tiles.length > 0)

export function tileOf(key: PageKey): MenuTile {
  return tileIndex.get(key) ?? { key, label: key, icon: 'empty', group: 'master', hint: '', view: 'accounting.reports.view', write: 'accounting.reports.view' }
}

/** Modul yang memuat sebuah halaman — dipakai untuk menyorot ikon rail aktif. */
export function moduleOf(key: PageKey): string | undefined {
  return modules.find((module) => module.tiles.some((item) => item.key === key))?.id
}

export function isKnownTile(key: string): boolean {
  return tileIndex.has(key)
}

/** Meminta shell membuka tab lain dari dalam halaman (mis. toolbar impor). */
export function requestTab(key: PageKey) {
  window.dispatchEvent(new CustomEvent('sissi:open-tab', { detail: key }))
}
