import { useEffect, useState } from 'react'
import {
  completeManufacturing, listFXRates, listManufacturingOrders,
  listPayrollRuns, postPayroll, remeasureFX, saveForeignBalance, saveFXRate,
} from '../api/accounting'
import type { Account, FXRate, ManufacturingOrder, PayrollRun } from '../types/accounting'
import { listItems, listWarehouses } from '../api/operations'
import type { Item, Warehouse } from '../types/operations'
import { Badge, Button, MoneyInput, PageHeader } from '../components/ui'
import { AddButton, DataTable, TablePanel, type Column } from '../components/DataTable'
import { FormModal, messageOf } from '../components/Modal'
import { localToday } from '../lib/period'
import { decimal, formatDate, formatMinor, formatMoney, formatRate, rateToFraction } from '../lib/money'
import { postingStatusLabel } from '../lib/labels'

type Kind = 'payroll' | 'manufacturing' | 'currency'

const today = localToday()
const value = (form: FormData, key: string) => String(form.get(key) ?? '')

type ModuleProps = { accounts: Account[]; scale: number; onNotice: (value: string) => void }

export function ModulePage({ kind, ...props }: { kind: Kind } & ModuleProps) {
  if (kind === 'payroll') return <Payroll {...props} />
  if (kind === 'manufacturing') return <Manufacturing {...props} />
  return <Currency {...props} />
}

