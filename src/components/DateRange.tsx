/** Rentang tanggal di baris saringan. Perubahan langsung dipakai, tanpa tombol. */
export function DateRange({ start, end, onStart, onEnd }: { start: string; end: string; onStart: (value: string) => void; onEnd: (value: string) => void }) {
  // Kolom yang dikosongkan diabaikan supaya laporan tidak diminta tanpa tanggal.
  return (
    <div className="date-range" role="group" aria-label="Rentang tanggal">
      <input type="date" aria-label="Tanggal awal" value={start} max={end} onChange={(event) => event.target.value && onStart(event.target.value)} />
      <span>s.d.</span>
      <input type="date" aria-label="Tanggal akhir" value={end} min={start} onChange={(event) => event.target.value && onEnd(event.target.value)} />
    </div>
  )
}
