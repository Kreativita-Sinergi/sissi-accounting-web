import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { createTaxPeriod, getLocalization, listTaxPeriods, saveLocalization } from '../api/accounting'
import { saveTaxModules, type TaxModules } from '../api/tax'
import { AddButton, DataTable, TablePanel, type Column } from '../components/DataTable'
import { FieldHint } from '../components/FieldHint'
import { Icon, type IconName } from '../components/Icon'
import { FormModal, messageOf } from '../components/Modal'
import { Badge, Button, MoneyInput, PageHeader } from '../components/ui'
import type { PageKey } from '../lib/menu'
import { formatDate, formatMinor } from '../lib/money'
import { useWriteAccess } from '../lib/rbac'
import { notifyTaxChanged, useTaxModules } from '../lib/taxModules'
import { taxFeatures } from '../lib/taxOptions'
import type { LocalizationProfile, StatutoryTaxPeriod } from '../types/accounting'

const icons: Record<keyof TaxModules, IconName> = { vat: 'vat', withholding: 'withholding', fiscal: 'fiscal' }
const periodLabels: Record<string, string> = { PPN: 'PPN', PPH21: 'PPh 21', PPH23: 'PPh 23', PPH_FINAL: 'PPh final', OTHER: 'Lainnya' }
const statusLabels: Record<string, string> = { DRAFT: 'Draf', REVIEWED: 'Ditinjau', FILED: 'Dilaporkan', PAID: 'Dibayar' }
const text = (form: FormData, key: string) => String(form.get(key) ?? '').trim()

export function TaxSettingsPage({ scale, onNavigate, onNotice }: { scale: number; onNavigate: (page: PageKey) => void; onNotice: (value: string) => void }) {
  const { modules, loading } = useTaxModules()
  const { update } = useWriteAccess()
  const [switching, setSwitching] = useState<keyof TaxModules | null>(null)
  const [switchError, setSwitchError] = useState<string | null>(null)

  async function toggle(key: keyof TaxModules) {
    setSwitching(key); setSwitchError(null)
    const next = { ...modules, [key]: !modules[key] }
    const title = taxFeatures.find((feature) => feature.key === key)!.title
    try {
      await saveTaxModules(next)
      notifyTaxChanged()
      onNotice(next[key] ? `${title} aktif dan muncul di menu Pajak.` : `${title} dimatikan. Data yang sudah dicatat tetap tersimpan.`)
    } catch (caught) {
      setSwitchError(messageOf(caught, 'Pilihan pajak belum tersimpan. Coba lagi.'))
    } finally {
      setSwitching(null)
    }
  }

  return (
    <section>
      <PageHeader title="Pengaturan pajak" description="Nyalakan yang dipakai perusahaan Anda. Setiap bagian berdiri sendiri dan bisa dimatikan kapan saja tanpa menghapus data." />
      {switchError && <div className="notice is-error" role="alert"><Icon name="warning" /><div><p>{switchError}</p></div></div>}
      <ul className="panel tax-switches">
        {taxFeatures.map((feature) => {
          const on = modules[feature.key]
          return (
            <li key={feature.key}>
              <Icon name={icons[feature.key]} />
              <div>
                <strong id={`tax-${feature.key}`}>{feature.title}</strong>
                <p>{feature.description}</p>
                {on && <button type="button" className="link-button" onClick={() => onNavigate(feature.page)}>Buka {feature.title}</button>}
              </div>
              <button type="button" role="switch" className="switch" aria-checked={on} aria-labelledby={`tax-${feature.key}`} disabled={!update || loading || switching !== null} onClick={() => void toggle(feature.key)}>
                <span aria-hidden="true" /><em>{on ? 'Aktif' : 'Mati'}</em>
              </button>
            </li>
          )
        })}
      </ul>
      <TaxIdentity onNotice={onNotice} />
      <TaxPeriods scale={scale} onNotice={onNotice} />
    </section>
  )
}

