# Catatan rilis Sissi Accounting (web)

## 0.3.1 (30 Desember 2026)

### Disembunyikan
- "Lupa kata sandi?" di halaman masuk disembunyikan sementara sampai pengiriman email aktif. Pemilik tetap bisa membuat tautan kata sandi baru untuk anggota di Pengaturan, Pengguna, dan tim Sissi untuk pemilik lewat portal admin.

## 0.3.0 (30 Desember 2026)

Butuh `sissi-accounting-service` 0.3.0. Deploy service dan migrasinya lebih dulu.

### Baru
- **Lupa kata sandi.** Ada tautannya di halaman masuk. Tautan reset berlaku 1 jam, hanya bisa dipakai sekali, dan mengeluarkan akun itu dari semua perangkat. Pengiriman lewat email aktif setelah kunci Resend dipasang di server; sebelum itu halaman menjelaskan cara meminta tautan ke pemilik organisasi atau tim Sissi.
- **Tautan kata sandi baru untuk anggota tim** di Pengaturan, Pengguna. Hanya pemilik yang bisa membuatnya, dan tidak berlaku untuk orang yang juga menjadi anggota perusahaan lain.
- **Portal admin**: tim Sissi bisa membuat tautan reset untuk pemilik organisasi, dengan catatan cara identitasnya diperiksa.
- **Laba Rugi dan Neraca per akun**, dikelompokkan dengan jumlah tiap kelompok. Laba berjalan masuk ke kelompok ekuitas. Unduhan PDF, Excel, dan CSV mengikuti susunan yang sama.
- **Mutasi Bank** di menu Kas & Bank:
  - Unggah mutasi CSV atau Excel dari internet banking. Kolom dikenali otomatis dan bisa dipilih sendiri bila berbeda. Mutasi yang sudah pernah diimpor dilewati.
  - Mutasi yang pasangannya pasti langsung dicocokkan dengan jurnal. Sisanya dipilih sendiri, atau dicatat sebagai kas masuk atau keluar, juga sekaligus banyak.
  - Rekonsiliasi per periode, hanya bisa selesai bila saldo bank dan saldo buku sama.

### Diperbaiki
- Staf tanpa akses Pengaturan tidak lagi diminta "Aktifkan pembukuan". Jumlah desimal mata uang sekarang juga terbaca untuk mereka.
- Gagal memuat karena koneksi menampilkan "Coba lagi", bukan ajakan membuat pembukuan baru.
- Tanggal mengikuti jam setempat. Sebelumnya, sebelum pukul 07.00 WIB tanggal bisa mundur sehari.
- Di ponsel, semua menu bisa diketuk. Sebelumnya kolom ketiga dan keempat terpotong, termasuk Faktur Penjualan.
- Filter di Buku Besar dan halaman lain sejajar. Periode memakai satu kendali yang sama.
- Baris barang di formulir dokumen cukup lebar di komputer dan menjadi kartu di ponsel.
- Menu titik tiga tidak terpotong tabel dan bisa dipakai dengan keyboard.
- Kode rahasia yang hanya tampil sekali sekarang ada di dialog dengan tombol salin.
- Laporan yang dicetak tidak lagi membawa menu dan tombol.
- Kartu stok tidak lagi menampilkan galat sebelum barang dipilih.
- Portal admin dirapikan: teks terbaca, kotak cari berfungsi di semua ukuran, dan daftar menjadi kartu di ponsel.

### Diubah
- Istilah Inggris dan kode mentah diganti bahasa Indonesia, termasuk riwayat aktivitas.
- Tombol "Terima" dan "Bayar" ada langsung di baris piutang dan utang.
- Ikon Daftar Akun digambar ulang.
- Klaim di halaman depan yang belum benar dihapus.

### Disembunyikan
- 25 menu yang layarnya belum berfungsi atau hanya mengulang halaman lain. Data yang sudah tersimpan tidak dihapus.

### Batasan
- Pembaca mutasi bank diuji dengan contoh buatan sendiri yang meniru susunan bank, belum dengan berkas asli dari bank. Periksa pratinjaunya sebelum mengimpor.
- Mutasi berbentuk PDF dan rekening valas belum didukung.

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
