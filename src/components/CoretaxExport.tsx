import { useEffect, useState } from 'react'
import { downloadCoretax, getCoretax, type CoretaxKind, type CoretaxPreview, type CoretaxRow } from '../api/tax'
import { requestTab, type PageKey } from '../lib/menu'
import { formatDate, formatMinor } from '../lib/money'
import { monthLabel, monthRange } from '../lib/period'
import { Icon } from './Icon'
import { messageOf, Modal } from './Modal'
import { Button } from './ui'

const copy: Record<CoretaxKind, { title: string; noun: string; upload: string; contacts: { label: string; page: PageKey }; limits: string }> = {
  vat: {
    title: 'File Coretax: faktur keluaran', noun: 'faktur',
    upload: 'Di Coretax buka e-Faktur, Pajak Keluaran, lalu Impor data. Hasil pemeriksaannya muncul di XML Monitoring.',
    contacts: { label: 'Buka data pelanggan', page: 'sales.customer' },
    limits: 'Berlaku untuk kode transaksi 04 dan 01. Penjualan ke pemungut PPN (02, 03) atau dengan fasilitas (07, 08) dibuat langsung di Coretax. Retur penjualan tidak ikut karena nota returnya dibuat oleh pembeli.',
  },
  withholding: {
    title: 'File Coretax: bukti potong', noun: 'bukti potong',
    upload: 'Di Coretax buka e-Bupot, BPPU, lalu Impor Data.',
    contacts: { label: 'Buka data pemasok', page: 'purchase.vendor' },
    limits: 'Berlaku untuk bukti potong BPPU: PPh 22, 23, 15, dan 4 ayat 2. PPh 21 dan 26 memakai file lain dan dibuat langsung di Coretax.',
  },
}

/** Yang sudah diunduh atau sudah bernomor tidak ikut dipilih, supaya tidak terunggah dua kali. */
const startsSelected = (row: CoretaxRow) => row.problems.length === 0 && !row.exported_at && !row.notes.some((note) => note.startsWith('Sudah punya nomor'))

export function CoretaxExport({ kind, month, scale, onClose, onNotice }: { kind: CoretaxKind; month: string; scale: number; onClose: () => void; onNotice: (value: string) => void }) {
  const text = copy[kind]
  const { start, end } = monthRange(month)
  const [preview, setPreview] = useState<CoretaxPreview | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    getCoretax(kind, start, end)
      .then((value) => { if (active) { setPreview(value); setSelected(new Set(value.rows.filter(startsSelected).map((row) => row.id))) } })
      .catch((caught) => { if (active) setError(messageOf(caught, 'Data belum bisa diperiksa. Tutup lalu coba lagi.')) })
    return () => { active = false }
  }, [kind, start, end])

  const ready = preview?.rows.filter((row) => row.problems.length === 0) ?? []
  const blocked = preview?.rows.filter((row) => row.problems.length > 0) ?? []
  const companyReady = preview !== null && preview.company_problems.length === 0
  const repeated = ready.some((row) => selected.has(row.id) && row.exported_at)
  const all = ready.length > 0 && ready.every((row) => selected.has(row.id))

  function toggle(id: string) {
    setSelected((current) => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next })
  }
  function go(page: PageKey) { onClose(); requestTab(page) }

  async function download() {
    setBusy(true); setError(null)
    try {
      await downloadCoretax(kind, start, end, [...selected])
      onNotice(`File Coretax berisi ${selected.size} ${text.noun} diunduh.`)
      onClose()
    } catch (caught) { setError(messageOf(caught, 'File belum bisa dibuat. Coba lagi.')) } finally { setBusy(false) }
  }

  const detail = (row: CoretaxRow) => <>
    <span className="coretax-main"><strong className="mono">{row.number}</strong> {row.contact_name || 'Tanpa nama'}</span>
    <span className="coretax-amount mono">{formatMinor(row.tax_minor, scale)}</span>
    <small>{formatDate(row.date)}{row.code && ` · kode ${row.code}`} · dasar {formatMinor(row.base_minor, scale)}</small>
  </>

  return (
    <Modal open size="lg" title={text.title} description={`Masa ${monthLabel(month)}. ${text.upload}`} onClose={busy ? () => undefined : onClose}
      footer={<>
        <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Tutup</Button>
        <Button type="button" onClick={() => void download()} disabled={busy || !companyReady || selected.size === 0}>{busy ? 'Membuat file…' : `Unduh XML (${selected.size} ${text.noun})`}</Button>
      </>}>
      {error && <p className="modal-error" role="alert">{error}</p>}
      {!preview && !error && <p className="loading" role="status">Memeriksa kelengkapan data…</p>}
      {preview && !companyReady && <div className="notice is-warning"><Icon name="warning" /><div><strong>Lengkapi identitas perusahaan dulu</strong>{preview.company_problems.map((problem) => <p key={problem}>{problem}</p>)}<button type="button" className="link-button" onClick={() => go('tax.indonesia')}>Buka Pengaturan pajak</button></div></div>}
      {preview && preview.rows.length === 0 && <p className="coretax-empty">Belum ada {text.noun} yang perlu dilaporkan di masa ini.</p>}
      {ready.length > 0 && <fieldset className="coretax-group">
        <legend>Siap masuk file ({ready.length})</legend>
        <label className="check-row"><input type="checkbox" checked={all} onChange={() => setSelected(new Set(all ? [] : ready.map((row) => row.id)))} /><span>Pilih semua</span></label>
        <ul>{ready.map((row) => <li key={row.id}><label>
          <input type="checkbox" checked={selected.has(row.id)} onChange={() => toggle(row.id)} />
          {detail(row)}
          {row.exported_at && <small className="is-warning">Sudah diunduh {formatDate(row.exported_at)}.</small>}
          {row.notes.map((note) => <small key={note}>{note}</small>)}
        </label></li>)}</ul>
      </fieldset>}
      {blocked.length > 0 && <section className="coretax-group">
        <h3>Belum bisa masuk file ({blocked.length})</h3>
        <button type="button" className="link-button" onClick={() => go(text.contacts.page)}>{text.contacts.label}</button>
        <ul>{blocked.map((row) => <li key={row.id}><div>
          <Icon name="warning" />
          {detail(row)}
          {row.problems.map((problem) => <small className="is-warning" key={problem}>{problem}</small>)}
        </div></li>)}</ul>
      </section>}
      {repeated && <div className="notice is-warning"><Icon name="warning" /><div><p>Sebagian pilihan sudah pernah diunduh. Mengunggahnya dua kali membuat dokumen ganda di Coretax.</p></div></div>}
      {preview && <p className="field-hint">{text.limits} Periksa lagi isinya di Coretax sebelum ditandatangani.</p>}
    </Modal>
  )
}
