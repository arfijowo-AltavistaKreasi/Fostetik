// Satu tempat untuk alamat situs dan keterangan halaman (judul tab + deskripsi).
// Ganti SITE_URL di sini saat pindah ke domain khusus, lalu sesuaikan robots.txt dan sitemap.xml.

export const SITE_URL = 'https://fostetik.arfijowo.workers.dev';

export const PAGE_META = {
  '/': {
    page: 'home',
    title: 'Fostetik - Alat foto buat jualan online',
    description:
      'Fostetik: alat foto buat jualan online. Kompresi dan ubah format, resize dan crop, watermark, foto ke PDF, dan ganti nama banyak foto. Gratis, tanpa daftar. Foto kamu tidak disimpan di database kami.',
  },
  '/compress-format': {
    page: 'compress',
    title: 'Kompresi & Ubah Format Foto - Fostetik',
    description:
      'Perkecil ukuran foto atau ganti format JPG, WebP, dan PNG. Atur kualitas 30% sampai 85%, lihat ukuran sebelum dan sesudah, lalu download hasilnya. Gratis, tanpa daftar.',
  },
  '/resize-crop': {
    page: 'resize',
    title: 'Resize & Crop Foto - Fostetik',
    description:
      'Ubah ukuran dan potong foto buat Shopee, Tokopedia, TikTok Shop, dan marketplace lain. Pakai preset marketplace, ukuran custom, atau rasio crop 1:1, 4:5, dan 16:9.',
  },
  '/watermark': {
    page: 'watermark',
    title: 'Watermark Custom - Fostetik',
    description:
      'Kasih tulisan atau logo toko kamu di banyak foto sekaligus. Atur isi teks, posisi, ukuran, dan transparansi watermark sesuai gaya jualanmu. Gratis dan tanpa daftar.',
  },
  '/pdf-converter': {
    page: 'pdf',
    title: 'Convert Foto ke PDF - Fostetik',
    description:
      'Ubah foto jadi satu file PDF, satu foto satu halaman A4. Foto lebar otomatis lanskap, dan urutan halaman bisa diatur sesuka kamu. Gratis, tanpa daftar.',
  },
  '/renamer': {
    page: 'renamer',
    title: 'Batch Renamer - Fostetik',
    description:
      'Ganti nama banyak foto sekaligus jadi rapi berurutan. Atur prefix, nomor awal, digit, suffix, dan opsi SEO, lalu download hasilnya sebagai ZIP atau file satuan.',
  },
  '/faq': {
    page: 'faq',
    title: 'FAQ - Fostetik',
    description:
      'Tanya jawab seputar Fostetik: jatah gratis, cara upgrade Pro, format foto yang didukung, dan kenapa hasil download berupa ZIP.',
  },
  '/upgrade-pro': {
    page: 'pro',
    title: 'Upgrade Pro - Fostetik',
    description:
      'Bandingkan paket Gratis dan Pro. Pro bisa 100 foto sekali proses dengan jatah 2.000 foto sebulan. Pilih Pro Bulanan Rp6.000 atau Pro Tahunan Rp60.000.',
  },
};
