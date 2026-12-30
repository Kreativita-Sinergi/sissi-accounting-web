const pad = (value: number) => String(value).padStart(2, '0')

/** Tanggal lokal hari ini (bukan UTC, supaya dini hari tidak mundur sehari). */
export function localToday(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** Tanggal 1 bulan berjalan. */
export function monthStart(now = new Date()) {
  return `${localToday(now).slice(0, 7)}-01`
}

/** Awal dan akhir satu bulan "YYYY-MM"; tanpa argumen memakai bulan berjalan. */
export function monthRange(month = localToday().slice(0, 7)) {
  const [year, number] = month.split('-').map(Number)
  const last = new Date(year, number, 0).getDate()
  return { month, start: `${month}-01`, end: `${month}-${pad(last)}` }
}

/** "2026-04" menjadi "April 2026". */
export function monthLabel(month: string) {
  return new Date(`${month}-01T00:00:00`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
}

/** Hari pertama tahun buku yang sedang berjalan. */
export function fiscalYearStart(startMonth: number, now = new Date()) {
  const year = now.getMonth() + 1 >= startMonth ? now.getFullYear() : now.getFullYear() - 1
  return `${year}-${pad(startMonth)}-01`
}
