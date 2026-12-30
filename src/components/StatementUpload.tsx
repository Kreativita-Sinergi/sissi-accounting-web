import { type DragEvent, useRef, useState } from 'react'
import { autoMatchBank, importStatement, previewStatement } from '../api/bank'
import { formatDate, formatMinor } from '../lib/money'
import type { BankAccount } from '../types/accounting'
import type { StatementMapping, StatementPreview } from '../types/bank'
import { Icon } from './Icon'
import { Modal, messageOf } from './Modal'
import { Button, cx } from './ui'

type ColumnField = Exclude<keyof StatementMapping, 'header_row' | 'balance'>
const columnFields: Array<{ key: ColumnField; label: string }> = [
  { key: 'date', label: 'Tanggal' },
  { key: 'description', label: 'Keterangan' },
  { key: 'debit', label: 'Uang keluar (debit)' },
  { key: 'credit', label: 'Uang masuk (kredit)' },
  { key: 'amount', label: 'Jumlah, bila hanya satu kolom' },
  { key: 'direction', label: 'Tanda CR atau DB' },
  { key: 'reference', label: 'Nomor referensi' },
]
const PREVIEW_ROWS = 8

/** Nominal di bawah keterangan, hanya di ponsel: kolom nominalnya ada di luar layar. */
export function SignedAmount({ value, scale, date }: { value: number; scale: number; date?: string }) {
  return <span className="signed-amount">{date && `${formatDate(date)}, `}{value > 0 ? 'masuk' : 'keluar'} {formatMinor(Math.abs(value), scale)}</span>
}

