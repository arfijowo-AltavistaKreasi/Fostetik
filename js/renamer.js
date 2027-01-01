// Logika Batch Renamer: nama baru dan pengurutan. Hanya ganti nama:
// format dan isi file tidak diubah sama sekali.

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
 * Ekstensi selalu mengikuti file asli.
 * opts: { prefix, start, digits, suffix, seo }
 * @returns {{base:string, number:string, name:string}[]}
 */
export function planNames(items, opts) {
  const start = Math.max(0, Math.floor(Number(opts.start) || 0));
  const digits = Math.min(5, Math.max(1, Math.floor(Number(opts.digits) || 2)));
  const used = new Map();

  // Karakter ilegal selalu dibersihkan, baik mode SEO aktif maupun nonaktif.
  const prefix = cleanPart(opts.prefix || '');
  const suffix = cleanPart(opts.suffix || '');

  return items.map((item, index) => {
    const number = String(start + index).padStart(digits, '0');
    const raw = `${prefix}${number}${suffix}`;
    let base = opts.seo ? seoSlug(raw) : cleanRaw(raw);
    if (!base || /^-+$/.test(base)) base = `foto-${number}`;

    const ext = extOf(item.name);
    const extPart = ext ? `.${ext}` : '';
    const key = `${base}${extPart}`.toLowerCase();
    const count = (used.get(key) || 0) + 1;
    used.set(key, count);
    const name = count > 1 ? `${base}-${count}${extPart}` : `${base}${extPart}`;
    return { base, number, name };
  });
}
