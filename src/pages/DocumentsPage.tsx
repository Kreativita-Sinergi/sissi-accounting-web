import { useEffect, useState } from 'react'
import {
  adjustInventory, listDocuments, listDocumentsPaged, listInventoryBalances, listItems, listReservations, listUnits,
  listWarehouses, releaseReservation, reserveInventory, stockOpname, transferInventory, transitionDocument, deleteDocument,
} from '../api/operations'
import { listContacts } from '../api/accounting'
import { listProjects } from '../api/projects'
import { openDocumentPrint } from '../api/print'
import type { Project } from '../types/reports'
import { Icon } from '../components/Icon'
import { Badge, PageHeader, MoneyInput } from '../components/ui'
import { AddButton, DataTable, TablePanel, type Column } from '../components/DataTable'
import { ListView, type ListColumn } from '../components/ListView'
import { JournalPeek } from '../components/JournalPeek'
import { DocumentForm } from './DocumentForm'
import { usePersisted } from '../lib/persist'
import { useMasterRefresh } from '../lib/refresh'
import { useServerList } from '../lib/serverList'
import { downloadCsv, fetchAllPages } from '../lib/csv'
import { formatDate, formatMinor, fromMinor } from '../lib/money'
import { ConfirmDialog, FormModal, messageOf, useConfirm } from '../components/Modal'
import type { Account, Contact } from '../types/accounting'
import type { BusinessDocument, InventoryBalance, InventoryReservation, Item, Unit, Warehouse } from '../types/operations'
import { amount, quantity } from './ReportsPage'
import { localToday } from '../lib/period'
import { documentStatusLabel, documentStatusLabels, documentTypeLabel, reservationStatusLabel } from '../lib/labels'

/** Satu kalimat per jenis dokumen: apa fungsinya dan apa dampaknya ke buku. */
const documentCopy: Record<string, string> = {
  SALES_QUOTE: 'Penawaran harga ke pelanggan. Belum memengaruhi stok maupun jurnal.',
  SALES_ORDER: 'Pesanan yang sudah disepakati pelanggan. Stok bisa ditahan untuk pesanan ini.',
  DELIVERY: 'Barang yang dikirim ke pelanggan. Stok berkurang setelah dokumen diselesaikan.',
  SALES_INVOICE: 'Tagihan ke pelanggan. Setelah diselesaikan, faktur tercatat sebagai piutang dan pendapatan.',
  SALES_RETURN: 'Barang yang dikembalikan pelanggan. Stok bertambah dan tagihannya berkurang.',
  PURCHASE_REQUISITION: 'Permintaan barang dari tim sebelum dipesan ke pemasok.',
  PURCHASE_ORDER: 'Pesanan ke pemasok. Belum memengaruhi stok maupun utang.',
  GOODS_RECEIPT: 'Barang yang datang sebelum fakturnya. Stok bertambah setelah dokumen diselesaikan.',
  PURCHASE_INVOICE: 'Tagihan dari pemasok. Setelah diselesaikan, faktur tercatat sebagai utang.',
  PURCHASE_RETURN: 'Barang yang dikembalikan ke pemasok. Stok dan utang berkurang.',
}
const isSales = (type: string) => ['SALES_QUOTE', 'SALES_ORDER', 'DELIVERY', 'SALES_INVOICE', 'SALES_RETURN'].includes(type)

export type StockFocus = 'opening' | 'adjust' | 'transfer' | 'opname' | 'balance'
const stockCopy: Record<StockFocus, { title: string; description: string; action?: string }> = {
  opening: { title: 'Stok awal barang', description: 'Stok yang sudah ada sebelum memakai Sissi Accounting. Cukup dicatat sekali per barang dan gudang.', action: 'Catat stok awal' },
  adjust: { title: 'Penyesuaian persediaan', description: 'Tambah atau kurangi stok karena rusak, hilang, atau salah catat.', action: 'Buat penyesuaian' },
  transfer: { title: 'Pemindahan barang', description: 'Pindahkan stok dari satu gudang ke gudang lain.', action: 'Pindahkan stok' },
  opname: { title: 'Stok opname', description: 'Cocokkan stok di sistem dengan hasil hitungan fisik. Selisihnya dicatat otomatis.', action: 'Catat hasil hitung' },
  balance: { title: 'Barang per gudang', description: 'Jumlah dan nilai stok saat ini di setiap gudang.' },
}