function TaxIdentity({ onNotice }: { onNotice: (value: string) => void }) {
  const { update } = useWriteAccess()
  const [profile, setProfile] = useState<LocalizationProfile | null>(null)
  const [open, setOpen] = useState(false)
  const [vat, setVat] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { void getLocalization().then(setProfile).catch(() => setProfile(null)) }, [])

  async function submit(values: FormData) {
    setBusy(true); setError(null)
    try {
      setProfile(await saveLocalization({
        country_code: 'ID', legal_name: text(values, 'legal_name'), tax_identifier: text(values, 'tax_identifier') || null, tax_branch_code: text(values, 'tax_branch_code') || '000000',
        is_vat_registered: vat, vat_registration_number: vat ? text(values, 'vat_registration_number') || null : null, statutory_timezone: profile?.statutory_timezone ?? 'Asia/Jakarta',
      }))
      setOpen(false)
      onNotice('Identitas pajak disimpan.')
    } catch (caught) { setError(messageOf(caught)) } finally { setBusy(false) }
  }

  return <>
    <TablePanel title="Identitas pajak" description="Dipakai di dokumen dan kertas kerja pajak." action={update && <Button variant="secondary" icon="edit" onClick={() => { setVat(profile?.is_vat_registered ?? false); setError(null); setOpen(true) }}>Ubah identitas</Button>}>
      <dl className="setup-summary is-inset">
        <div><dt>Nama perusahaan</dt><dd>{profile?.legal_name || 'Belum diisi'}</dd></div>
        <div><dt>NPWP</dt><dd className={profile?.tax_identifier ? 'mono' : undefined}>{profile?.tax_identifier || 'Belum diisi'}</dd></div>
        {profile?.tax_branch_code && profile.tax_branch_code !== '000000' && <div><dt>Kode cabang</dt><dd className="mono">{profile.tax_branch_code}</dd></div>}
        <div><dt>Status PPN</dt><dd>{profile?.is_vat_registered ? `PKP${profile.vat_registration_number ? ` · ${profile.vat_registration_number}` : ''}` : 'Bukan PKP'}</dd></div>
      </dl>
    </TablePanel>
    <FormModal open={open} formKey={profile?.business_id ?? 'profile'} size="sm" title="Identitas pajak" submitLabel="Simpan identitas" busy={busy} error={error} onClose={() => setOpen(false)} onSubmit={submit}>
      <label>Nama perusahaan<input name="legal_name" required defaultValue={profile?.legal_name} /></label>
      <div className="form-row">
        <label>NPWP (opsional)<input name="tax_identifier" className="mono" inputMode="numeric" defaultValue={profile?.tax_identifier ?? ''} /><FieldHint>16 angka, diperlukan untuk file Coretax.</FieldHint></label>
        <label>Kode cabang (NITKU)<input name="tax_branch_code" className="mono" inputMode="numeric" pattern="[0-9]{6}" title="6 angka" placeholder="000000" defaultValue={profile?.tax_branch_code ?? ''} /><FieldHint>Kosongkan untuk kantor pusat.</FieldHint></label>
      </div>
      <label className="check-row"><input type="checkbox" checked={vat} onChange={(event) => setVat(event.target.checked)} /><span>Sudah dikukuhkan sebagai PKP</span></label>
      {vat && <label>Nomor pengukuhan PKP (opsional)<input name="vat_registration_number" defaultValue={profile?.vat_registration_number ?? ''} /></label>}
    </FormModal>
  </>
}

function TaxPeriods({ scale, onNotice }: { scale: number; onNotice: (value: string) => void }) {
  const [rows, setRows] = useState<StatutoryTaxPeriod[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [type, setType] = useState('PPN')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => { setRows(await listTaxPeriods().then((value) => value ?? []).catch(() => [])); setLoading(false) }, [])
  useEffect(() => { void load() }, [load])

  const amount = (value: number) => formatMinor(value, scale)
  const columns: Array<Column<StatutoryTaxPeriod>> = [
    { header: 'Jenis', cell: (row) => periodLabels[row.tax_type] ?? row.tax_type },
    { header: 'Masa pajak', cell: (row) => `${formatDate(row.period_start)} sampai ${formatDate(row.period_end)}`, sortValue: (row) => row.period_start },
    { header: 'Keluaran / dipotong', align: 'right', className: 'mono', cell: (row) => amount(row.output_tax_minor) },
    { header: 'Masukan', align: 'right', className: 'mono', cell: (row) => amount(row.input_tax_minor) },
    { header: 'Harus disetor', align: 'right', className: 'mono', cell: (row) => amount(row.payable_minor) },
    { header: 'Status', cell: (row) => <Badge>{statusLabels[row.status] ?? row.status}</Badge> },
  ]

  async function submit(values: FormData) {
    setBusy(true); setError(null)
    try {
      await createTaxPeriod({
        tax_type: type, period_start: text(values, 'start'), period_end: text(values, 'end'),
        output_tax: text(values, 'output') || '0', input_tax: text(values, 'input') || '0', withheld: text(values, 'withheld') || '0',
      })
      await load()
      setOpen(false)
      onNotice('Kertas kerja masa pajak disimpan.')
    } catch (caught) { setError(messageOf(caught)) } finally { setBusy(false) }
  }

  return <>
    <TablePanel title="Kertas kerja masa pajak" description="Catatan angka yang dilaporkan per masa. Pelaporannya sendiri tetap lewat Coretax DJP." action={<AddButton onClick={() => { setType('PPN'); setError(null); setOpen(true) }}>Kertas kerja</AddButton>}>
      <DataTable columns={columns} rows={rows} keyOf={(row) => row.id} loading={loading} emptyIcon="compliance" empty="Belum ada kertas kerja masa pajak." />
    </TablePanel>
    <FormModal open={open} formKey="tax-period" title="Kertas kerja masa pajak" submitLabel="Simpan kertas kerja" busy={busy} error={error} onClose={() => setOpen(false)} onSubmit={submit}>
      <div className="form-row">
        <label>Jenis pajak<select value={type} onChange={(event: FormEvent<HTMLSelectElement>) => setType(event.currentTarget.value)}>{['PPN', 'PPH21', 'PPH23', 'PPH_FINAL'].map((value) => <option key={value} value={value}>{periodLabels[value]}</option>)}</select></label>
        <label>Awal masa<input name="start" type="date" required /></label>
        <label>Akhir masa<input name="end" type="date" required /></label>
      </div>
      {type === 'PPN'
        ? <div className="form-row">
            <label>Pajak keluaran<MoneyInput name="output" placeholder="0" /></label>
            <label>Pajak masukan<MoneyInput name="input" placeholder="0" /></label>
            <label>Dipungut pihak lain<MoneyInput name="withheld" placeholder="0" /></label>
          </div>
        : <label>PPh yang dipotong dan harus disetor<MoneyInput name="output" placeholder="0" required /></label>}
    </FormModal>
  </>
}
