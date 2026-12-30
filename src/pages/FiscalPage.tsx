import { useCallback, useEffect, useState } from 'react'
import { addFiscalAdjustment, deleteFiscalAdjustment, getFiscalReport, saveFiscalSettings, type FiscalAdjustment, type FiscalReport, type RateMode } from '../api/tax'
import { AccountSelect } from '../components/AccountSelect'
import { AddButton, DataTable, TablePanel, type Column } from '../components/DataTable'
import { FieldHint } from '../components/FieldHint'
import { Icon } from '../components/Icon'
import { ConfirmDialog, FormModal, messageOf, useConfirm } from '../components/Modal'
import { Button, MoneyInput, PageHeader, cx } from '../components/ui'
import { toAccountOptions } from '../lib/accounts'
import { decimal, formatDate, formatMinor, fromMinor } from '../lib/money'
import { useWriteAccess } from '../lib/rbac'
import { useLedgerRefresh } from '../lib/refresh'
import type { Account } from '../types/accounting'

type FiscalRow = FiscalReport['rows'][number]
const incomeOrExpense = ['REVENUE', 'COGS', 'EXPENSE', 'OTHER_INCOME', 'OTHER_EXPENSE']
const examples = {
  POSITIVE: 'Biaya yang tidak boleh dikurangkan, misalnya sumbangan, denda pajak, atau jamuan tanpa daftar nominatif.',
  NEGATIVE: 'Penghasilan yang sudah kena PPh final atau bukan objek pajak, misalnya bunga bank dan sewa bangunan.',
}

