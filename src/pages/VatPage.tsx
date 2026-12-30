import { useCallback, useEffect, useState } from 'react'
import { getVatReport, type VatDocument, type VatReport } from '../api/tax'
import { CoretaxExport } from '../components/CoretaxExport'
import { DataTable, TablePanel, type Column } from '../components/DataTable'
import { Icon } from '../components/Icon'
import { messageOf } from '../components/Modal'
import { Button, PageHeader } from '../components/ui'
import { formatDate, formatMinor } from '../lib/money'
import { monthRange } from '../lib/period'
import { useWriteAccess } from '../lib/rbac'
import { useLedgerRefresh } from '../lib/refresh'

const documentLabels = { SALES_INVOICE: 'Faktur penjualan', SALES_RETURN: 'Retur penjualan', PURCHASE_INVOICE: 'Faktur pembelian', PURCHASE_RETURN: 'Retur pembelian' }
const isOutput = (row: VatDocument) => row.document_type.startsWith('SALES')

export function VatPage({ scale, onNotice }: { scale: number; onNotice: (value: string) => void }) {
  const { update } = useWriteAccess()
  const [exporting, setExporting] = useState(false)
  const [month, setMonth] = useState(() => monthRange().month)
  const [report, setReport] = useState<VatReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    const { start, end } = monthRange(month)
    try { setReport(await getVatReport(start, end)); setError(null) } catch (caught) { setReport(null); setError(messageOf(caught, 'Rekap PPN belum bisa dimuat. Coba lagi.')) }
  }, [month])
  useEffect(() => { void load() }, [load])
  useLedgerRefresh(() => void load())

  const amount = (value: number) => formatMinor(value, scale)
  const columns: Array<Column<VatDocument>> = [
    { header: 'Tanggal', cell: (row) => formatDate(row.document_date), sortValue: (row) => row.document_date },
    { header: 'Nomor', className: 'mono', cell: (row) => row.number },
    { header: 'Jenis', cell: (row) => documentLabels[row.document_type] },
    { header: 'Lawan transaksi', cell: (row) => <>{row.contact_name ?? '—'}<small className="field-hint">{row.tax_identifier ? `NPWP ${row.tax_identifier}` : 'NPWP belum diisi'}</small></> },
    { header: 'DPP', align: 'right', className: 'mono', cell: (row) => amount(row.base_minor), sortValue: (row) => row.base_minor },
    { header: 'PPN', align: 'right', className: 'mono', cell: (row) => amount(row.tax_minor), sortValue: (row) => row.tax_minor },
  ]
  const documents = report?.documents ?? []
  const drift = report ? [
    { label: report.output_account_label, documents: report.output_tax_minor, ledger: report.ledger_output_minor },
    { label: report.input_account_label, documents: report.input_tax_minor, ledger: report.ledger_input_minor },
  ].filter((row) => row.documents !== row.ledger) : []

  return (
    <section>
      <PageHeader title="PPN" description="Dihitung dari faktur dan retur yang sudah diposting dalam masa pajak ini." action={<label className="period-field">Masa pajak<input type="month" value={month} onChange={(event) => { if (event.target.value) setMonth(event.target.value) }} /></label>} />
      {error && <div className="notice is-error" role="alert"><Icon name="warning" /><div><p>{error}</p></div></div>}
      {report && <>
        <dl className="panel figure-row">
          <div><dt>PPN keluaran</dt><dd className="mono">{amount(report.output_tax_minor)}</dd></div>
          <div><dt>PPN masukan</dt><dd className="mono">{amount(report.input_tax_minor)}</dd></div>
          <div className="is-result"><dt>{report.payable_minor < 0 ? 'Lebih bayar' : 'Kurang bayar'}</dt><dd className="mono">{amount(Math.abs(report.payable_minor))}</dd></div>
        </dl>
        {drift.length > 0 && <div className="notice is-warning"><Icon name="warning" /><div><strong>Saldo buku besar berbeda dari faktur</strong>{drift.map((row) => <p key={row.label}>{row.label}: buku besar {amount(row.ledger)}, faktur {amount(row.documents)}.</p>)}<p>Biasanya karena ada jurnal manual ke akun PPN pada masa ini.</p></div></div>}
      </>}
      <TablePanel title="PPN keluaran" description="Faktur dan retur penjualan" action={update && <Button variant="secondary" icon="download" onClick={() => setExporting(true)}>Unduh file Coretax</Button>}>
        <DataTable columns={columns} rows={documents.filter(isOutput)} keyOf={(row) => row.document_id} loading={!report && !error} emptyIcon="vat" empty="Belum ada faktur penjualan dengan PPN di masa ini. Pilih tarif PPN di bagian total faktur." />
      </TablePanel>
      <TablePanel title="PPN masukan" description="Faktur dan retur pembelian">
        <DataTable columns={columns} rows={documents.filter((row) => !isOutput(row))} keyOf={(row) => row.document_id} loading={!report && !error} emptyIcon="vat" empty="Belum ada faktur pembelian dengan PPN di masa ini." />
      </TablePanel>
      {exporting && <CoretaxExport kind="vat" month={month} scale={scale} onClose={() => setExporting(false)} onNotice={onNotice} />}
    </section>
  )
}