function AccountSelect({ name, accounts, types }: { name: string; accounts: Account[]; types?: string[] }) {
  const rows = types ? accounts.filter((account) => types.includes(account.type)) : accounts
  return (
    <select name={name} required defaultValue="">
      <option value="" disabled>Pilih akun</option>
      {rows.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
    </select>
  )
}

/**
 * useModuleForm carries the busy and error state shared by every module modal,
 * which all post append-only records rather than editing existing ones.
 */
function useModuleForm(refresh: () => Promise<void>, onNotice: (value: string) => void) {
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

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

  return { saving, formError, setFormError, save }
}

type Employee = { key: string; employee_reference: string; employee_name: string; gross: string; deductions: string; employer_contributions: string }
const newEmployee = (): Employee => ({ key: crypto.randomUUID(), employee_reference: '', employee_name: '', gross: '', deductions: '0', employer_contributions: '0' })

function Payroll({ accounts, scale, onNotice }: ModuleProps) {
  const money = (value: number) => formatMinor(value, scale)
  const [rows, setRows] = useState<PayrollRun[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [employees, setEmployees] = useState([newEmployee()])
  const setEmployee = (key: string, patch: Partial<Employee>) => setEmployees((current) => current.map((row) => row.key === key ? { ...row, ...patch } : row))

  async function refresh() { setRows(await listPayrollRuns().catch(() => [])); setLoading(false) }
  useEffect(() => { void refresh() }, [])
  const form = useModuleForm(refresh, onNotice)

  const columns: Array<Column<PayrollRun>> = [
    { header: 'Periode', cell: (run) => `${formatDate(run.period_start)} – ${formatDate(run.period_end)}` },
    { header: 'Tanggal bayar', cell: (run) => formatDate(run.payment_date) },
    { header: 'Gaji kotor', align: 'right', className: 'mono', cell: (run) => money(run.gross_minor) },
    { header: 'Potongan', align: 'right', className: 'mono', cell: (run) => money(run.employee_deductions_minor) },
    { header: 'Status', cell: (run) => <Badge tone={run.status === 'POSTED' ? 'success' : 'neutral'}>{postingStatusLabel(run.status)}</Badge> },
    { header: 'Dibayar', align: 'right', className: 'mono', cell: (run) => money(run.net_minor) },
  ]

  return (
    <section>
      <PageHeader
        title="Penggajian"
        description="Catat gaji karyawan. Beban gaji, potongan, dan pembayarannya langsung dijurnal."
        action={<AddButton onClick={() => { setEmployees([newEmployee()]); setOpen(true); form.setFormError(null) }}>Catat penggajian</AddButton>}
      />

      <TablePanel
        title="Riwayat penggajian"
        badge={`${rows.length} kali`}
        className="!mt-0"
      >
        <DataTable columns={columns} rows={rows} keyOf={(run) => run.id} loading={loading} emptyIcon="payroll" empty="Belum ada penggajian." />
      </TablePanel>

      <FormModal
        open={open}
        formKey="payroll"
        size="lg"
        title="Catat penggajian"
        description="Jurnalnya langsung dibuat dan tidak bisa dibatalkan, jadi periksa angkanya lebih dulu."
        submitLabel="Simpan penggajian"
        busy={form.saving}
        error={form.formError}
        onClose={() => setOpen(false)}
        onSubmit={(values) => form.save(
          () => postPayroll({
            period_start: value(values, 'start'),
            period_end: value(values, 'end'),
            payment_date: value(values, 'payment'),
            salary_expense_account_id: value(values, 'salary'),
            contribution_expense_account_id: value(values, 'contribution'),
            payroll_liability_account_id: value(values, 'liability'),
            payment_account_id: value(values, 'cash'),
            items: employees.map((row) => ({ employee_reference: row.employee_reference, employee_name: row.employee_name, gross: row.gross, deductions: row.deductions, employer_contributions: row.employer_contributions })),
          }),
          'Penggajian tercatat dan jurnalnya sudah dibuat.',
          () => setOpen(false),
        )}
      >
        <div className="form-row">
          <label>Awal periode<input name="start" type="date" required /></label>
          <label>Akhir periode<input name="end" type="date" required /></label>
          <label>Tanggal bayar<input name="payment" type="date" defaultValue={today} required /></label>
        </div>
        <fieldset>
          <legend>Karyawan</legend>
          {employees.map((employee, index) => <div className="grid gap-3 border-b border-slate-200 pb-4" key={employee.key}>
            <div className="form-row">
              <label>Nama karyawan<input required value={employee.employee_name} onChange={(event) => setEmployee(employee.key, { employee_name: event.target.value })} /></label>
              <label>Nomor karyawan<input required placeholder="EMP-001" value={employee.employee_reference} onChange={(event) => setEmployee(employee.key, { employee_reference: event.target.value })} /></label>
            </div>
            <div className="form-row">
              <label>Gaji kotor<MoneyInput required value={employee.gross} onChange={(gross) => setEmployee(employee.key, { gross })} /></label>
              <label>Potongan karyawan<MoneyInput value={employee.deductions} onChange={(deductions) => setEmployee(employee.key, { deductions })} /></label>
              <label>Iuran perusahaan<MoneyInput value={employee.employer_contributions} onChange={(employer_contributions) => setEmployee(employee.key, { employer_contributions })} /></label>
            </div>
            {employees.length > 1 && <Button type="button" variant="ghost" icon="trash" className="justify-self-start" aria-label={`Hapus karyawan ${index + 1}`} onClick={() => setEmployees((current) => current.filter((row) => row.key !== employee.key))}>Hapus</Button>}
          </div>)}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button type="button" variant="secondary" icon="plus" onClick={() => setEmployees((current) => [...current, newEmployee()])}>Tambah karyawan</Button>
            <strong className="text-[13px]">Total dibayar {formatMoney(employees.reduce((sum, row) => sum + decimal(row.gross) - decimal(row.deductions || '0'), 0), scale)}</strong>
          </div>
        </fieldset>
        <fieldset>
          <legend>Akun jurnal</legend>
          <div className="form-row">
            <label>Beban gaji<AccountSelect name="salary" accounts={accounts} types={['EXPENSE']} /></label>
            <label>Beban iuran perusahaan<AccountSelect name="contribution" accounts={accounts} types={['EXPENSE']} /></label>
            <label>Utang gaji dan potongan<AccountSelect name="liability" accounts={accounts} types={['LIABILITY']} /></label>
            <label>Dibayar dari<AccountSelect name="cash" accounts={accounts} types={['ASSET']} /></label>
          </div>
        </fieldset>
      </FormModal>
    </section>
  )
}

function Manufacturing({ accounts, scale, onNotice }: ModuleProps) {
  const money = (value: number) => formatMinor(value, scale)
  const [items, setItems] = useState<Item[]>([])
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [materials, setMaterials] = useState([{ item_id: '', warehouse_id: '', quantity: '' }])
  useEffect(() => {
    void Promise.all([listItems(), listWarehouses()]).then(([products, locations]) => {
      setItems(products.filter((item) => item.is_active && item.item_type === 'INVENTORY'))
      setWarehouses(locations.filter((warehouse) => warehouse.is_active))
    }).catch((error) => onNotice(messageOf(error)))
  }, [onNotice])
  const [rows, setRows] = useState<ManufacturingOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)

  async function refresh() { setRows(await listManufacturingOrders().catch(() => [])); setLoading(false) }
  useEffect(() => { void refresh() }, [])
  const form = useModuleForm(refresh, onNotice)

  const columns: Array<Column<ManufacturingOrder>> = [
    { header: 'Nomor', className: 'mono', cell: (order) => order.order_number },
    { header: 'Produk', cell: (order) => <strong>{order.product_reference}</strong> },
    { header: 'Tanggal', cell: (order) => formatDate(order.completion_date) },
    { header: 'Status', cell: (order) => <Badge tone={order.status === 'COMPLETED' ? 'success' : 'neutral'}>{postingStatusLabel(order.status)}</Badge> },
    { header: 'Nilai barang jadi', align: 'right', className: 'mono', cell: (order) => money(order.finished_goods_minor) },
  ]

  return (
    <section>
      <PageHeader
        title="Penyelesaian produksi"
        description="Catat produksi yang sudah jadi. Bahan berkurang, barang jadi bertambah, dan biayanya langsung dijurnal."
        action={<AddButton onClick={() => { setMaterials([{ item_id: '', warehouse_id: '', quantity: '' }]); setOpen(true); form.setFormError(null) }}>Catat produksi selesai</AddButton>}
      />

      <TablePanel
        title="Produksi selesai"
        badge={`${rows.length} pekerjaan`}
        className="!mt-0"
      >
        <DataTable columns={columns} rows={rows} keyOf={(order) => order.id} loading={loading} emptyIcon="manufacturing" empty="Belum ada produksi yang selesai." />
      </TablePanel>

      <FormModal
        open={open}
        formKey="manufacturing"
        size="lg"
        title="Catat produksi selesai"
        description="Semua biaya dipindahkan ke persediaan barang jadi. Setelah disimpan tidak bisa dibatalkan."
        submitLabel="Simpan produksi"
        busy={form.saving}
        error={form.formError}
        onClose={() => setOpen(false)}
        onSubmit={(values) => form.save(
          () => completeManufacturing({
            order_number: value(values, 'order'),
            product_id: value(values, 'product'),
            warehouse_id: value(values, 'warehouse'),
            materials,
            product_reference: items.find((item) => item.id === value(values, 'product'))?.sku ?? '',
            completion_date: value(values, 'date'),
            quantity: Number(value(values, 'qty')),
            raw_material: '',
            direct_labor: value(values, 'labor'),
            overhead: value(values, 'overhead'),
            finished_goods_account_id: value(values, 'fg_account'),
            raw_material_account_id: value(values, 'raw_account'),
            labor_account_id: value(values, 'labor_account'),
            overhead_account_id: value(values, 'overhead_account'),
          }),
          'Produksi tercatat dan stok barang jadi sudah bertambah.',
          () => setOpen(false),
        )}
      >
        <div className="form-row">
          <label>Nomor pekerjaan<input name="order" required placeholder="MO-2026-001" /></label>
          <label>Barang jadi<select name="product" required defaultValue=""><option value="">Pilih barang jadi</option>{items.map((item) => <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>)}</select></label>
          <label>Gudang barang jadi<select name="warehouse" required defaultValue=""><option value="">Pilih gudang</option>{warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</option>)}</select></label>
          <label>Tanggal selesai<input name="date" type="date" defaultValue={today} required /></label>
          <label>Jumlah jadi<input name="qty" type="number" min="1" required /></label>
        </div>
        <fieldset>
          <legend>Rincian bahan yang dipakai</legend>
          {materials.map((material, index) => <div className="form-row material-row" key={index}>
            <label>Bahan<select required value={material.item_id} onChange={(event) => setMaterials((rows) => rows.map((row, i) => i === index ? { ...row, item_id: event.target.value } : row))}><option value="">Pilih bahan</option>{items.map((item) => <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>)}</select></label>
            <label>Gudang bahan<select required value={material.warehouse_id} onChange={(event) => setMaterials((rows) => rows.map((row, i) => i === index ? { ...row, warehouse_id: event.target.value } : row))}><option value="">Pilih gudang</option>{warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</option>)}</select></label>
            <label>Kuantitas<input required type="number" min="0.000001" step="0.000001" value={material.quantity} onChange={(event) => setMaterials((rows) => rows.map((row, i) => i === index ? { ...row, quantity: event.target.value } : row))} /></label>
            <Button type="button" variant="ghost" disabled={materials.length === 1} onClick={() => setMaterials((rows) => rows.filter((_, i) => i !== index))}>Hapus</Button>
          </div>)}
          <Button type="button" variant="secondary" onClick={() => setMaterials((rows) => [...rows, { item_id: '', warehouse_id: '', quantity: '' }])}>Tambah bahan</Button>
        </fieldset>
        <fieldset><legend>Komponen biaya</legend>
          <div className="form-row">
            <p className="modal-note">Nilai bahan dihitung dari harga pokok stoknya, memakai satuan dasar barang.</p>
            <label>Tenaga kerja<MoneyInput name="labor" defaultValue="0" /></label>
            <label>Biaya pabrik lain (overhead)<MoneyInput name="overhead" defaultValue="0" /></label>
          </div>
        </fieldset>
        <fieldset>
          <legend>Akun jurnal</legend>
          <div className="form-row">
            <label>Barang jadi<AccountSelect name="fg_account" accounts={accounts} types={['ASSET']} /></label>
            <label>Bahan baku<AccountSelect name="raw_account" accounts={accounts} types={['ASSET']} /></label>
            <label>Lawan biaya tenaga kerja<AccountSelect name="labor_account" accounts={accounts} /></label>
            <label>Lawan biaya pabrik lain<AccountSelect name="overhead_account" accounts={accounts} /></label>
          </div>
        </fieldset>
      </FormModal>
    </section>
  )
}

