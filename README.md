# FOSTETIK — TOOLS PROSES FOTO ESTETIK

Tools proses foto massal untuk penjual online Indonesia. Semua proses berjalan di browser pengguna: foto tidak pernah diunggah ke server.

## Fitur

- Upload banyak foto sekaligus (tarik & lepas atau pilih file), tampil sebagai grid thumbnail
- Resize massal: preset Shopee (1:1, 1024×1024), Tokopedia (1:1, 1000×1000), TikTok Shop (1:1, 1080×1080), WhatsApp Status (9:16, 1080×1920), Instagram (4:5, 1080×1350), dan ukuran custom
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
