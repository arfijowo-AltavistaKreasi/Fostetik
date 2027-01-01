// Mesin proses foto: resize, kompres, watermark, dan ganti nama.
// Semua berjalan di browser memakai Canvas. Tidak ada data yang dikirim ke server.

export const PRESETS = {
  shopee: { width: 1024, height: 1024 },
  tokopedia: { width: 1000, height: 1000 },
  tiktok: { width: 1080, height: 1080 },
  whatsapp: { width: 1080, height: 1920 },
  instagram: { width: 1080, height: 1350 },
};

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const FONT_STACK = '"Plus Jakarta Sans", "Inter", "Segoe UI", Arial, sans-serif';

export function buildName(pattern, index, originalName, format) {
  let base = String(pattern || '').trim() || 'produk-{nomor}';
  if (!/\{nomor\}/i.test(base)) base += '-{nomor}';
  const num = String(index + 1).padStart(3, '0');
  const orig = String(originalName || 'foto').replace(/\.[^.]+$/, '');
  base = base.replace(/\{nomor\}/gi, num).replace(/\{nama\}/gi, orig);
  base = base.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim() || `foto-${num}`;
  return `${base}.${format}`;
}

/** Buka file foto menjadi sumber gambar. Selalu panggil source.done() setelah selesai. */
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
      img.onerror = () => reject(new Error('Foto tidak dapat dibaca.'));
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

function drawWatermark(ctx, tw, th, opts) {
  const text = opts.wmTextOn ? String(opts.wmText || '').trim() : '';
  const logo = opts.wmLogoOn && opts.logo && opts.logo.img ? opts.logo : null;
  if (!text && !logo) return;

  const unit = tw * (opts.wmSize / 100);
  const margin = Math.max(8, Math.round(tw * 0.035));
  const gap = Math.round(unit * 0.3);

  ctx.save();
  ctx.globalAlpha = opts.wmOpacity;

  // Ukuran teks
  let fontSize = Math.round(unit);
  let textW = 0;
  const textH = () => Math.round(fontSize * 1.05);
  if (text) {
    ctx.font = `800 ${fontSize}px ${FONT_STACK}`;
    textW = ctx.measureText(text).width;
    const maxTextW = tw * 0.88;
    if (textW > maxTextW) {
      fontSize = Math.max(8, Math.floor(fontSize * (maxTextW / textW)));
      ctx.font = `800 ${fontSize}px ${FONT_STACK}`;
      textW = ctx.measureText(text).width;
    }
  }

  // Ukuran logo
  let logoW = 0;
  let logoH = 0;
  if (logo) {
    logoW = Math.min(unit * 2.2, tw * 0.5);
    const ratio = (logo.img.naturalHeight || 1) / (logo.img.naturalWidth || 1);
    logoH = Math.max(1, Math.round(logoW * ratio));
  }

  const both = Boolean(text && logo);
  const blockW = Math.max(textW, logoW);
  const blockH = (text ? textH() : 0) + (logo ? logoH : 0) + (both ? gap : 0);

  const pos = opts.wmPos || 'br';
  const vert = pos[0]; // t = atas, m = tengah, b = bawah
  const horiz = pos[1]; // l = kiri, c = tengah, r = kanan

  let blockX;
  if (horiz === 'l') blockX = margin;
  else if (horiz === 'r') blockX = tw - margin - blockW;
  else blockX = (tw - blockW) / 2;

  let blockY;
  if (vert === 't') blockY = margin;
  else if (vert === 'b') blockY = th - margin - blockH;
  else blockY = (th - blockH) / 2;

  // Bila menempel di bawah, teks diletakkan paling bawah agar tidak terpotong.
  const order = both ? (vert === 'b' ? ['logo', 'text'] : ['text', 'logo']) : [logo ? 'logo' : 'text'];
  let y = blockY;

  for (const part of order) {
    if (part === 'text') {
      const x = horiz === 'l' ? blockX : horiz === 'r' ? blockX + blockW - textW : blockX + (blockW - textW) / 2;
      const h = textH();
      ctx.save();
      ctx.font = `800 ${fontSize}px ${FONT_STACK}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = opts.wmColor || '#FFFFFF';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = Math.max(2, unit * 0.1);
      ctx.shadowOffsetY = Math.max(1, unit * 0.03);
      ctx.fillText(text, x, y + h / 2);
      ctx.restore();
      y += h + gap;
    } else {
      const x = horiz === 'l' ? blockX : horiz === 'r' ? blockX + blockW - logoW : blockX + (blockW - logoW) / 2;
      ctx.drawImage(logo.img, x, y, logoW, logoH);
      y += logoH + gap;
    }
  }

  ctx.restore();
}

/**
 * Proses satu foto menjadi hasil baru.
 * @returns {Promise<{blob: Blob, url: string, name: string, width: number, height: number, size: number, format: string}>}
 */
export async function processItem(item, index, opts) {
  const source = await loadSource(item.file);
  try {
    const sw = source.w;
    const sh = source.h;
    if (!sw || !sh) throw new Error('Ukuran foto tidak terbaca.');

    // Simpan dimensi asli yang sudah terkoreksi orientasi.
    item.width = sw;
    item.height = sh;

    let tw = sw;
    let th = sh;
    if (opts.preset !== 'original') {
      tw = opts.width;
      th = opts.height;
    }
    if (!tw || !th || tw < 1 || th < 1) throw new Error('Ukuran tujuan tidak valid.');

    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser tidak mendukung pemrosesan foto.');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const isJpg = opts.format === 'jpg';
    if (isJpg) {
      // JPEG tidak mendukung transparansi: beri latar putih.
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, tw, th);
    }

    if (opts.preset === 'original') {
      ctx.drawImage(source.src, 0, 0, sw, sh, 0, 0, tw, th);
    } else if (opts.fit === 'contain') {
      const scale = Math.min(tw / sw, th / sh);
      const dw = Math.round(sw * scale);
      const dh = Math.round(sh * scale);
      ctx.drawImage(source.src, 0, 0, sw, sh, Math.round((tw - dw) / 2), Math.round((th - dh) / 2), dw, dh);
    } else {
      // Cover: potong bagian tengah agar mengisi bingkai tanpa gepeng.
      const targetRatio = tw / th;
      const srcRatio = sw / sh;
      let cw = sw;
      let ch = sh;
      let cx = 0;
      let cy = 0;
      if (srcRatio > targetRatio) {
        cw = sh * targetRatio;
        cx = (sw - cw) / 2;
      } else if (srcRatio < targetRatio) {
        ch = sw / targetRatio;
        cy = (sh - ch) / 2;
      }
      ctx.drawImage(source.src, cx, cy, cw, ch, 0, 0, tw, th);
    }

    drawWatermark(ctx, tw, th, opts);

    const mime = MIME[opts.format];
    const quality = isJpg || opts.format === 'webp' ? opts.quality : undefined;
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Hasil foto gagal dibuat.'))),
        mime,
        quality
      );
    });

    if (opts.format === 'webp' && blob.type === 'image/png') {
      throw new Error('Browser ini belum mendukung format WebP. Pilih JPG atau PNG.');
    }

    const name = buildName(opts.pattern, index, item.name, opts.format);
    return {
      blob,
      url: URL.createObjectURL(blob),
      name,
      width: tw,
      height: th,
      size: blob.size,
      format: opts.format,
    };
  } finally {
    source.done();
  }
}
