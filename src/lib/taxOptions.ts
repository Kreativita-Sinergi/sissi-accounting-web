import type { TaxModules, WithholdingType } from '../api/tax'

/** Urutan dan penjelasan tiga bagian pajak; dipakai wizard dan Pengaturan Pajak. */
export const taxFeatures: Array<{ key: keyof TaxModules; workflow: string; title: string; description: string; page: string }> = [
  { key: 'vat', workflow: 'TAX_VAT', title: 'PPN', description: 'Pilihan PPN di faktur, dan rekap keluaran serta masukan per masa. Untuk Pengusaha Kena Pajak (PKP).', page: 'tax.sptppn' },
  { key: 'withholding', workflow: 'TAX_WITHHOLDING', title: 'PPh Potong/Pungut', description: 'Catat PPh yang Anda potong dari pemasok atau yang dipotong pelanggan, lengkap dengan nomor bukti potong.', page: 'tax.withholding' },
  { key: 'fiscal', workflow: 'TAX_FISCAL', title: 'Rekonsiliasi Fiskal', description: 'Koreksi laba komersial menjadi laba fiskal, lalu hitung PPh badan tahunan.', page: 'tax.fiscal' },
]

export const withholdingTypes: Array<{ value: WithholdingType; label: string; rates: Array<{ basisPoints: number; label: string }>; final?: boolean }> = [
  { value: 'PPH23', label: 'PPh 23', rates: [{ basisPoints: 200, label: '2% jasa dan sewa selain tanah/bangunan' }, { basisPoints: 1500, label: '15% dividen, bunga, royalti, hadiah' }] },
  { value: 'PPH21', label: 'PPh 21', rates: [] },
  { value: 'PPH4_2', label: 'PPh 4 ayat 2', final: true, rates: [{ basisPoints: 1000, label: '10% sewa tanah/bangunan' }, { basisPoints: 50, label: '0,5% UMKM' }] },
  { value: 'PPH22', label: 'PPh 22', rates: [{ basisPoints: 150, label: '1,5% pembelian oleh instansi pemerintah' }] },
  { value: 'PPH26', label: 'PPh 26', rates: [{ basisPoints: 2000, label: '20% wajib pajak luar negeri' }] },
  { value: 'PPH15', label: 'PPh 15', rates: [] },
]

export const withholdingLabel = (type: string) => withholdingTypes.find((option) => option.value === type)?.label ?? type

/**
 * Pilihan PPN di dokumen. Tarif efektif 11% = 12% × DPP nilai lain 11/12,
 * berlaku untuk barang/jasa selain barang mewah.
 */
export const vatChoices = [
  { value: '0', label: 'Tanpa PPN' },
  { value: '11', label: 'PPN 11% (12% × 11/12 DPP)' },
  { value: '12', label: 'PPN 12% (barang mewah)' },
] as const

/** Persen PPN sebuah dokumen dari baris-barisnya, agar ikut saat disalin. */
export function vatPercentOf(lines: Array<{ tax_minor: number; line_total_minor: number }>): string {
  const tax = lines.reduce((sum, line) => sum + line.tax_minor, 0)
  const base = lines.reduce((sum, line) => sum + line.line_total_minor - line.tax_minor, 0)
  if (tax <= 0 || base <= 0) return '0'
  const percent = (tax / base) * 100
  const whole = Math.round(percent)
  // Pembulatan rupiah per baris membuat hasil bagi sedikit meleset dari 11.
  return Math.abs(percent - whole) < 0.05 ? String(whole) : percent.toFixed(2)
}
