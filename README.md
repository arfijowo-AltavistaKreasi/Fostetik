# FOSTETIK — TOOLS PROSES FOTO ESTETIK

Tools proses foto massal untuk penjual online Indonesia. Semua proses berjalan di browser pengguna: foto tidak pernah diunggah ke server.

## Fitur

- Upload banyak foto sekaligus (tarik & lepas atau pilih file), tampil sebagai grid thumbnail
- Crop massal dengan rasio 1:1, 4:5, 16:9, 9:16, 2:3, 3:4, atau rasio isi sendiri (misalnya 5:7), plus potongan bulat dan ekspor multi-ukuran (Shopee 1024×1024, Tokopedia 1000×1000, TikTok Shop 1080×1080)
- Kompres massal dengan slider kualitas, ukuran sebelum dan sesudah ditampilkan
- Watermark teks dan logo: posisi, ukuran, transparansi, warna teks
- Ganti nama file massal dengan pola, misalnya `produk-{nomor}` menjadi `produk-001`, `produk-002`
- Format output JPG, PNG, WebP
- Unduh satu per satu atau semua sekaligus sebagai ZIP
- Hapus foto, kosongkan semua, dan indikator proses
- PWA: bisa dipasang di HP atau laptop dan dibuka tanpa internet

## Menjalankan

Butuh Node.js 18 atau lebih baru. Tidak ada dependensi yang perlu dipasang.

```bash
npm start
```

Buka `http://localhost:3000`.

## Struktur

- `index.html` — halaman utama
- `css/styles.css` — gaya dan warna brand
- `js/app.js` — antarmuka, daftar foto, proses massal, unduhan
- `js/processor.js` — resize, kompres, dan watermark lewat Canvas
- `js/zip.js` — pembuat arsip ZIP di browser
- `sw.js` — service worker PWA
- `manifest.webmanifest`, `icons/` — manifest dan ikon aplikasi
- `server.mjs` — server statis untuk pengembangan