function Currency({ accounts, onNotice }: ModuleProps) {
  const [rates, setRates] = useState<FXRate[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<'rate' | 'balance' | 'remeasure' | null>(null)

  async function refresh() { setRates(await listFXRates().catch(() => [])); setLoading(false) }
  useEffect(() => { void refresh() }, [])
  const form = useModuleForm(refresh, onNotice)

  const columns: Array<Column<FXRate>> = [
    { header: 'Mata uang', cell: (rate) => <strong>{rate.currency_code}</strong> },
    { header: 'Tanggal', cell: (rate) => formatDate(rate.rate_date) },
    { header: 'Rupiah per 1 unit', align: 'right', className: 'mono', cell: (rate) => formatRate(rate.rate_numerator, rate.rate_denominator) },
    { header: 'Sumber', cell: (rate) => rate.source },
  ]

  return (
    <section>
      <PageHeader
        title="Mata uang"
        description="Simpan kurs dan saldo valuta asing, lalu sesuaikan nilainya ke rupiah di akhir periode."
        action={<div className="page-actions">
          <Button variant="secondary" icon="plus" onClick={() => { setModal('balance'); form.setFormError(null) }}>Saldo valuta</Button>
          <Button variant="secondary" icon="refresh" onClick={() => { setModal('remeasure'); form.setFormError(null) }} disabled={rates.length === 0}>Sesuaikan kurs</Button>
          <AddButton onClick={() => { setModal('rate'); form.setFormError(null) }}>Kurs baru</AddButton>
        </div>}
      />

      <TablePanel
        title="Kurs tersimpan"
        badge={`${rates.length} kurs`}
        className="!mt-0"
      >
        <DataTable columns={columns} rows={rates} keyOf={(rate) => rate.id} loading={loading} emptyIcon="currency" empty="Belum ada kurs valuta." />
      </TablePanel>

      <FormModal
        open={modal === 'rate'}
        formKey="fx-rate"
        size="sm"
        title="Kurs baru"
        description="Kurs lama dengan mata uang dan tanggal yang sama akan diganti."
        submitLabel="Simpan kurs"
        busy={form.saving}
        error={form.formError}
        onClose={() => setModal(null)}
        onSubmit={(values) => form.save(
          () => saveFXRate({
            currency_code: value(values, 'currency'),
            rate_date: value(values, 'date'),
            rate_numerator: rateToFraction(value(values, 'rate')).numerator,
            rate_denominator: rateToFraction(value(values, 'rate')).denominator,
            source: value(values, 'source'),
          }),
          'Kurs tersimpan.',
          () => setModal(null),
        )}
      >
        <div className="form-row">
          <label>Mata uang<input name="currency" maxLength={3} placeholder="USD" required /></label>
          <label>Tanggal<input name="date" type="date" defaultValue={today} required /></label>
        </div>
        <div className="form-row">
          <label>Kurs (Rp per 1 unit)<MoneyInput name="rate" required placeholder="16.500" /></label>
        </div>
        <label>Sumber<input name="source" required placeholder="Bank Indonesia" /></label>
      </FormModal>

      <FormModal
        open={modal === 'balance'}
        formKey="fx-balance"
        size="sm"
        title="Saldo valuta asing"
        description="Isi saldo valutanya dan nilai rupiah yang tercatat di buku saat ini."
        submitLabel="Simpan saldo"
        busy={form.saving}
        error={form.formError}
        onClose={() => setModal(null)}
        onSubmit={(values) => form.save(
          () => saveForeignBalance({
            account_id: value(values, 'account'),
            currency_code: value(values, 'currency'),
            foreign_amount: value(values, 'foreign'),
            carrying_base_amount: value(values, 'base'),
          }),
          'Saldo valuta tersimpan.',
          () => setModal(null),
        )}
      >
        <label>Akun<AccountSelect name="account" accounts={accounts} types={['ASSET', 'LIABILITY']} /></label>
        <div className="form-row">
          <label>Mata uang<input name="currency" maxLength={3} placeholder="USD" required /></label>
          <label>Saldo valuta<MoneyInput name="foreign" required /></label>
          <label>Nilai tercatat (Rp)<MoneyInput name="base" required /></label>
        </div>
      </FormModal>

      <FormModal
        open={modal === 'remeasure'}
        formKey="fx-remeasure"
        size="sm"
        title="Sesuaikan ke kurs terbaru"
        description="Selisih nilai tercatat dengan kurs yang dipilih dijurnal sebagai laba atau rugi selisih kurs."
        submitLabel="Jurnal selisih kurs"
        busy={form.saving}
        error={form.formError}
        onClose={() => setModal(null)}
        onSubmit={(values) => form.save(
          () => remeasureFX({
            rate_id: value(values, 'rate'),
            remeasurement_date: value(values, 'date'),
            gain_loss_account_id: value(values, 'gain_loss'),
          }),
          'Selisih kurs sudah dijurnal.',
          () => setModal(null),
        )}
      >
        <label>Kurs
          <select name="rate" required defaultValue="">
            <option value="" disabled>Pilih kurs</option>
            {rates.map((rate) => <option value={rate.id} key={rate.id}>{rate.currency_code} · {formatDate(rate.rate_date)} · {formatRate(rate.rate_numerator, rate.rate_denominator)}</option>)}
          </select>
        </label>
        <label>Tanggal<input name="date" type="date" defaultValue={today} required /></label>
        <label>Akun laba/rugi selisih kurs<AccountSelect name="gain_loss" accounts={accounts} types={['OTHER_INCOME', 'OTHER_EXPENSE']} /></label>
      </FormModal>
    </section>
  )
}
