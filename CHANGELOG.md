# Catatan rilis Sissi Accounting (web)

## 0.2.0 (30 Desember 2026)

Butuh `sissi-accounting-service` 0.2.0. Deploy service dan migrasinya lebih dulu.

### Baru
- **Tambah akun manual** dengan isian nomor akun dan nama akun terpisah. Nomor kosong berikutnya diusulkan, dan nomor yang sudah dipakai langsung diberi tahu.
- **Rekening bank lebih dari satu.** Setiap rekening mendapat akun sendiri, sehingga saldo dan rekonsiliasinya terpisah.
- **Persiapan awal**: Simpan dan Lanjut menjadi dua tombol. Menyimpan bersifat opsional, dan setiap langkah boleh dilengkapi belakangan.
- **Impor data awal memakai Excel**, termasuk saldo awal, akun, barang, gudang, satuan, serta pelanggan dan pemasok. File CSV lama tetap diterima.
- **Pajak dibagi tiga** dan dinyalakan sendiri-sendiri di Pengaturan Pajak:
  - PPN: pilihan tarif di faktur, rekap keluaran dan masukan per masa.
  - PPh Potong/Pungut: bukti potong yang mengurangi sisa tagihan dan langsung dijurnal. Pembulatan mengikuti PER-11/PJ/2025.
  - Rekonsiliasi Fiskal: koreksi fiskal dan perhitungan PPh Badan, termasuk fasilitas Pasal 31E.
- **Unduh file Coretax** (XML) untuk faktur keluaran dan bukti potong PPh 22, 23, 15, dan 4 ayat 2. Data yang belum lengkap disebutkan satu per satu, dan dokumen yang pernah diunduh ditandai.
- **Unduh semua data** ke satu file Excel di Info Perusahaan, khusus pemilik organisasi.
- Kontak: alamat, pilihan NPWP atau NIK, dan kode cabang (NITKU).
- Ikon baru untuk menu pajak, impor, dan rekening bank.

### Diperbaiki
- PPN ikut terbawa saat faktur atau retur dibuat dari dokumen lain.
- Nomor pengukuhan PKP benar-benar opsional.

### Keamanan
- axios, vite, vitest, eslint, dan paket turunannya diperbarui. `npm audit` bersih.

### Dihapus
- Menu e-Faktur CTAS, Email Faktur Pajak, dan Kode Pajak yang belum pernah berfungsi.

### Batasan
- File Coretax hanya untuk kode transaksi 04 dan 01. Pemungut PPN, transaksi berfasilitas, faktur valas, PPh 21, dan PPh 26 dibuat langsung di Coretax.
- Impor file ke Coretax sungguhan belum diuji. Coba satu dokumen lebih dulu.
- Hitungan pajak belum diperiksa konsultan pajak.
