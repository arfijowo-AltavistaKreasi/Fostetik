// Logika Batch Image Renamer: nama baru, pengurutan, dan ekspor lokal.
// Tidak ada jaringan. Format "Asli" mengembalikan file asli tanpa encode ulang.

const MIME = { jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png' };
const EXT_RE = /\.(jpe?g|png|webp)$/i;
const SUPPORTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function extOf(name) {
  const m = /\.([^./\\]+)$/.exec(String(name || ''));
  return m ? m[1].toLowerCase() : 'jpg';
}

/** Hanya JPG, JPEG, PNG, dan WebP yang didukung. */
export function isSupportedImage(file) {
  if (!file) return false;
  const type = String(file.type || '').toLowerCase();
  if (type) return SUPPORTED_TYPES.has(type);
  return EXT_RE.test(file.name || '');
}

/** Rapikan untuk SEO: huruf kecil, spasi jadi strip, buang karakter lain, gabung strip berurutan. */
export function seoSlug(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]+/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Buang karakter ilegal nama file (/ \ : * ? " < > | dan kontrol) dari prefix/suffix. */
function cleanPart(text) {
  return String(text).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-');
}

/** Nama tanpa mode SEO: karakter ilegal sudah dibuang, spasi dan tanda baca legal dipertahankan. */
function cleanRaw(text) {
  return String(text).replace(/\s+/g, ' ').trim();
}

/**
 * Hitung rencana nama baru untuk semua item sesuai urutan daftar.
 * opts: { prefix, start, digits, suffix, seo, format }
 * @returns {{base:string, number:string, name:string}[]}
 */
export function planNames(items, opts) {
  const format = opts.format || 'original';
  const start = Math.max(0, Math.floor(Number(opts.start) || 0));
  const digits = Math.min(5, Math.max(1, Math.floor(Number(opts.digits) || 2)));
  // Karakter ilegal selalu dibersihkan, baik mode SEO aktif maupun nonaktif.
  const prefix = cleanPart(opts.prefix || '');
  const suffix = cleanPart(opts.suffix || '');
  const used = new Map();

  return items.map((item, index) => {
    const number = String(start + index).padStart(digits, '0');
    const raw = `${prefix}${number}${suffix}`;
    let base = opts.seo ? seoSlug(raw) : cleanRaw(raw);
    if (!base || /^-+$/.test(base)) base = `foto-${number}`;

    const ext = format === 'original' ? extOf(item.name) : format;
    const extPart = ext ? `.${ext}` : '';
    const key = `${base}${extPart}`.toLowerCase();
    const count = (used.get(key) || 0) + 1;
    used.set(key, count);
    const name = count > 1 ? `${base}-${count}${extPart}` : `${base}${extPart}`;
    return { base, number, name };
  });
}

async function loadSource(file) {
  if ('createImageBitmap' in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        src: bmp,
        w: bmp.width,
        h: bmp.height,
        done() { try { bmp.close(); } catch (_) { /* abaikan */ } },
      };
    } catch (_) {
      // Coba cara cadangan di bawah.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('Gambar tidak dapat dibaca.'));
      img.src = url;
    });
    return {
      src: img,
      w: img.naturalWidth,
      h: img.naturalHeight,
      done() { URL.revokeObjectURL(url); },
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

/**
 * Siapkan satu gambar untuk ekspor.
 * Format "original" mengembalikan file asli apa adanya (tanpa encode ulang).
 * @returns {Promise<Blob>}
 */
export async function encodeImage(file, format, quality) {
  if (format === 'original') return file;
  if (!MIME[format]) throw new Error('Format ekspor tidak dikenal.');

  const source = await loadSource(file);
  try {
    const w = source.w;
    const h = source.h;
    if (!w || !h) throw new Error('Ukuran gambar tidak terbaca.');

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser tidak mendukung pemrosesan gambar.');

    if (format === 'jpg') {
      // JPEG tidak mendukung transparansi: beri latar putih.
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source.src, 0, 0, w, h);

    const q = format === 'png' ? undefined : quality;
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Gambar gagal diubah ke format tujuan.'))),
        MIME[format],
        q
      );
    });

    if (format === 'webp' && blob.type !== 'image/webp') {
      throw new Error('Browser ini belum mendukung format WebP. Pilih format lain.');
    }
    return blob;
  } finally {
    source.done();
  }
}