export function FiscalPage({ accounts, scale, onNotice }: { accounts: Account[]; scale: number; onNotice: (value: string) => void }) {
  const { update } = useWriteAccess()
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [report, setReport] = useState<FiscalReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [adjusting, setAdjusting] = useState<{ accountId: string } | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const removal = useConfirm<FiscalAdjustment>()
  const load = useCallback(async () => {
    try { setReport(await getFiscalReport(year)); setError(null) } catch (caught) { setReport(null); setError(messageOf(caught, 'Rekonsiliasi fiskal belum bisa dimuat. Coba lagi.')) }
  }, [year])
  useEffect(() => { void load() }, [load])
  useLedgerRefresh(() => void load())

  const amount = (value: number) => value < 0 ? `(${formatMinor(-value, scale)})` : formatMinor(value, scale)
  const nameOf = (id: string | null) => { const account = accounts.find((item) => item.id === id); return account ? `${account.code} · ${account.name}` : 'Tidak terkait akun' }
  const columns: Array<Column<FiscalRow>> = [
    { header: 'Akun', cell: (row) => <><span className="mono">{row.account_code}</span> · {row.account_name}</> },
    { header: 'Komersial', align: 'right', className: 'mono', cell: (row) => amount(row.commercial_minor), sortValue: (row) => row.commercial_minor },
    { header: 'Koreksi positif', align: 'right', className: 'mono', cell: (row) => row.positive_minor ? amount(row.positive_minor) : '–', sortValue: (row) => row.positive_minor },
    { header: 'Koreksi negatif', align: 'right', className: 'mono', cell: (row) => row.negative_minor ? amount(row.negative_minor) : '–', sortValue: (row) => row.negative_minor },
    { header: 'Fiskal', align: 'right', className: 'mono', cell: (row) => amount(row.fiscal_minor), sortValue: (row) => row.fiscal_minor },
  ]
  const adjustmentColumns: Array<Column<FiscalAdjustment>> = [
    { header: 'Alasan', cell: (row) => row.description },
    { header: 'Akun', cell: (row) => nameOf(row.account_id) },
    { header: 'Arah', cell: (row) => row.direction === 'POSITIVE' ? 'Positif' : 'Negatif' },
    { header: 'Sifat', cell: (row) => row.nature === 'PERMANENT' ? 'Beda tetap' : 'Beda waktu' },
    { header: 'Nominal', align: 'right', className: 'mono', cell: (row) => amount(row.amount_minor), sortValue: (row) => row.amount_minor },
  ]
  const years = Array.from({ length: 6 }, (_, index) => new Date().getFullYear() - index)
  const rateNote = !report ? '' : report.rate_mode === 'MANUAL' ? `Tarif ${(report.manual_rate_basis_points / 100).toLocaleString('id-ID')}%`
    : report.rate_mode === 'ARTICLE_31E' && report.article_31e_eligible ? `Tarif 11% atas ${amount(report.reduced_income_minor)}${report.reduced_income_minor < report.taxable_income_minor ? ', sisanya 22%' : ''} (Pasal 31E)`
      : report.rate_mode === 'ARTICLE_31E' && report.gross_revenue_minor > 0 ? 'Tarif 22%. Peredaran bruto di atas Rp50 miliar, jadi fasilitas Pasal 31E tidak berlaku.' : 'Tarif 22%'

  return (
    <section>
      <PageHeader title="Rekonsiliasi fiskal" description={report ? `Tahun buku ${formatDate(report.start_date)} sampai ${formatDate(report.end_date)}. Koreksi di sini tidak mengubah jurnal.` : 'Dari laba komersial ke laba fiskal dan PPh badan.'} action={<label className="period-field">Tahun pajak<select value={year} onChange={(event) => setYear(Number(event.target.value))}>{years.map((value) => <option key={value}>{value}</option>)}</select></label>} />
      {error && <div className="notice is-error" role="alert"><Icon name="warning" /><div><p>{error}</p></div></div>}
      {!report && !error && <div className="loading" role="status">Memuat rekonsiliasi…</div>}
      {report && <>
        <div className="panel fiscal-sheet">
          <div className="fiscal-head"><h2>Perhitungan PPh badan {year}</h2>{update && <Button variant="secondary" icon="edit" onClick={() => setSettingsOpen(true)}>Atur tarif dan kredit pajak</Button>}</div>
          <dl>
            <Line label="Laba komersial" value={amount(report.commercial_profit_minor)} />
            <Line label="Koreksi positif" value={`+ ${amount(report.positive_minor)}`} />
            <Line label="Koreksi negatif" value={`− ${amount(report.negative_minor)}`} />
            <Line label="Laba fiskal" value={amount(report.fiscal_profit_minor)} strong />
            <Line label="Kompensasi kerugian" value={`− ${amount(report.loss_compensation_minor)}`} />
            <Line label="Penghasilan kena pajak" note="Dibulatkan ke bawah ke ribuan" value={amount(report.taxable_income_minor)} strong />
            <Line label="PPh terutang" note={rateNote} value={amount(report.tax_due_minor)} />
            <Line label="Dipotong pelanggan" note="Dari PPh Potong/Pungut yang bukan final" value={`− ${amount(report.withheld_credit_minor)}`} />
            <Line label="Angsuran PPh 25" value={`− ${amount(report.installment_minor)}`} />
            <Line label="Kredit pajak lain" value={`− ${amount(report.other_credit_minor)}`} />
            <Line label={report.balance_minor < 0 ? 'Lebih bayar (PPh 28A)' : 'Kurang bayar (PPh 29)'} value={formatMinor(Math.abs(report.balance_minor), scale)} total />
          </dl>
        </div>
        <TablePanel title="Koreksi fiskal" description="Alasan setiap koreksi tersimpan untuk pemeriksaan." action={<AddButton onClick={() => setAdjusting({ accountId: '' })}>Koreksi</AddButton>}>
          <DataTable columns={adjustmentColumns} rows={report.adjustments} keyOf={(row) => row.id} emptyIcon="fiscal" empty="Belum ada koreksi. Tanpa koreksi, laba fiskal sama dengan laba komersial." rowActions={[{ label: 'Hapus koreksi', icon: 'trash', danger: true, onSelect: removal.open }]} />
        </TablePanel>
        <TablePanel title="Pendapatan dan beban" description="Angka komersial sama dengan laporan laba rugi.">
          <DataTable columns={columns} rows={report.rows} keyOf={(row) => row.account_id} emptyIcon="reports" empty="Belum ada pendapatan atau beban di tahun ini." rowActions={[{ label: 'Tambah koreksi', icon: 'plus', operation: 'create', onSelect: (row) => setAdjusting({ accountId: row.account_id }) }]} />
        </TablePanel>
        {adjusting && <AdjustmentForm year={year} accounts={accounts} initialAccount={adjusting.accountId} onClose={() => setAdjusting(null)} onSaved={(value) => { setReport(value); setAdjusting(null); onNotice('Koreksi fiskal ditambahkan.') }} />}
        {settingsOpen && <RateForm report={report} scale={scale} onClose={() => setSettingsOpen(false)} onSaved={(value) => { setReport(value); setSettingsOpen(false); onNotice('Perhitungan PPh badan diperbarui.') }} />}
      </>}
      <ConfirmDialog open={removal.target !== null} tone="danger" title="Hapus koreksi?" confirmLabel="Hapus koreksi" busy={removal.busy} error={removal.error} onClose={removal.close} description={<>Koreksi <strong>{removal.target?.description}</strong> akan dihapus dan PPh badan dihitung ulang.</>} onConfirm={() => removal.run(async (row) => { await deleteFiscalAdjustment(row.id); await load(); onNotice('Koreksi dihapus.') })} />
    </section>
  )
}

function Line({ label, note, value, strong, total }: { label: string; note?: string; value: string; strong?: boolean; total?: boolean }) {
  return <div className={cx(strong && 'is-strong', total && 'is-total')}><dt>{label}{note && <small>{note}</small>}</dt><dd className="mono">{value}</dd></div>
}

