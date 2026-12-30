import { useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { Button, PageHeader, cx } from '../components/ui'
import { modules, requestTab, type MenuTile, type PageKey } from '../lib/menu'
import { RETENTION_DAYS } from '../lib/notifications'
import { useAccess } from '../lib/rbac'
import { useTaxModules } from '../lib/taxModules'
import { useTabHandle } from '../store/tabs'

/**
 * Pusat bantuan dalam aplikasi. Panduan per modul dirakit dari katalog menu
 * supaya isinya tidak pernah menyimpang dari menu yang benar-benar ada, lalu
 * dilengkapi alur kerja pokok, pintasan papan ketik, dan jalur dukungan.
 */

const workflows: Array<{ title: string; steps: Array<{ label: string; key: PageKey; detail?: string }> }> = [
  {
    title: 'Menyiapkan pembukuan pertama kali',
    steps: [
      { label: 'Isi profil perusahaan', key: 'company.info' },
      { label: 'Periksa daftar akun', key: 'gl.account' },
      { label: 'Masukkan saldo awal lewat panduan persiapan', key: 'settings.setup' },
      { label: 'Atur penomoran dokumen', key: 'settings.numbering' },
      { label: 'Undang tim dan tetapkan peran', key: 'settings.user' },
    ],
  },
  {
    title: 'Membeli barang langsung, tunai maupun tempo',
    steps: [
      { label: 'Buat gudang', key: 'inventory.warehouse', detail: 'Cukup sekali, misalnya kode UTAMA dengan nama Gudang Utama.' },
      { label: 'Buat barang', key: 'inventory.item', detail: 'Cukup sekali per barang. Pilih jenis Barang persediaan. Stok awal tidak perlu diisi bila barangnya baru akan dibeli.' },
      { label: 'Buat pemasok', key: 'purchase.vendor', detail: 'Klik Kontak baru dan pilih tipe Supplier. Untuk pembelian eceran cukup satu, misalnya “Pemasok Umum”.' },
      { label: 'Buat faktur pembelian', key: 'purchase.invoice', detail: 'Klik Dokumen baru, pilih Pemasok dan Gudang di bagian atas, isi barang, kuantitas, dan harga, lalu Simpan.' },
      { label: 'Ajukan, lalu selesaikan faktur', key: 'purchase.invoice', detail: 'Di daftar faktur klik ⋮ → Ajukan dokumen, lalu ⋮ → Selesaikan dokumen. Stok dan jurnal baru tercatat setelah diselesaikan.' },
      { label: 'Catat pembayarannya', key: 'purchase.payment', detail: 'Cari nomor fakturnya, klik ⋮ → Catat pembayaran, lalu pilih Kas atau Bank. Beli tunai: catat di tanggal yang sama. Beli tempo: catat saat dibayar.' },
    ],
  },
  {
    title: 'Siklus penjualan sampai uang masuk',
    steps: [
      { label: 'Buat penawaran atau pesanan penjualan', key: 'sales.order' },
      { label: 'Kirim barang', key: 'sales.delivery' },
      { label: 'Terbitkan faktur penjualan', key: 'sales.invoice' },
      { label: 'Catat penerimaan pembayaran', key: 'sales.receipt' },
      { label: 'Pantau umur piutang', key: 'reports.aging' },
    ],
  },
  {
    title: 'Siklus pembelian sampai uang keluar',
    steps: [
      { label: 'Terbitkan pesanan pembelian', key: 'purchase.order' },
      { label: 'Catat penerimaan barang', key: 'purchase.receipt', detail: 'Hanya bila barang datang lebih dulu daripada fakturnya. Pilih gudang, lalu ajukan dan selesaikan.' },
      { label: 'Catat faktur pembelian', key: 'purchase.invoice', detail: 'Bila sudah ada Penerimaan Barang, tarik lewat “Ambil dari dokumen hulu” supaya stok tidak tercatat dua kali.' },
      { label: 'Bayar utang pemasok', key: 'purchase.payment' },
    ],
  },
  {
    title: 'Menutup periode',
    steps: [
      { label: 'Cocokkan mutasi bank', key: 'cash.reconcile' },
      { label: 'Periksa buku besar per akun', key: 'gl.ledger' },
      { label: 'Sesuaikan persediaan bila perlu', key: 'inventory.adjustment' },
      { label: 'Cetak laporan keuangan', key: 'reports.list' },
    ],
  },
]

const shortcuts: Array<[string, string]> = [
  ['Ctrl + K', 'Buka pencarian menu dari mana saja'],
  ['↑ ↓ lalu Enter', 'Pilih dan buka menu dari hasil pencarian'],
  ['Esc', 'Menutup pencarian, panel, atau dialog yang terbuka'],
  ['Klik tengah pada tab', 'Menutup tab dokumen tersebut'],
  ['Seret tab', 'Mengubah urutan tab; area kosong strip bisa ditarik seperti peta'],
  ['Roda mouse di strip tab', 'Menggeser tab mendatar'],
]

const faq: Array<[string, string]> = [
  ['Apakah harus membuat Penerimaan Barang sebelum Faktur Pembelian?', 'Tidak. Bila barang dan faktur datang bersamaan, langsung buat Faktur Pembelian dan pilih gudangnya; stok masuk dari faktur itu. Penerimaan Barang dipakai bila barang datang lebih dulu, dan fakturnya nanti ditarik dari penerimaan tersebut.'],
  ['Apa beda Ajukan dan Selesaikan dokumen?', 'Ajukan mengubah draft menjadi dokumen terbuka, atau mengirimnya ke antrean approval bila perlu persetujuan. Selesaikan mencatat stok dan jurnalnya, dan tidak dapat dibatalkan. Keduanya ada di menu ⋮ pada baris dokumen.'],
  ['Bagaimana memperbaiki dokumen yang salah isi?', 'Dokumen yang sudah tersimpan tidak dapat diubah. Selama belum diselesaikan, pilih ⋮ → Batalkan dokumen lalu buat yang baru. Faktur yang sudah selesai dikoreksi lewat dokumen retur.'],
  ['Kenapa sebagian menu tidak muncul?', 'Menu disaring menurut peran Anda. Menu yang tidak berwenang dibuka tidak ditampilkan, dan backend tetap menolaknya walau alamatnya dibuka langsung. Minta pemilik akun mengubah peran di Pengaturan → Peran & Hak Akses.'],
  ['Kenapa halaman tertentu bertanda “data belum terhubung”?', 'Tata letaknya sudah selesai, tetapi endpoint backend modul itu masih dibangun bertahap. Tombol simpannya sengaja dimatikan agar tidak ada data yang terlihat tersimpan padahal tidak.'],
  ['Bagaimana notifikasi dihitung?', `Notifikasi dirangkum dari data yang ada: antrean persetujuan, dokumen lewat atau mendekati jatuh tempo, draf yang mengendap, stok minus atau di bawah minimum, undangan tim yang belum diterima, dan langkah persiapan yang belum tuntas. Kejadian yang lebih tua dari ${RETENTION_DAYS} hari — approval, draf, dan undangan — tidak lagi ditampilkan. Dokumen yang lewat jatuh tempo, stok bermasalah, dan langkah persiapan tetap muncul selama belum diberesi.`],
  ['Bagaimana mengunduh semua data saya?', 'Buka Perusahaan → Info Perusahaan, lalu Unduh semua data. Hasilnya satu file Excel. Tombol ini hanya untuk pemilik organisasi dan tetap bisa dipakai setelah masa langganan berakhir.'],
  ['Bagaimana memasukkan faktur pajak dan bukti potong ke Coretax?', 'Isi NPWP perusahaan di Pengaturan Pajak dan NPWP atau NIK pada data pelanggan dan pemasok, masing-masing 16 angka. Lalu buka Pajak → PPN atau PPh Potong/Pungut, pilih masa pajaknya, dan klik Unduh file Coretax. File XML-nya diimpor di Coretax; penandatanganan dan pelaporan tetap di sana.'],
  ['Tab saya hilang setelah membuka banyak halaman.', 'Strip tab menahan paling banyak 15 tab. Saat penuh, tab terlama yang tidak berisi perubahan akan ditutup sendiri. Tab dengan perubahan belum disimpan tidak pernah ditutup otomatis.'],
  ['Data apa yang tersimpan di peramban?', 'Hanya preferensi tampilan — menu yang baru dibuka, saringan dan kolom daftar, serta tanda notifikasi yang sudah dibaca. Seluruh data akuntansi tersimpan di server.'],
]

export function HelpPage() {
  const [query, setQuery] = useState('')
  const { can, role, profile } = useAccess()
  const { shows } = useTaxModules()
  useTabHandle(false)

  const terms = useMemo(() => query.toLowerCase().split(/\s+/).filter(Boolean), [query])
  const match = (...values: string[]) => {
    if (!terms.length) return true
    const haystack = values.join(' ').toLowerCase()
    return terms.every((term) => haystack.includes(term))
  }

  const guides = useMemo(() => modules
    .map((module) => ({ ...module, tiles: module.tiles.filter((tile) => can(tile.view) && shows(tile.feature) && match(module.label, tile.label, tile.hint)) }))
    .filter((module) => module.tiles.length > 0), [can, shows, terms])

  const visibleWorkflows = workflows.filter((flow) => match(flow.title, ...flow.steps.flatMap((step) => [step.label, step.detail ?? ''])))
  const visibleShortcuts = shortcuts.filter(([keys, description]) => match(keys, description))
  const visibleFaq = faq.filter(([question, answer]) => match(question, answer))
  const nothing = !guides.length && !visibleWorkflows.length && !visibleShortcuts.length && !visibleFaq.length

  return (
    <section className="help-page">
      <PageHeader
        eyebrow="Bantuan"
        title="Panduan pemakaian"
        description="Cari menu, ikuti alur kerja pokok, dan lihat pintasan papan ketik. Klik nama menu mana pun untuk langsung membukanya sebagai tab."
        action={<Button variant="secondary" icon="check" onClick={() => requestTab('settings.setup')}>Buka panduan persiapan</Button>}
      />

      <label className="help-search">
        <Icon name="search" />
        <input value={query} placeholder="Cari bantuan — misal: faktur, jatuh tempo, pintasan…" onChange={(event) => setQuery(event.target.value)} />
        {query && <button type="button" onClick={() => setQuery('')} aria-label="Kosongkan pencarian"><Icon name="close" /></button>}
      </label>

      {nothing && <div className="panel help-card"><p className="m-0 text-[12px] text-[color:var(--fg-muted)]">Tidak ada bantuan yang cocok dengan “{query}”. Coba kata kunci lain, atau hubungi dukungan di bawah.</p></div>}

      {visibleWorkflows.length > 0 && (
        <div className="help-section">
          <h2>Alur kerja pokok</h2>
          <div className="help-grid">
            {visibleWorkflows.map((flow) => (
              <div className="panel help-card" key={flow.title}>
                <h3>{flow.title}</h3>
                <ol className="help-steps">
                  {flow.steps.map((step) => (
                    <li key={step.label}>
                      <button type="button" onClick={() => requestTab(step.key)}>{step.label}</button>
                      {step.detail && <small>{step.detail}</small>}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </div>
      )}

      {guides.length > 0 && (
        <div className="help-section">
          <h2>Menu per modul</h2>
          <div className="help-grid">
            {guides.map((module) => (
              <div className="panel help-card" key={module.id}>
                <h3><Icon name={module.icon} /> {module.label}</h3>
                <ul className="help-tiles">
                  {module.tiles.map((tile: MenuTile) => (
                    <li key={`${module.id}-${tile.key}`}>
                      <button type="button" onClick={() => requestTab(tile.key)}>{tile.label}</button>
                      <small>{tile.hint}</small>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {visibleShortcuts.length > 0 && (
        <div className="help-section">
          <h2>Pintasan papan ketik</h2>
          <div className="panel help-card">
            <dl className="help-keys">
              {visibleShortcuts.map(([keys, description]) => (
                <div key={keys}>
                  <dt>{keys.split(' + ').map((part) => <kbd key={part}>{part}</kbd>)}</dt>
                  <dd>{description}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}

      {visibleFaq.length > 0 && (
        <div className="help-section">
          <h2>Pertanyaan yang sering muncul</h2>
          <div className="panel help-card">
            {visibleFaq.map(([question, answer]) => (
              <details key={question} className={cx('help-faq')}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </div>
      )}

      <div className="help-section">
        <h2>Dukungan</h2>
        <div className="panel help-card help-support">
          <p>
            Masih tersangkut? Kirim surel ke <a href="mailto:sissikreatifteknologi@gmail.com">sissikreatifteknologi@gmail.com</a> dan sertakan nama menu,
            langkah yang Anda lakukan, serta pesan galat yang muncul.
          </p>
          <dl>
            <div><dt>Organisasi</dt><dd>{profile?.organization_name ?? '—'}</dd></div>
            <div><dt>Pengguna</dt><dd>{profile?.full_name ?? '—'}</dd></div>
            <div><dt>Peran</dt><dd>{role?.label ?? profile?.role_code ?? '—'}</dd></div>
          </dl>
        </div>
      </div>
    </section>
  )
}
