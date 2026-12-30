import { useCallback, useEffect, useMemo, useState } from 'react'
import { downloadExport, getLedger, listAccounts } from '../api/accounting'
import type { Account, LedgerRow } from '../types/accounting'
import { useLedgerRefresh } from '../lib/refresh'
import { Button, PageHeader } from '../components/ui'
import { DataTable, SearchInput, TablePanel, type Column } from '../components/DataTable'
import { CancelledJournalFilter, useShowCancelledJournals } from '../components/CancelledJournalFilter'
import { messageOf } from '../components/Modal'
import { LookupField } from '../components/FormShell'
import { decimal, formatMoney, formatDate } from '../lib/money'
import { localToday, monthStart } from '../lib/period'
import { DateRange } from '../components/DateRange'

// Nilai dari API berbentuk desimal mentah ("75000.00"); jumlah desimalnya
// mengikuti skala mata uang perusahaan.
const scaleOf = (value: string | undefined) => value?.split('.')[1]?.length ?? 0

export function LedgerPage() {
  const [showCancelled, setShowCancelled] = useShowCancelledJournals()
  const [start, setStart] = useState(() => monthStart())
  const [end, setEnd] = useState(() => localToday())
  const [rows, setRows] = useState<LedgerRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [accounts, setAccounts] = useState<Account[]>([])
  const [accountId, setAccountId] = useState('')

  useEffect(() => { void listAccounts().then((value) => setAccounts(value ?? [])).catch(() => undefined) }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try { setRows(await getLedger(start, end, !showCancelled, accountId) ?? []); setError(null) }
    catch (caught) { setRows([]); setError(messageOf(caught, 'Buku besar gagal dimuat.')) }
    finally { setLoading(false) }
  }, [start, end, showCancelled, accountId])

  useEffect(() => { void load() }, [load])
  // Tab tetap ter-mount saat pengguna pindah ke Kas Masuk/Keluar, jadi buku
  // besar memuat ulang begitu ada jurnal baru diposting di halaman lain.
  useLedgerRefresh(() => void load())

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase()
    if (!needle) return rows
    return rows.filter((row) => `${row.journal_number} ${row.account_code} ${row.account_name} ${row.description}`.toLowerCase().includes(needle))
  }, [rows, search])

  const scale = scaleOf(rows[0]?.debit)
  const money = (value: string) => formatMoney(decimal(value), scale)
  const totalDebit = visible.reduce((sum, row) => sum + decimal(row.debit), 0)
  const totalCredit = visible.reduce((sum, row) => sum + decimal(row.credit), 0)
  // Saldo berjalan dihitung per akun, jadi saldo akhir hanya bermakna saat
  // satu akun dipilih.
  const closing = accountId && rows.length > 0 ? rows[rows.length - 1].balance : null

  const columns: Array<Column<LedgerRow>> = [
    { header: 'Tanggal', width: '110px', cell: (row) => formatDate(row.transaction_date) },
    { header: 'Nomor jurnal', className: 'mono', cell: (row) => row.journal_number },
    { header: 'Akun', cell: (row) => <><strong>{row.account_code}</strong><small className="block">{row.account_name}</small></> },
    { header: 'Keterangan', cell: (row) => row.description },
    { header: 'Debit', align: 'right', className: 'mono', cell: (row) => money(row.debit) },
    { header: 'Kredit', align: 'right', className: 'mono', cell: (row) => money(row.credit) },
    { header: 'Saldo', align: 'right', className: 'mono', cell: (row) => money(row.balance) },
  ]

  return (
    <section>
      <PageHeader
        title="Buku besar"
        description="Semua mutasi yang sudah diposting. Pilih satu akun untuk melihat saldo akhirnya."
        action={<Button variant="secondary" icon="download" onClick={() => void downloadExport('ledger', start, end, !showCancelled)}>Unduh CSV</Button>}
      />

      <TablePanel
        title="Mutasi akun"
        description={`${formatDate(start)} sampai ${formatDate(end)}`}
        badge={`${visible.length} baris`}
        className="!mt-0"
        toolbar={<>
          <DateRange start={start} end={end} onStart={setStart} onEnd={setEnd} />
          <LookupField hideLabel label="Akun" value={accountId} onChange={setAccountId} placeholder="Semua akun" options={accounts.map((account) => ({ value: account.id, label: `${account.code} · ${account.name}` }))} />
          <SearchInput value={search} onChange={setSearch} placeholder="Cari jurnal, akun, atau keterangan" />
          <CancelledJournalFilter checked={showCancelled} onChange={setShowCancelled} />
        </>}
      >
        <DataTable
          search={false}
          columns={columns}
          rows={visible}
          keyOf={(row) => `${row.journal_id}-${row.account_code}-${row.debit}-${row.credit}-${row.balance}`}
          loading={loading}
          emptyIcon="ledger"
          footer={visible.length > 0 && <tfoot><tr>
            <th colSpan={4}>{closing !== null ? 'Total dan saldo akhir' : 'Total'}</th>
            <th className="number mono">{formatMoney(totalDebit, scale)}</th>
            <th className="number mono">{formatMoney(totalCredit, scale)}</th>
            <th className="number mono">{closing !== null ? money(closing) : '—'}</th>
          </tr></tfoot>}
          empty={error ? error : rows.length === 0 ? 'Tidak ada mutasi pada rentang tanggal ini.' : 'Tidak ada baris yang cocok dengan pencarian.'}
        />
      </TablePanel>
    </section>
  )
}