function AdjustmentForm({ year, accounts, initialAccount, onClose, onSaved }: { year: number; accounts: Account[]; initialAccount: string; onClose: () => void; onSaved: (value: FiscalReport) => void }) {
  const [direction, setDirection] = useState<'POSITIVE' | 'NEGATIVE'>('POSITIVE')
  const [accountId, setAccountId] = useState(initialAccount)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit(values: FormData) {
    setBusy(true); setError(null)
    try {
      onSaved(await addFiscalAdjustment(year, { account_id: accountId || null, direction, nature: values.get('nature') as 'PERMANENT' | 'TEMPORARY', amount: String(values.get('amount')), description: String(values.get('description')).trim() }))
    } catch (caught) { setError(messageOf(caught)) } finally { setBusy(false) }
  }
  return (
    <FormModal open title="Koreksi fiskal" submitLabel="Tambah koreksi" busy={busy} error={error} onClose={onClose} onSubmit={submit}>
      <fieldset><legend>Arah koreksi</legend>
        <label className="check-row"><input type="radio" name="direction" checked={direction === 'POSITIVE'} onChange={() => setDirection('POSITIVE')} /><span>Positif, menambah laba fiskal</span></label>
        <label className="check-row"><input type="radio" name="direction" checked={direction === 'NEGATIVE'} onChange={() => setDirection('NEGATIVE')} /><span>Negatif, mengurangi laba fiskal</span></label>
        <FieldHint>{examples[direction]}</FieldHint>
      </fieldset>
      <div className="field"><span>Akun terkait (opsional)</span>
        <AccountSelect value={accountId} onChange={setAccountId} options={toAccountOptions(accounts.filter((account) => incomeOrExpense.includes(account.type)))} placeholder="Tidak terkait akun" emptyOptionLabel="Tidak terkait akun" ariaLabel="Akun terkait" />
      </div>
      <div className="form-row">
        <label>Nominal<MoneyInput name="amount" required placeholder="0" /></label>
        <label>Sifat<select name="nature"><option value="PERMANENT">Beda tetap</option><option value="TEMPORARY">Beda waktu (misalnya penyusutan)</option></select></label>
      </div>
      <label>Alasan<input name="description" required placeholder="Contoh: sumbangan acara warga" /></label>
    </FormModal>
  )
}

function RateForm({ report, scale, onClose, onSaved }: { report: FiscalReport; scale: number; onClose: () => void; onSaved: (value: FiscalReport) => void }) {
  const [mode, setMode] = useState<RateMode>(report.rate_mode)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const plain = (minor: number) => minor ? String(fromMinor(minor, scale)) : ''
  async function submit(values: FormData) {
    const money = (key: string) => String(values.get(key) || '0')
    setBusy(true); setError(null)
    try {
      onSaved(await saveFiscalSettings(report.year, { rate_mode: mode, manual_rate_basis_points: mode === 'MANUAL' ? Math.round(decimal(String(values.get('rate'))) * 100) : 0, loss_compensation: money('loss'), installment: money('installment'), other_credit: money('other') }))
    } catch (caught) { setError(messageOf(caught)) } finally { setBusy(false) }
  }
  return (
    <FormModal open title={`Tarif dan kredit pajak ${report.year}`} submitLabel="Simpan perhitungan" busy={busy} error={error} onClose={onClose} onSubmit={submit}>
      <label>Tarif PPh badan
        <select value={mode} onChange={(event) => setMode(event.target.value as RateMode)}>
          <option value="ARTICLE_31E">22% dengan fasilitas Pasal 31E bila memenuhi syarat</option>
          <option value="GENERAL">22% tanpa fasilitas</option>
          <option value="MANUAL">Tarif lain</option>
        </select>
        <FieldHint>Pasal 31E: tarif separuh untuk peredaran bruto sampai Rp50 miliar setahun, atas bagian sampai Rp4,8 miliar. Pendapatan lain-lain ikut dihitung sebagai peredaran bruto.</FieldHint>
      </label>
      {mode === 'MANUAL' && <label>Tarif (%)<input name="rate" inputMode="decimal" required defaultValue={report.manual_rate_basis_points ? String(report.manual_rate_basis_points / 100).replace('.', ',') : ''} /></label>}
      <label>Kompensasi kerugian tahun lalu<MoneyInput name="loss" defaultValue={plain(report.loss_compensation_minor)} placeholder="0" /></label>
      <div className="form-row">
        <label>Angsuran PPh 25 yang sudah dibayar<MoneyInput name="installment" defaultValue={plain(report.installment_minor)} placeholder="0" /></label>
        <label>Kredit pajak lain<MoneyInput name="other" defaultValue={plain(report.other_credit_minor)} placeholder="0" /></label>
      </div>
    </FormModal>
  )
}
