import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getReport } from '../api/accounting'
import {
  exportReport,
  getAssetDepreciation,
  getCashFlowIndirect,
  getFixedAssetRegister,
  getGeneralLedger,
  getInventoryValuation,
  getPurchasesByItem,
  getPurchasesBySupplier,
  getSalesByCustomer,
  getSalesByItem,
  getStockCard,
  type ReportFilters,
} from '../api/analytics'
import { listItems, listWarehouses } from '../api/operations'
import type { Item, Warehouse } from '../types/operations'
import type { BalanceSheet, ProfitLoss, StatementRow, TrialBalance } from '../types/accounting'
import type {
  AssetDepreciationReport,
  CashFlowIndirectReport,
  FixedAssetRegisterReport,
  GeneralLedgerReport,
  InventoryValuationReport,
  ItemTurnoverReport,
  PartnerTurnoverReport,
  StockCardReport,
} from '../types/reports'
import { Badge, Button, EmptyState, PageHeader, cx } from '../components/ui'
import { CancelledJournalFilter, useShowCancelledJournals } from '../components/CancelledJournalFilter'
import { TablePanel } from '../components/DataTable'
import { DateRange } from '../components/DateRange'
import { LookupField } from '../components/FormShell'
import { Icon } from '../components/Icon'
import { messageOf } from '../components/Modal'
import { assetStatusLabel, depreciationMethodLabel, movementLabel } from '../lib/labels'
import { localToday } from '../lib/period'
import { formatDate } from '../lib/money'

type ReportKey =
  | 'profit-loss' | 'balance-sheet' | 'trial-balance' | 'cash-flow-indirect' | 'general-ledger'
  | 'sales-by-customer' | 'sales-by-item' | 'purchases-by-supplier' | 'purchases-by-item'
  | 'inventory-valuation' | 'stock-card' | 'fixed-assets' | 'asset-depreciation'

type ReportGroup = { label: string; items: Array<{ key: ReportKey; label: string }> }

const groups: ReportGroup[] = [
  { label: 'Keuangan', items: [
    { key: 'profit-loss', label: 'Laba rugi' },
    { key: 'balance-sheet', label: 'Neraca' },
    { key: 'trial-balance', label: 'Neraca saldo' },
    { key: 'cash-flow-indirect', label: 'Arus kas' },
    { key: 'general-ledger', label: 'Buku besar' },
  ]},
  { label: 'Penjualan', items: [
    { key: 'sales-by-customer', label: 'Per pelanggan' },
    { key: 'sales-by-item', label: 'Per barang' },
  ]},
  { label: 'Pembelian', items: [
    { key: 'purchases-by-supplier', label: 'Per pemasok' },
    { key: 'purchases-by-item', label: 'Per barang' },
  ]},
  { label: 'Persediaan', items: [
    { key: 'inventory-valuation', label: 'Nilai persediaan' },
    { key: 'stock-card', label: 'Kartu stok' },
  ]},
  { label: 'Aset tetap', items: [
    { key: 'fixed-assets', label: 'Daftar aset' },
    { key: 'asset-depreciation', label: 'Riwayat penyusutan' },
  ]},
]

/** Reports that read a date window rather than a single closing date. */
const windowedReports = new Set<ReportKey>([
  'profit-loss', 'trial-balance', 'cash-flow-indirect', 'general-ledger',
  'sales-by-customer', 'sales-by-item', 'purchases-by-supplier', 'purchases-by-item',
  'stock-card', 'asset-depreciation',
])