const advanceable = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'OPEN', 'PARTIAL']
// Hanya dokumen yang belum mem-post jurnal yang boleh dibatalkan.
const cancellable = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'OPEN']
// Dokumen yang dibatalkan atau masih draft bisa dihapus dari daftar.
const deletable = ['DRAFT', 'CANCELLED']
/** Dokumen hilir utama untuk aksi cepat "Proses" dari daftar. */
const downstreamPrimary: Record<string, string> = {
  SALES_QUOTE: 'SALES_ORDER', SALES_ORDER: 'DELIVERY', DELIVERY: 'SALES_INVOICE', SALES_INVOICE: 'SALES_RETURN',
  PURCHASE_REQUISITION: 'PURCHASE_ORDER', PURCHASE_ORDER: 'GOODS_RECEIPT', GOODS_RECEIPT: 'PURCHASE_INVOICE', PURCHASE_INVOICE: 'PURCHASE_RETURN',
}
const downstreamOf = (type: string) => downstreamPrimary[type] ?? ''


/** nextStatus mirrors the backend transition ladder for a document. */
function nextStatus(status: string) {
  if (status === 'DRAFT') return 'OPEN'
  if (status === 'PENDING_APPROVAL') return 'APPROVED'
  if (status === 'APPROVED') return 'OPEN'
  if (status === 'OPEN' || status === 'PARTIAL') return 'COMPLETED'
  return ''
}

function advanceLabel(status: string) {
  if (status === 'DRAFT') return 'Ajukan dokumen'
  if (status === 'PENDING_APPROVAL') return 'Cek persetujuan'
  if (status === 'APPROVED') return 'Lanjutkan ke proses'
  return 'Selesaikan dokumen'
}

/** Petunjuk langkah berikutnya setelah status dokumen berubah. */
function advanceNotice(document: BusinessDocument) {
  if (document.status === 'PENDING_APPROVAL') return `Dokumen ${document.number} menunggu persetujuan.`
  if (document.status === 'COMPLETED') {
    if (document.document_type === 'PURCHASE_INVOICE') return `Faktur ${document.number} selesai dan tercatat sebagai utang. Sudah dibayar? Catat di Pembelian → Pembayaran Pembelian.`
    if (document.document_type === 'SALES_INVOICE') return `Faktur ${document.number} selesai dan tercatat sebagai piutang. Sudah dibayar? Catat di Penjualan → Penerimaan Pembayaran.`
    return `Dokumen ${document.number} selesai.`
  }
  if (document.status === 'OPEN') return `Dokumen ${document.number} sudah diajukan. Buka titik tiga di baris yang sama untuk menyelesaikannya.`
  return `Status dokumen ${document.number} menjadi ${documentStatusLabel(document.status).toLowerCase()}.`
}

type InventoryAction = 'opening' | 'adjust' | 'transfer' | 'opname' | 'reserve'