/** Unggah rekening koran: baca berkas, periksa hasilnya, baru simpan. */
export function StatementUpload({ bank, scale, onClose, onImported }: { bank: BankAccount; scale: number; onClose: () => void; onImported: (message: string) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<StatementPreview | null>(null)
  const [mapping, setMapping] = useState<StatementMapping | null>(null)
  const [editColumns, setEditColumns] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState<'read' | 'import' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const fresh = preview?.rows.filter((row) => !row.duplicate) ?? []
  const duplicates = (preview?.rows.length ?? 0) - fresh.length
  const choosing = preview !== null && (editColumns || !preview.ready)

  async function read(candidate: File, columns?: StatementMapping) {
    setBusy('read'); setError(null)
    try {
      const value = await previewStatement(bank.id, candidate, columns)
      setPreview(value)
      setMapping(value.mapping)
      setEditColumns(!value.ready)
    } catch (cause) {
      if (!columns) { setPreview(null); setMapping(null) }
      setError(messageOf(cause, 'Berkas belum bisa dibaca. Periksa koneksi lalu coba lagi.'))
    } finally { setBusy(null) }
  }

  function pick(candidate: File | undefined) {
    if (!candidate) return
    setFile(candidate); setPreview(null); setMapping(null); setEditColumns(false)
    void read(candidate)
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    if (!busy) pick(event.dataTransfer.files[0])
  }

  async function save() {
    setBusy('import'); setError(null)
    try {
      const saved = await importStatement(bank.id, fresh)
      // Mutasinya sudah tersimpan; pencocokan yang gagal bisa diulang dari daftar.
      const matched = await autoMatchBank(bank.id).then((value) => value.matched).catch(() => 0)
      onImported(`${saved.length} mutasi masuk.${matched > 0 ? ` ${matched} mutasi langsung cocok dengan jurnal.` : ''}`)
    } catch (cause) {
      setError(messageOf(cause, 'Mutasi belum tersimpan. Coba lagi.'))
      setBusy(null)
    }
  }

  return (
    <Modal
      open
      size="lg"
      title={`Unggah mutasi ${bank.name}`}
      description="Unduh mutasi rekening dari internet banking dalam bentuk CSV atau Excel, lalu unggah di sini."
      onClose={busy === 'import' ? () => undefined : onClose}
      footer={<>
        <Button type="button" variant="ghost" onClick={onClose} disabled={busy === 'import'}>Batal</Button>
        {choosing
          ? <Button type="button" disabled={busy !== null || !file || !mapping} onClick={() => file && mapping && void read(file, mapping)}>{busy ? 'Membaca…' : 'Baca ulang'}</Button>
          : <Button type="button" disabled={busy !== null || fresh.length === 0} onClick={() => void save()}>{busy === 'import' ? 'Mengimpor…' : fresh.length > 0 ? `Impor ${fresh.length} mutasi` : 'Impor mutasi'}</Button>}
      </>}
    >
      <div className={cx('drop-zone', dragging && 'is-dragging', file && 'has-file')} onDragOver={(event) => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={drop}>
        <Icon name="sheet" />
        <div>
          <strong>{file ? file.name : 'Tarik berkas mutasi ke sini'}</strong>
          <span>{busy === 'read' ? 'Membaca berkas…' : file ? `${Math.max(1, Math.round(file.size / 1024))} KB` : '.csv atau .xlsx, maksimum 5.000 mutasi. PDF belum didukung.'}</span>
        </div>
        <Button type="button" variant="secondary" disabled={busy !== null} onClick={() => input.current?.click()}>{file ? 'Ganti berkas' : 'Pilih berkas'}</Button>
        <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label="Berkas mutasi bank" accept=".csv,.xlsx,.txt" onChange={(event) => { pick(event.target.files?.[0]); event.target.value = '' }} />
      </div>

      <div className="statement-preview" aria-live="polite">
        {error && <div className="notice is-error" role="alert"><Icon name="warning" /><div><strong>Belum ada mutasi yang masuk</strong><p>{error}</p></div></div>}

        {choosing && preview && mapping && <>
          <div>
            <h3>Pilih isi tiap kolom</h3>
            <p className="field-hint">{preview.ready ? 'Ubah pilihan yang keliru, lalu baca ulang.' : 'Judul kolom berkas ini belum dikenali. Cocokkan dengan contoh isinya di bawah.'}</p>
          </div>
          <div className="statement-columns">
            {columnFields.map((field) => (
              <label key={field.key}>{field.label}
                <select value={mapping[field.key]} onChange={(event) => setMapping({ ...mapping, [field.key]: Number(event.target.value) })}>
                  <option value={-1}>Tidak ada</option>
                  {preview.columns.map((column, index) => <option key={index} value={index}>{column || `Kolom ${index + 1}`}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div className="table-wrap" tabIndex={0} role="group" aria-label="Contoh isi berkas"><table>
            <thead><tr>{preview.columns.map((column, index) => <th key={index}>{column || `Kolom ${index + 1}`}</th>)}</tr></thead>
            <tbody>{preview.sample.map((row, index) => <tr key={index}>{preview.columns.map((_, column) => <td key={column}>{row[column]}</td>)}</tr>)}</tbody>
          </table></div>
        </>}

        {preview && !choosing && <>
          <div className="statement-result">
            <strong>{fresh.length > 0 ? `${fresh.length} mutasi siap diimpor` : 'Tidak ada mutasi baru di berkas ini'}</strong>
            <button type="button" className="link-button" onClick={() => setEditColumns(true)}>Kolomnya keliru?</button>
            {duplicates > 0 && <p>{duplicates} mutasi sudah pernah diimpor dan dilewati.</p>}
            {preview.rounded > 0 && <p>{preview.rounded} nilai punya sen dan dibulatkan ke rupiah terdekat.</p>}
          </div>
          {preview.direction_missing && <div className="notice is-warning"><Icon name="warning" /><div><strong>Semua terbaca sebagai uang masuk</strong><p>Berkas ini tidak punya tanda uang keluar yang dikenali. Pilih kolomnya lewat “Kolomnya keliru?” sebelum mengimpor.</p></div></div>}
          {preview.rows.length > 0 && <div className="table-wrap" tabIndex={0} role="group" aria-label="Contoh mutasi yang terbaca"><table>
            <thead><tr><th>Tanggal</th><th>Keterangan</th><th className="number">Uang masuk</th><th className="number">Uang keluar</th></tr></thead>
            <tbody>{(fresh.length > 0 ? fresh : preview.rows).slice(0, PREVIEW_ROWS).map((row) => (
              <tr key={row.external_id}>
                <td className="whitespace-nowrap">{formatDate(row.transaction_date)}</td>
                <td>{row.description}<SignedAmount value={row.amount_minor} scale={scale} /></td>
                <td className="number mono">{row.amount_minor > 0 && formatMinor(row.amount_minor, scale)}</td>
                <td className="number mono">{row.amount_minor < 0 && formatMinor(-row.amount_minor, scale)}</td>
              </tr>
            ))}</tbody>
          </table></div>}
          {fresh.length > PREVIEW_ROWS && <p className="field-hint">Ditampilkan {PREVIEW_ROWS} dari {fresh.length} mutasi.</p>}
          {preview.problems.length > 0 && <details className="statement-problems">
            <summary>{preview.problems.length} baris tidak ikut diimpor</summary>
            <ul>{preview.problems.slice(0, 50).map((problem) => <li key={problem.line}><strong>Baris {problem.line}</strong>: {problem.reason} <span>{problem.text}</span></li>)}</ul>
          </details>}
        </>}
      </div>
    </Modal>
  )
}