export function ReportsPage() {
  const [showCancelled, setShowCancelled] = useShowCancelledJournals()
  const today = localToday()
  const [report, setReport] = useState<ReportKey>('profit-loss')
  const [startDate, setStartDate] = useState(`${today.slice(0, 8)}01`)
  const [endDate, setEndDate] = useState(today)
  const [itemId, setItemId] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [payload, setPayload] = useState<{ key: ReportKey; data: unknown } | null>(null)
  const requestVersion = useRef(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void Promise.allSettled([listItems(), listWarehouses()]).then(([itemResult, warehouseResult]) => {
      if (itemResult.status === 'fulfilled') setItems(itemResult.value ?? [])
      if (warehouseResult.status === 'fulfilled') setWarehouses(warehouseResult.value ?? [])
    })
  }, [])

  const filters = useMemo<ReportFilters>(() => ({
    start_date: windowedReports.has(report) ? startDate : undefined,
    end_date: endDate,
    item_id: itemId || undefined,
    warehouse_id: warehouseId || undefined,
    hide_cancelled: report === 'general-ledger' ? !showCancelled : undefined,
  }), [report, startDate, endDate, itemId, warehouseId, showCancelled])

  // Kartu stok baru bisa disusun setelah barangnya dipilih.
  const blockedOnItem = report === 'stock-card' && !itemId

  const load = useCallback(async () => {
    if (blockedOnItem) return
    const version = ++requestVersion.current
    setLoading(true)
    setError(null)
    try {
      const data = await fetchReport(report, filters)
      if (version === requestVersion.current) setPayload({ key: report, data })
    } catch (caught) {
      if (version !== requestVersion.current) return
      setPayload(null)
      setError(messageOf(caught, 'Laporan gagal disusun.'))
    } finally {
      if (version === requestVersion.current) setLoading(false)
    }
  }, [report, filters, blockedOnItem])

  useEffect(() => { void load() }, [load])

  return (
    <section>
      <PageHeader
        title="Daftar laporan"
        description="Angkanya diambil dari jurnal dan dokumen yang sudah diposting."
      />

      <label className="report-pick">Jenis laporan
        <select value={report} onChange={(event) => setReport(event.target.value as typeof report)}>
          {groups.map((group) => <optgroup key={group.label} label={group.label}>{group.items.map((item) => <option key={item.key} value={item.key}>{reportTitle(item.key)}</option>)}</optgroup>)}
        </select>
      </label>
      <div className="report-nav">
        {groups.map((group) => (
          <div key={group.label}>
            <p id={`grup-${group.label}`}>{group.label}</p>
            <div className="tabs" role="group" aria-labelledby={`grup-${group.label}`}>
              {group.items.map((item) => (
                <button type="button" key={item.key} aria-pressed={report === item.key} className={report === item.key ? 'active' : undefined} onClick={() => setReport(item.key)}>{item.label}</button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <TablePanel
        title={reportTitle(report)}
        description={windowedReports.has(report) ? `${formatDate(startDate)} sampai ${formatDate(endDate)}` : `Per ${formatDate(endDate)}`}
        className="!mt-0"
        action={<div className="page-actions" role="group" aria-label="Unduh laporan">
          {([['pdf', 'PDF'], ['xlsx', 'Excel'], ['csv', 'CSV']] as const).map(([format, label]) => (
            <Button key={format} variant="secondary" icon="download" disabled={blockedOnItem} aria-label={`Unduh ${label}`}
              onClick={() => void exportReport(report, format, filters).catch((caught) => setError(messageOf(caught, 'Laporan gagal diunduh.')))}>{label}</Button>
          ))}
        </div>}
        toolbar={<>
          {windowedReports.has(report)
            ? <DateRange start={startDate} end={endDate} onStart={setStartDate} onEnd={setEndDate} />
            : <label className="date-range"><span>Per tanggal</span><input type="date" value={endDate} onChange={(event) => event.target.value && setEndDate(event.target.value)} /></label>}
          {report === 'stock-card' && <LookupField hideLabel label="Barang" value={itemId} onChange={setItemId} placeholder="Pilih barang" options={items.map((item) => ({ value: item.id, label: `${item.sku} · ${item.name}` }))} />}
          {(report === 'stock-card' || report === 'inventory-valuation') && <LookupField hideLabel label="Gudang" value={warehouseId} onChange={setWarehouseId} placeholder="Semua gudang" options={warehouses.map((warehouse) => ({ value: warehouse.id, label: `${warehouse.code} · ${warehouse.name}` }))} />}
          {report === 'general-ledger' && <CancelledJournalFilter checked={showCancelled} onChange={setShowCancelled} />}
        </>}
      >
        <div className="report-body">
          {blockedOnItem ? <EmptyState icon="tag">Pilih barang untuk melihat kartu stoknya.</EmptyState>
            : loading ? <div className="loading" role="status">Menyusun laporan…</div>
            : error ? <EmptyState icon="warning">{error}</EmptyState>
            : <ReportBody report={report} payload={payload?.key === report ? payload.data : null} />}
        </div>
      </TablePanel>
    </section>
  )
}

/** "Per barang" ada di Penjualan dan Pembelian, jadi judulnya menyebut kelompoknya. */
function reportTitle(key: ReportKey): string {
  const group = groups.find((candidate) => candidate.items.some((item) => item.key === key))
  const label = group?.items.find((item) => item.key === key)?.label ?? ''
  return label.startsWith('Per ') ? `${group?.label} ${label.toLowerCase()}` : label
}

async function fetchReport(report: ReportKey, filters: ReportFilters): Promise<unknown> {
  switch (report) {
    case 'profit-loss': case 'balance-sheet': case 'trial-balance':
      return getReport(report, filters.start_date ?? '', filters.end_date ?? '')
    case 'cash-flow-indirect': return getCashFlowIndirect(filters)
    case 'general-ledger': return getGeneralLedger(filters)
    case 'sales-by-customer': return getSalesByCustomer(filters)
    case 'sales-by-item': return getSalesByItem(filters)
    case 'purchases-by-supplier': return getPurchasesBySupplier(filters)
    case 'purchases-by-item': return getPurchasesByItem(filters)
    case 'inventory-valuation': return getInventoryValuation(filters)
    case 'stock-card': return getStockCard(filters)
    case 'fixed-assets': return getFixedAssetRegister(filters)
    case 'asset-depreciation': return getAssetDepreciation(filters)
  }
}

function ReportBody({ report, payload }: { report: ReportKey; payload: unknown }) {
  if (!payload) return <EmptyState>Belum ada data pada filter ini.</EmptyState>
  switch (report) {
    case 'profit-loss': return <ProfitLossView report={payload as ProfitLoss} />
    case 'balance-sheet': return <BalanceSheetView report={payload as BalanceSheet} />
    case 'trial-balance': return <TrialBalanceView report={payload as TrialBalance} />
    case 'cash-flow-indirect': return <CashFlowView report={payload as CashFlowIndirectReport} />
    case 'general-ledger': return <GeneralLedgerView report={payload as GeneralLedgerReport} />
    case 'sales-by-customer': case 'purchases-by-supplier':
      return <PartnerView report={payload as PartnerTurnoverReport} label={report === 'sales-by-customer' ? 'Pelanggan' : 'Pemasok'} />
    case 'sales-by-item': case 'purchases-by-item':
      return <ItemView report={payload as ItemTurnoverReport} />
    case 'inventory-valuation': return <ValuationView report={payload as InventoryValuationReport} />
    case 'stock-card': return <StockCardView report={payload as StockCardReport} />
    case 'fixed-assets': return <AssetRegisterView report={payload as FixedAssetRegisterReport} />
    case 'asset-depreciation': return <DepreciationView report={payload as AssetDepreciationReport} />
  }
}

function Row({ label, value, strong, subtotal, total }: { label: ReactNode; value: string; strong?: boolean; subtotal?: boolean; total?: boolean }) {
  return <div className={cx('report-row', strong && 'strong', subtotal && 'subtotal', total && 'total')}><span>{label}</span><span className="mono">{amount(value.startsWith('-') ? `(${value.slice(1)})` : value)}</span></div>
}

/**
 * Satu kelompok akun beserta jumlahnya. Akun bernilai nol tidak ditulis, dan
 * kelompok yang kosong disembunyikan kecuali `always`.
 */
function AccountGroup({ title, rows, type, totalLabel, total, always, strong }: { title: string; rows: StatementRow[]; type: string; totalLabel: string; total: string; always?: boolean; strong?: boolean }) {
  const lines = rows.filter((row) => row.account_type === type && Number(row.amount) !== 0)
  if (lines.length === 0 && Number(total) === 0 && !always) return null
  return <section className="report-group" aria-label={title}>
    <h3>{title}</h3>
    {lines.map((line) => <Row key={line.account_id} label={<>{line.account_code && <span className="mono">{line.account_code}</span>} {line.account_name}</>} value={line.amount} />)}
    <Row label={totalLabel} value={total} subtotal={!strong} strong={strong} />
  </section>
}

function ProfitLossView({ report }: { report: ProfitLoss }) {
  const group = { rows: report.rows }
  return <div className="statement">
    <AccountGroup {...group} always title="Pendapatan" type="REVENUE" totalLabel="Jumlah pendapatan" total={report.revenue} />
    <AccountGroup {...group} title="Harga pokok penjualan" type="COGS" totalLabel="Jumlah harga pokok penjualan" total={report.cost_of_goods_sold} />
    <Row label="Laba kotor" value={report.gross_profit} strong />
    <AccountGroup {...group} title="Beban operasional" type="EXPENSE" totalLabel="Jumlah beban operasional" total={report.operating_expense} />
    <AccountGroup {...group} title="Pendapatan lain" type="OTHER_INCOME" totalLabel="Jumlah pendapatan lain" total={report.other_income} />
    <AccountGroup {...group} title="Beban lain" type="OTHER_EXPENSE" totalLabel="Jumlah beban lain" total={report.other_expense} />
    <Row label={report.net_profit.startsWith('-') ? 'Rugi bersih' : 'Laba bersih'} value={report.net_profit} total />
  </div>
}

function BalanceSheetView({ report }: { report: BalanceSheet }) {
  const group = { rows: report.rows }
  // Laba yang belum ditutup ke modal ditulis sebagai baris ekuitas.
  const earnings: StatementRow = { account_id: 'earnings', account_code: '', account_name: report.current_earnings.startsWith('-') ? 'Rugi berjalan' : 'Laba berjalan', account_type: 'EQUITY', amount: report.current_earnings }
  return <div className="statement">
    <AccountGroup {...group} always strong title="Aset" type="ASSET" totalLabel="Total aset" total={report.total_assets} />
    <AccountGroup {...group} title="Liabilitas" type="LIABILITY" totalLabel="Jumlah liabilitas" total={report.total_liabilities} />
    <AccountGroup rows={[...report.rows, earnings]} title="Ekuitas" type="EQUITY" totalLabel="Jumlah ekuitas" total={report.equity_with_earnings} />
    <Row label="Total liabilitas dan ekuitas" value={report.liabilities_and_equity} total />
    <Check ok={report.balanced} yes="Neraca seimbang" no="Neraca tidak seimbang" />
  </div>
}

function TrialBalanceView({ report }: { report: TrialBalance }) {
  if (report.rows.length === 0) return <EmptyState>Belum ada saldo akun pada periode ini.</EmptyState>
  return <>
    <div className="table-wrap"><table>
      <thead><tr><th>Kode</th><th>Akun</th><th className="number">Debit</th><th className="number">Kredit</th></tr></thead>
      <tbody>{report.rows.map((row) => (
        <tr key={row.account_id}><td className="mono">{row.account_code}</td><td>{row.account_name}</td>
          <td className="number mono">{amount(row.debit)}</td><td className="number mono">{amount(row.credit)}</td></tr>
      ))}</tbody>
      <tfoot><tr><th colSpan={2}>Total</th><th className="number">{amount(report.total_debit)}</th><th className="number">{amount(report.total_credit)}</th></tr></tfoot>
    </table></div>
    <Check ok={report.balanced} yes="Neraca saldo seimbang" no="Neraca saldo tidak seimbang" />
  </>
}

/** Baris bernama sama (misalnya beberapa stok awal) dijumlahkan jadi satu. */
function mergeByName<T extends { account_name: string; amount: string }>(lines: T[]): Array<[name: string, amount: string]> {
  const sums = new Map<string, number>()
  for (const line of lines) sums.set(line.account_name, (sums.get(line.account_name) ?? 0) + Number(line.amount))
  return [...sums].map(([name, sum]) => [name, String(Number(sum.toFixed(4)))])
}

function CashFlowView({ report }: { report: CashFlowIndirectReport }) {
  return <div className="statement">
    <Row label="Laba bersih" value={report.net_profit} strong />
    {mergeByName(report.non_cash_adjustments).map(([name, sum]) => <Row key={name} label={`Bukan kas: ${name}`} value={sum} />)}
    {report.working_capital_changes.map((line) => <Row key={line.account_id} label={`Modal kerja: ${line.account_name}`} value={line.amount} />)}
    <Row label="Arus kas dari operasi" value={report.operating_total} total />
    {report.investing.map((line) => <Row key={line.account_id} label={line.account_name} value={line.amount} />)}
    <Row label="Arus kas dari investasi" value={report.investing_total} strong />
    {report.financing.map((line) => <Row key={line.account_id} label={line.account_name} value={line.amount} />)}
    <Row label="Arus kas dari pendanaan" value={report.financing_total} strong />
    {(report.unclassified ?? []).map((line) => <Row key={line.account_id} label={`Belum dikelompokkan: ${line.account_code} ${line.account_name}`} value={line.amount} />)}
    {(report.unclassified?.length ?? 0) > 0 && <p className="balance-error">Pilih kelompok arus kas akun ini di Daftar Akun.</p>}
    {report.exchange_effect && Number(report.exchange_effect) !== 0 && <Row label="Dampak kurs pada kas dan bank" value={report.exchange_effect} />}
    <Row label="Kenaikan atau penurunan kas" value={report.net_change} total />
    <Row label="Kas awal" value={report.opening_cash} />
    <Row label="Kas akhir" value={report.closing_cash} strong />
    <Check ok={report.reconciled} yes="Cocok dengan mutasi kas dan bank" no="Tidak cocok dengan mutasi kas dan bank" />
  </div>
}

function GeneralLedgerView({ report }: { report: GeneralLedgerReport }) {
  if (report.accounts.length === 0) return <EmptyState>Belum ada mutasi pada periode ini.</EmptyState>
  return <div className="grid gap-4">
    {report.accounts.map((account) => (
      <div key={account.account_id}>
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <strong className="text-sm text-slate-900"><span className="mono">{account.account_code}</span> · {account.account_name}</strong>
          <span className="text-[11px] text-slate-500">Saldo awal <span className="mono">{amount(account.opening_balance)}</span></span>
        </div>
        <div className="table-wrap"><table>
          <thead><tr><th>Tanggal</th><th>Nomor jurnal</th><th>Keterangan</th><th className="number">Debit</th><th className="number">Kredit</th><th className="number">Saldo</th></tr></thead>
          <tbody>{account.entries.map((entry, index) => (
            <tr key={`${entry.journal_id}-${index}`}>
              <td className="cell-fit">{formatDate(entry.transaction_date)}</td><td className="mono">{entry.journal_number}</td><td>{entry.description}</td>
              <td className="number mono">{amount(entry.debit)}</td><td className="number mono">{amount(entry.credit)}</td>
              <td className="number mono">{amount(entry.running_balance)}</td>
            </tr>
          ))}</tbody>
          <tfoot><tr><th colSpan={3}>Saldo akhir</th><th className="number">{amount(account.total_debit)}</th><th className="number">{amount(account.total_credit)}</th><th className="number">{amount(account.closing_balance)}</th></tr></tfoot>
        </table></div>
      </div>
    ))}
  </div>
}

function PartnerView({ report, label }: { report: PartnerTurnoverReport; label: string }) {
  if (report.rows.length === 0) return <EmptyState>Belum ada transaksi selesai pada periode ini.</EmptyState>
  return <div className="table-wrap"><table>
    <thead><tr><th>{label}</th><th className="number">Dokumen</th><th className="number">Subtotal</th><th className="number">Diskon</th><th className="number">Pajak</th><th className="number">Total</th></tr></thead>
    <tbody>{report.rows.map((row, index) => (
      <tr key={row.contact_id ?? `row-${index}`}><td>{row.contact_name}</td><td className="number mono">{row.document_count}</td>
        <td className="number mono">{amount(row.subtotal)}</td><td className="number mono">{amount(row.discount)}</td>
        <td className="number mono">{amount(row.tax)}</td><td className="number mono">{amount(row.total)}</td></tr>
    ))}</tbody>
    <tfoot><tr><th colSpan={5}>Total</th><th className="number">{amount(report.total)}</th></tr></tfoot>
  </table></div>
}

function ItemView({ report }: { report: ItemTurnoverReport }) {
  if (report.rows.length === 0) return <EmptyState>Belum ada transaksi selesai pada periode ini.</EmptyState>
  return <div className="table-wrap"><table>
    <thead><tr><th>SKU</th><th>Barang</th><th className="number">Kuantitas</th><th className="number">Subtotal</th><th className="number">Pajak</th><th className="number">Total</th></tr></thead>
    <tbody>{report.rows.map((row, index) => (
      <tr key={row.item_id ?? `row-${index}`}><td className="mono">{row.sku || '—'}</td><td>{row.item_name}</td>
        <td className="number mono">{quantity(row.quantity)}</td><td className="number mono">{amount(row.subtotal)}</td>
        <td className="number mono">{amount(row.tax)}</td><td className="number mono">{amount(row.total)}</td></tr>
    ))}</tbody>
    <tfoot><tr><th colSpan={5}>Total</th><th className="number">{amount(report.total)}</th></tr></tfoot>
  </table></div>
}

function ValuationView({ report }: { report: InventoryValuationReport }) {
  if (report.rows.length === 0) return <EmptyState>Belum ada saldo persediaan.</EmptyState>
  return <div className="table-wrap"><table>
    <thead><tr><th>SKU</th><th>Barang</th><th>Gudang</th><th className="number">Kuantitas</th><th className="number">Biaya rata-rata</th><th className="number">Nilai</th></tr></thead>
    <tbody>{report.rows.map((row) => (
      <tr key={`${row.item_id}-${row.warehouse_code}`}><td className="mono">{row.sku}</td><td>{row.item_name}</td><td>{row.warehouse_name}</td>
        <td className="number mono">{quantity(row.quantity)}</td><td className="number mono">{amount(row.average_cost)}</td>
        <td className="number mono">{amount(row.value)}</td></tr>
    ))}</tbody>
    <tfoot><tr><th colSpan={5}>Total nilai persediaan</th><th className="number">{amount(report.total)}</th></tr></tfoot>
  </table></div>
}

function StockCardView({ report }: { report: StockCardReport }) {
  return <>
    <div className="mb-3 flex flex-wrap gap-2">
      <Badge>Awal {quantity(report.opening_quantity)}, senilai {amount(report.opening_value)}</Badge>
      <Badge>Akhir {quantity(report.closing_quantity)}, senilai {amount(report.closing_value)}</Badge>
    </div>
    {report.entries.length === 0 ? <EmptyState>Tidak ada pergerakan pada periode ini.</EmptyState> : (
      <div className="table-wrap"><table>
        <thead><tr><th>Tanggal</th><th>Jenis</th><th>Dokumen</th><th className="number">Kuantitas</th><th className="number">Nilai</th><th className="number">Saldo kuantitas</th><th className="number">Saldo nilai</th></tr></thead>
        <tbody>{report.entries.map((entry, index) => (
          <tr key={`${entry.occurred_at}-${index}`}>
            <td className="cell-fit">{formatDate(entry.occurred_at)}</td><td>{movementLabel(entry.movement_type)}</td>
            <td className="mono">{entry.document_number ?? '—'}</td>
            <td className="number mono">{quantity(entry.quantity_delta)}</td><td className="number mono">{amount(entry.value_delta)}</td>
            <td className="number mono">{quantity(entry.running_quantity)}</td><td className="number mono">{amount(entry.running_value)}</td>
          </tr>
        ))}</tbody>
      </table></div>
    )}
  </>
}

function AssetRegisterView({ report }: { report: FixedAssetRegisterReport }) {
  if (report.rows.length === 0) return <EmptyState>Belum ada aset tetap.</EmptyState>
  return <div className="table-wrap"><table>
    <thead><tr><th>Kode</th><th>Aset</th><th>Perolehan</th><th>Metode</th><th>Status</th><th className="number">Harga perolehan</th><th className="number">Akumulasi</th><th className="number">Nilai buku</th></tr></thead>
    <tbody>{report.rows.map((row) => (
      <tr key={row.asset_id}><td className="mono">{row.code}</td><td>{row.name}</td><td className="cell-fit">{formatDate(row.acquisition_date)}</td>
        <td>{depreciationMethodLabel(row.depreciation_method)}</td>
        <td><Badge tone={row.status === 'ACTIVE' ? 'success' : 'neutral'}>{assetStatusLabel(row.status)}</Badge>{row.status === 'DISPOSED' && <small className="block">Nilai sebelum dilepas</small>}</td>
        <td className="number mono">{amount(row.acquisition)}</td><td className="number mono">{amount(row.accumulated_depreciation)}</td>
        <td className="number mono">{amount(row.book_value)}</td></tr>
    ))}</tbody>
    <tfoot><tr><th colSpan={5}>Total aset yang masih dipakai</th><th className="number">{amount(report.total_acquisition)}</th>
      <th className="number">{amount(report.total_accumulated_depreciation)}</th><th className="number">{amount(report.total_book_value)}</th></tr></tfoot>
  </table></div>
}

function Check({ ok, yes, no }: { ok: boolean; yes: string; no: string }) {
  return <p className={ok ? 'balance-ok' : 'balance-error'}><Icon name={ok ? 'check' : 'warning'} />{ok ? yes : no}</p>
}

function DepreciationView({ report }: { report: AssetDepreciationReport }) {
  if (report.rows.length === 0) return <EmptyState>Belum ada penyusutan yang diposting.</EmptyState>
  return <div className="table-wrap"><table>
    <thead><tr><th>Periode</th><th>Kode</th><th>Aset</th><th className="number">Jumlah</th></tr></thead>
    <tbody>{report.rows.map((row, index) => (
      <tr key={`${row.asset_id}-${index}`}><td className="cell-fit">{formatDate(row.period_date)}</td><td className="mono">{row.code}</td><td>{row.name}</td>
        <td className="number mono">{amount(row.amount)}</td></tr>
    ))}</tbody>
    <tfoot><tr><th colSpan={3}>Total</th><th className="number">{amount(report.total)}</th></tr></tfoot>
  </table></div>
}

/** Formats a plain decimal string with Indonesian digit grouping. */
export function amount(value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  const wrapped = value.startsWith('(') && value.endsWith(')')
  const inner = wrapped ? value.slice(1, -1) : value
  const sign = inner.startsWith('-') ? '-' : ''
  const bare = sign ? inner.slice(1) : inner
  const [whole, fraction] = bare.split('.')
  if (!whole || !/^\d+$/.test(whole)) return value
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const formatted = sign + grouped + (fraction ? `,${fraction}` : '')
  return wrapped ? `(${formatted})` : formatted
}

/** Trims the six-decimal storage form down to what a human reads. */
export function quantity(value: string): string {
  if (!value.includes('.')) return value
  return value.replace(/\.?0+$/, '') || '0'
}