export function DocumentsPage({ accounts = [], documentType = '', stock, scale, onNotice }: { accounts?: Account[]; documentType?: string; stock?: StockFocus; scale: number; onNotice: (value: string) => void }) {
  const [documents, setDocuments] = useState<BusinessDocument[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [units, setUnits] = useState<Unit[]>([])
  const [balances, setBalances] = useState<InventoryBalance[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [reservations, setReservations] = useState<InventoryReservation[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const initialAction: InventoryAction | undefined = stock === 'opening' || stock === 'adjust' ? stock : undefined
  const [statusFilter, setStatusFilter] = usePersisted(`filter.documents.status.${documentType || 'all'}`, 'ALL')

  const [view, setView] = useState<'list' | 'form'>('list')
  const [prefill, setPrefill] = useState<{ documentType: string; sourceId: string } | null>(null)
  const [formKey, setFormKey] = useState(0)
  const [journalTarget, setJournalTarget] = useState<BusinessDocument | null>(null)
  const [inventoryAction, setInventoryAction] = useState<{ kind: InventoryAction; balance: InventoryBalance | null } | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const advance = useConfirm<BusinessDocument>()
  const release = useConfirm<InventoryReservation>()
  const cancel = useConfirm<BusinessDocument>()
  const remove = useConfirm<BusinessDocument>()

  async function refresh() {
    const results = await Promise.allSettled([
      listDocuments(), listItems(), listWarehouses(), listInventoryBalances(), listContacts(), listReservations(), listProjects(''), listUnits(),
    ])
    const [d, i, w, b, c, r, p, u] = results
    if (d.status === 'fulfilled') setDocuments(d.value ?? [])
    if (i.status === 'fulfilled') setItems(i.value ?? [])
    if (w.status === 'fulfilled') setWarehouses(w.value ?? [])
    if (b.status === 'fulfilled') setBalances(b.value ?? [])
    if (c.status === 'fulfilled') setContacts(c.value ?? [])
    if (r.status === 'fulfilled') setReservations(r.value ?? [])
    if (p.status === 'fulfilled') setProjects(p.value ?? [])
    if (u.status === 'fulfilled') setUnits(u.value ?? [])
    const failed = results.filter((result) => result.status === 'rejected').length
    if (failed > 0) onNotice(`${failed} data pendukung gagal dimuat. Muat ulang bila pilihan yang dicari tidak muncul.`)
    setLoading(false)
  }
  useEffect(() => { void refresh() }, [])

  // Barang, gudang, atau pemasok yang dibuat di tab lain langsung bisa dipilih.
  // Hanya pilihannya yang dimuat ulang; isian form yang sedang dikerjakan tetap.
  useMasterRefresh(() => {
    void listItems().then((rows) => setItems(rows ?? [])).catch(() => undefined)
    void listWarehouses().then((rows) => setWarehouses(rows ?? [])).catch(() => undefined)
    void listUnits().then((rows) => setUnits(rows ?? [])).catch(() => undefined)
    void listContacts().then((rows) => setContacts(rows ?? [])).catch(() => undefined)
    void listProjects('').then((rows) => setProjects(rows ?? [])).catch(() => undefined)
  })

  /** save funnels every modal submit through one busy, error, and refresh path. */
  async function save(action: () => Promise<unknown>, success: string, done: () => void) {
    setSaving(true)
    setFormError(null)
    try {
      await action()
      await refresh()
      done()
      onNotice(success)
    } catch (error) {
      setFormError(messageOf(error))
    } finally {
      setSaving(false)
    }
  }

  const activeItems = items.filter((item) => item.is_active)
  const inventoryItems = activeItems.filter((item) => item.item_type === 'INVENTORY')
  const activeWarehouses = warehouses.filter((warehouse) => warehouse.is_active)
  // Tombol persediaan yang mati tanpa alasan membingungkan; alasannya ditampilkan.
  const inventoryBlock = inventoryItems.length === 0 ? 'Buat barang berjenis "Barang persediaan" lebih dulu di menu Barang & Jasa.'
    : activeWarehouses.length === 0 ? 'Buat gudang lebih dulu di menu Gudang.' : ''
  const stockBlock = inventoryBlock || (stock === 'transfer' && activeWarehouses.length < 2 ? 'Pemindahan butuh minimal dua gudang. Tambahkan gudang kedua di menu Gudang.' : '')
  const openSalesOrders = documents.filter((document) => document.document_type === 'SALES_ORDER' && !['COMPLETED', 'CANCELLED'].includes(document.status))
  const itemLabel = (id: string) => { const item = items.find((candidate) => candidate.id === id); return item ? `${item.sku} · ${item.name}` : id.slice(0, 8) }
  const contactName = (id: string | null) => contacts.find((contact) => contact.id === id)?.name ?? '—'
  const partyLabel = isSales(documentType) ? 'Pelanggan' : 'Pemasok'
  const documentNumber = (id: string) => documents.find((document) => document.id === id)?.number ?? id.slice(0, 8)

  // Daftar dokumen dipaginasi server-side; `documents` tetap dipakai untuk
  // menamai reservasi dan menyediakan sales order yang masih terbuka.
  const documentList = useServerList('documents', listDocumentsPaged, {
    defaultSort: 'date',
    defaultOrder: 'desc',
    filters: { type: documentType || 'ALL', status: statusFilter },
  })

  /** Ekspor dokumen mengambil seluruh halaman hasil filter dari server. */
  async function exportDocuments() {
    const rows = await fetchAllPages(listDocumentsPaged, { filters: { type: documentType || 'ALL', status: statusFilter }, search: documentList.search, sort: 'date', order: 'desc' })
    downloadCsv(`${documentTypeLabel(documentType).toLowerCase().replaceAll(' ', '-')}.csv`, ['Nomor', 'Jenis', partyLabel, 'Tanggal', 'Mata uang', 'Status', 'Nilai'],
      rows.map((document) => [document.number, documentTypeLabel(document.document_type), contactName(document.contact_id), document.document_date.slice(0, 10), document.currency_code, documentStatusLabel(document.status), fromMinor(document.total_minor, scale)]))
    onNotice(`${rows.length} dokumen diunduh ke file CSV.`)
  }

  // Menu Persediaan (mis. Penyesuaian Persediaan) langsung membuka formnya
  // begitu master barang & gudang termuat.
  const [initialOpened, setInitialOpened] = useState(false)
  useEffect(() => {
    if (!initialAction || initialOpened || loading || inventoryBlock) return
    setInitialOpened(true)
    openInventory(initialAction)
  }, [initialAction, initialOpened, loading, inventoryBlock])

  function openInventory(kind: InventoryAction, balance: InventoryBalance | null = null) {
    setInventoryAction({ kind, balance })
    setFormError(null)
  }

  const documentColumns: Array<ListColumn<BusinessDocument>> = [
    { sortable: true, key: 'number', header: 'Nomor', className: 'mono', width: '150px', sortValue: (document) => document.number, cell: (document) => document.number },
    { key: 'contact', header: partyLabel, cell: (document) => contactName(document.contact_id) },
    { sortable: true, key: 'date', header: 'Tanggal', width: '130px', sortValue: (document) => document.document_date, cell: (document) => formatDate(document.document_date) },
    { sortable: true, key: 'currency', header: 'Mata uang', width: '100px', optional: true, cell: (document) => document.currency_code },
    {
      key: 'status',
      header: 'Status',
      width: '150px',
      sortValue: (document) => document.status,
      cell: (document) => <Badge tone={document.status === 'COMPLETED' ? 'success' : document.status === 'PENDING_APPROVAL' ? 'warning' : 'neutral'}>{documentStatusLabel(document.status)}</Badge>,
    },
    { sortable: true, key: 'total', header: 'Nilai', align: 'right', className: 'mono', width: '150px', sortValue: (document) => document.total_minor, cell: (document) => formatMinor(document.total_minor, scale) },
  ]

  const balanceColumns: Array<Column<InventoryBalance>> = [
    { header: 'Barang', cell: (balance) => <><strong>{balance.item_name}</strong><small className="block mono">{balance.sku}</small></> },
    { header: 'Gudang', cell: (balance) => <>{balance.warehouse_name}<small className="block mono">{balance.warehouse_code}</small></> },
    { header: 'Kuantitas', align: 'right', className: 'mono', cell: (balance) => amount(quantity(balance.quantity)) },
    { header: 'Nilai', align: 'right', className: 'mono', cell: (balance) => formatMinor(balance.value_minor, scale) },
  ]

  const reservationColumns: Array<Column<InventoryReservation>> = [
    { header: 'Dokumen', className: 'mono', cell: (reservation) => documentNumber(reservation.document_id) },
    { header: 'Barang', cell: (reservation) => itemLabel(reservation.item_id) },
    { header: 'Kuantitas', align: 'right', className: 'mono', cell: (reservation) => amount(quantity(reservation.quantity)) },
    { header: 'Status', cell: (reservation) => <Badge tone={reservation.status === 'ACTIVE' ? 'warning' : 'neutral'}>{reservationStatusLabel(reservation.status)}</Badge> },
  ]

  const inventoryTitles: Record<InventoryAction, string> = {
    opening: 'Stok awal barang',
    adjust: 'Penyesuaian persediaan',
    transfer: 'Pindahkan stok',
    opname: 'Catat hasil hitung',
    reserve: 'Tahan stok untuk pesanan',
  }

  if (view === 'form') {
    return (
      <section>
        <DocumentForm
          key={formKey}
          prefill={prefill ?? (documentType ? { documentType, sourceId: '' } : null)}
          scale={scale}
          accounts={accounts}
          items={items}
          units={units}
          warehouses={warehouses}
          contacts={contacts}
          projects={projects}
          onCancel={() => { setPrefill(null); setView('list') }}
          onNotice={onNotice}
          onSaved={(created, again) => {
            void refresh()
            void documentList.reload()
            onNotice(`Dokumen ${created.number} tersimpan sebagai draf. Buka titik tiga di barisnya untuk mengajukan, lalu menyelesaikannya.`)
            if (again) { setPrefill(null); setFormKey((value) => value + 1) }
          }}
          onProcess={(source, downstreamType) => {
            // "Proses" membuka form baru berjenis hilir dengan isi dokumen ini.
            setPrefill({ documentType: downstreamType, sourceId: source.id })
            setFormKey((value) => value + 1)
            onNotice(`${documentTypeLabel(downstreamType)} disiapkan dari ${source.number}.`)
          }}
        />
      </section>
    )
  }

  return (
    <section>
      <PageHeader
        title={stock ? stockCopy[stock].title : documentTypeLabel(documentType)}
        description={stock ? stockCopy[stock].description : documentCopy[documentType] ?? ''}
        action={stock && stock !== 'balance' && <AddButton onClick={() => openInventory(stock)} disabled={Boolean(stockBlock)} title={stockBlock || undefined}>{stockCopy[stock].action}</AddButton>}
      />

      {!stock && <ListView
        storageKey="documents"
        columns={documentColumns}
        rows={documentList.rows}
        keyOf={(document) => document.id}
        loading={documentList.loading}
        server={documentList.server}
        search={documentList.search}
        onSearch={documentList.setSearch}
        searchPlaceholder="Cari nomor dokumen"
        onCreate={() => { setPrefill(null); setFormKey((value) => value + 1); setView('form'); setFormError(null) }}
        createLabel={`Buat ${documentTypeLabel(documentType).toLowerCase()}`}
        onRefresh={() => { void refresh(); void documentList.reload() }}
        onExport={() => void exportDocuments()}
        onPrint={() => window.print()}
        empty={documentList.error ?? (documentList.search || statusFilter !== 'ALL' ? 'Tidak ada dokumen yang cocok dengan pencarian atau saringan.' : `Belum ada ${documentTypeLabel(documentType).toLowerCase()}.`)}
        filters={[
          {
            key: 'status',
            label: 'Status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [{ value: 'ALL', label: 'Semua' }, ...Object.entries(documentStatusLabels).map(([value, label]) => ({ value, label }))],
          },
        ]}
        rowActions={[
          { label: (document) => advanceLabel(document.status), icon: 'check', onSelect: advance.open, when: (document) => advanceable.includes(document.status) },
          { label: 'Lihat jurnal', icon: 'journal', readOnly: true, onSelect: setJournalTarget },
          {
            label: (document) => `Buat ${documentTypeLabel(downstreamOf(document.document_type)).toLowerCase()}`,
            icon: 'operations',
            onSelect: (document) => { setPrefill({ documentType: downstreamOf(document.document_type), sourceId: document.id }); setFormKey((value) => value + 1); setView('form') },
            when: (document) => downstreamOf(document.document_type) !== '',
          },
          { label: 'Unduh PDF', icon: 'download', readOnly: true, onSelect: (document) => void openDocumentPrint(document.id, 'pdf') },
          { label: 'Lihat dan cetak', icon: 'printer', readOnly: true, onSelect: (document) => void openDocumentPrint(document.id, 'html') },
          { label: 'Batalkan dokumen', icon: 'power', danger: true, onSelect: cancel.open, when: (document) => cancellable.includes(document.status) },
          { label: 'Hapus dokumen', icon: 'trash', danger: true, onSelect: remove.open, when: (document) => deletable.includes(document.status) },
        ]}
        onRowOpen={setJournalTarget}
      />}

      {stock && stockBlock && !loading && <p className="notice is-warning" role="status"><Icon name="warning" /><span>{stockBlock}</span></p>}

      {stock && <TablePanel
        title={stock === 'balance' ? 'Stok saat ini' : 'Stok saat ini per gudang'}
        description="Untuk mengubah satu baris saja, pakai titik tiga di ujungnya."
        badge={`${balances.length} baris`}
        className="!mt-0"
      >
        <DataTable
          columns={balanceColumns}
          rows={balances}
          keyOf={(balance) => `${balance.item_id}-${balance.warehouse_id}`}
          loading={loading}
          empty="Belum ada stok. Stok muncul setelah stok awal, penerimaan barang, atau faktur pembelian dicatat."
          rowActions={[
            { label: 'Sesuaikan stok', icon: 'edit', onSelect: (balance) => openInventory('adjust', balance) },
            { label: 'Pindahkan ke gudang lain', icon: 'operations', onSelect: (balance) => openInventory('transfer', balance), disabled: () => activeWarehouses.length < 2 && 'Butuh minimal dua gudang aktif' },
            { label: 'Catat hasil hitung', icon: 'check', onSelect: (balance) => openInventory('opname', balance) },
            { label: 'Tahan untuk pesanan penjualan', icon: 'tag', onSelect: (balance) => openInventory('reserve', balance), disabled: () => openSalesOrders.length === 0 && 'Belum ada pesanan penjualan yang berjalan' },
          ]}
        />
      </TablePanel>}

      {(stock === 'balance' || documentType === 'SALES_ORDER') && reservations.length > 0 && (
        <TablePanel
          title="Stok yang ditahan"
          description="Stok yang disisihkan untuk pesanan penjualan dan belum dikirim."
          badge={`${reservations.filter((reservation) => reservation.status === 'ACTIVE').length} aktif`}
          badgeTone="warning"
        >
          <DataTable
            columns={reservationColumns}
            rows={reservations}
            keyOf={(reservation) => reservation.id}
            empty="Belum ada stok yang ditahan."
            rowActions={[{ label: 'Lepas', icon: 'power', danger: true, onSelect: release.open, when: (reservation) => reservation.status === 'ACTIVE' }]}
          />
        </TablePanel>
      )}

      {/* ---- Inventory action modal ---- */}
      <FormModal
        open={inventoryAction !== null}
        formKey={`${inventoryAction?.kind}-${inventoryAction?.balance?.item_id ?? 'new'}`}
        title={inventoryAction ? inventoryTitles[inventoryAction.kind] : ''}
        description={inventoryAction?.kind === 'opening' ? 'Stok yang sudah ada sebelum memakai Sissi Accounting. Nilainya masuk ke akun Persediaan dan Ekuitas Saldo Awal.'
          : inventoryAction?.kind === 'adjust' ? 'Penambahan dinilai dengan harga pokok per unit; pengurangan memakai harga pokok rata-rata. Selisihnya dijurnal ke Beban Lain-lain.'
          : inventoryAction?.kind === 'transfer' ? 'Stok gudang asal berkurang dan gudang tujuan bertambah dengan jumlah yang sama.'
          : inventoryAction?.kind === 'opname' ? 'Isi jumlah yang benar-benar ada. Selisihnya dengan catatan sistem disesuaikan otomatis.'
          : 'Stok disisihkan untuk pesanan ini, tetapi jumlahnya belum berkurang.'}
        submitLabel="Simpan"
        busy={saving}
        error={formError}
        onClose={() => setInventoryAction(null)}
        onSubmit={(values) => {
          if (!inventoryAction) return
          const { kind } = inventoryAction
          if (kind === 'adjust' || kind === 'opening') {
            return save(() => adjustInventory({
              purpose: kind === 'opening' ? 'OPENING' : 'ADJUSTMENT',
              item_id: String(values.get('item_id')),
              warehouse_id: String(values.get('warehouse_id')),
              date: String(values.get('date') || ''),
              quantity_delta: String(values.get('quantity_delta')),
              unit_cost: String(values.get('unit_cost') || '0'),
              memo: String(values.get('memo') || ''),
            }), kind === 'opening' ? 'Stok awal tercatat dan jurnalnya sudah diposting.' : 'Penyesuaian stok tercatat dan jurnalnya sudah diposting.', () => setInventoryAction(null))
          }
          if (kind === 'transfer') {
            return save(() => transferInventory({
              item_id: String(values.get('item_id')),
              from_warehouse_id: String(values.get('from')),
              to_warehouse_id: String(values.get('to')),
              quantity: String(values.get('quantity')),
            }), 'Stok sudah dipindahkan.', () => setInventoryAction(null))
          }
          if (kind === 'opname') {
            return save(() => stockOpname({
              item_id: String(values.get('item_id')),
              warehouse_id: String(values.get('warehouse_id')),
              counted_quantity: String(values.get('counted')),
              surplus_unit_cost: String(values.get('unit_cost') || '0'),
            }), 'Hasil hitung tercatat.', () => setInventoryAction(null))
          }
          return save(() => reserveInventory({
            document_id: String(values.get('document_id')),
            item_id: String(values.get('item_id')),
            warehouse_id: String(values.get('warehouse_id')),
            quantity: String(values.get('quantity')),
          }), 'Stok sudah ditahan untuk pesanan itu.', () => setInventoryAction(null))
        }}
      >
        {inventoryAction?.kind === 'reserve' && (
          <label>Pesanan penjualan
            <select name="document_id" required>{openSalesOrders.map((document) => <option key={document.id} value={document.id}>{document.number}</option>)}</select>
          </label>
        )}
        <label>Barang
          <select name="item_id" defaultValue={inventoryAction?.balance?.item_id ?? ''} required>
            <option value="">Pilih barang</option>
            {inventoryItems.map((item) => <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>)}
          </select>
        </label>
        {inventoryAction?.kind === 'transfer' ? (
          <div className="form-row">
            <label>Dari gudang
              <select name="from" defaultValue={inventoryAction.balance?.warehouse_id ?? ''} required>
                <option value="">Pilih gudang</option>
                {activeWarehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</option>)}
              </select>
            </label>
            <label>Ke gudang
              <select name="to" required>
                <option value="">Pilih gudang</option>
                {activeWarehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</option>)}
              </select>
            </label>
            <label>Kuantitas<input name="quantity" inputMode="decimal" required /></label>
          </div>
        ) : (
          <div className="form-row">
            <label>Gudang
              <select name="warehouse_id" defaultValue={inventoryAction?.balance?.warehouse_id ?? ''} required>
                <option value="">Pilih gudang</option>
                {activeWarehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</option>)}
              </select>
            </label>
            {(inventoryAction?.kind === 'adjust' || inventoryAction?.kind === 'opening') && <>
              <label>Tanggal<input type="date" name="date" defaultValue={localToday()} required /></label>
              <label>{inventoryAction.kind === 'opening' ? 'Kuantitas' : 'Perubahan kuantitas'}
                <input name="quantity_delta" inputMode="decimal" placeholder={inventoryAction.kind === 'opening' ? '100' : 'Contoh: 10 atau -2'} required />
              </label>
              <label>Harga pokok per unit
                <MoneyInput name="unit_cost" defaultValue="0" />
                {inventoryAction.kind === 'adjust' && <small>Isi bila stok bertambah. Pengurangan memakai harga rata-rata.</small>}
              </label>
              <label>Keterangan<input name="memo" placeholder={inventoryAction.kind === 'opening' ? 'Contoh: stok awal' : 'Contoh: barang rusak'} /></label>
            </>}
            {inventoryAction?.kind === 'opname' && <>
              <label>Hasil hitung<input name="counted" inputMode="decimal" required /></label>
              <label>Harga pokok per unit<MoneyInput name="unit_cost" defaultValue="0" /><small>Dipakai bila stok ternyata lebih.</small></label>
            </>}
            {inventoryAction?.kind === 'reserve' && <label>Kuantitas<input name="quantity" inputMode="decimal" required /></label>}
          </div>
        )}
        {inventoryAction?.balance && (
          <p className="modal-note">Saldo saat ini: <strong>{amount(quantity(inventoryAction.balance.quantity))}</strong> di {inventoryAction.balance.warehouse_name}, senilai {formatMinor(inventoryAction.balance.value_minor, scale)}.</p>
        )}
      </FormModal>

      {/* ---- Confirm dialogs ---- */}
      <ConfirmDialog
        open={advance.target !== null}
        title={advance.target ? advanceLabel(advance.target.status) + '?' : ''}
        confirmLabel={advance.target ? advanceLabel(advance.target.status) : 'Lanjutkan'}
        busy={advance.busy}
        error={advance.error}
        onClose={advance.close}
        onConfirm={() => advance.run((document) => transitionDocument(document.id, nextStatus(document.status)).then(async (result) => {
          // Daftar dimuat ulang agar menu baris langsung menawarkan langkah berikutnya.
          await Promise.all([refresh(), documentList.reload()])
          onNotice(advanceNotice(result))
        }))}
        description={advance.target?.status === 'OPEN' || advance.target?.status === 'PARTIAL'
          ? <>Menyelesaikan <strong>{advance.target.number}</strong> mencatat jurnal, piutang atau utang, dan perubahan stoknya. Setelah itu dokumen tidak bisa dibatalkan.</>
          : <>Status dokumen <strong>{advance.target?.number}</strong> akan berubah dari {documentStatusLabel(advance.target?.status).toLowerCase()} menjadi {advance.target ? documentStatusLabel(nextStatus(advance.target.status)).toLowerCase() : ''}.</>}
      />

      <ConfirmDialog
        open={cancel.target !== null}
        tone="danger"
        title="Batalkan dokumen?"
        confirmLabel="Batalkan dokumen"
        busy={cancel.busy}
        error={cancel.error}
        onClose={cancel.close}
        onConfirm={() => cancel.run((document) => transitionDocument(document.id, 'CANCELLED').then(async () => {
          await refresh()
          void documentList.reload()
          onNotice(`Dokumen ${document.number} dibatalkan.`)
        }))}
        description={<>Dokumen <strong>{cancel.target?.number}</strong> dibatalkan dan tidak bisa diproses lagi. Laporan tidak terpengaruh karena jurnalnya belum dibuat.</>}
      />

      <ConfirmDialog
        open={remove.target !== null}
        tone="danger"
        title="Hapus dokumen?"
        confirmLabel="Hapus dokumen"
        busy={remove.busy}
        error={remove.error}
        onClose={remove.close}
        onConfirm={() => remove.run((document) => deleteDocument(document.id).then(async () => {
          await refresh()
          void documentList.reload()
          onNotice(`Dokumen ${document.number} dihapus.`)
        }))}
        description={<>Dokumen <strong>{remove.target?.number}</strong> akan dihapus dari daftar. Riwayat perubahan statusnya tetap ada di Log Aktivitas.</>}
      />

      <JournalPeek
        open={journalTarget !== null}
        documentId={journalTarget?.id ?? ''}
        number={journalTarget?.number ?? ''}
        scale={scale}
        onClose={() => setJournalTarget(null)}
      />

      <ConfirmDialog
        open={release.target !== null}
        tone="danger"
        title="Lepas stok yang ditahan?"
        confirmLabel="Lepas stok"
        busy={release.busy}
        error={release.error}
        onClose={release.close}
        onConfirm={() => release.run((reservation) => releaseReservation(reservation.id).then(refresh))}
        description={<><strong>{release.target ? itemLabel(release.target.item_id) : ''}</strong> sebanyak {release.target ? amount(quantity(release.target.quantity)) : ''} kembali tersedia untuk dokumen lain.</>}
      />
    </section>
  )
}
