// Mesin proses foto FOSTETIK: kompresi & ubah format, resize & crop, dan watermark.
// Semua berjalan lokal di perangkat. Tidak ada foto yang dikirim ke mana pun.

function sizeLabel(bytes) {
  return bytes >= 1000000
    ? `${(bytes / 1000000).toLocaleString('id-ID')} MB`
    : `${Math.round(bytes / 1000)} KB`;
}

export const RATIOS = { '1:1': 1, '4:5': 4 / 5, '16:9': 16 / 9, '9:16': 9 / 16, '2:3': 2 / 3, '3:4': 3 / 4 };

/** Nilai rasio dari pilihan ("4:5") atau rasio isi sendiri ("5:7"). Null bila bebas/tidak sah. */
export function ratioValue(key) {
  if (!key || key === 'free') return null;
  if (RATIOS[key]) return RATIOS[key];
  const m = /^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/.exec(String(key).trim());
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (!(a > 0) || !(b > 0)) return null;
  return a / b;
}

/** Rasio pilihan yang sudah ada bila nilai a:b sama dengan salah satunya, misalnya "8:10" sama dengan "4:5". */
export function existingRatioKey(a, b) {
  if (!(a > 0) || !(b > 0)) return null;
  const val = a / b;
  for (const key of Object.keys(RATIOS)) {
    if (Math.abs(RATIOS[key] - val) < 1e-9) return key;
  }
  return null;
}

const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const FONT_STACK = '"Plus Jakarta Sans", "Inter", "Segoe UI", Arial, sans-serif';

const UNSUPPORTED_MSG = 'Format foto tidak didukung. Pakai file JPG, PNG, atau WebP ya.';

/** Ekstensi huruf kecil, misalnya "jpg", "png", "webp". */
export function extOf(name) {
  const m = /\.([^./\\]+)$/.exec(String(name || ''));
  return m ? m[1].toLowerCase() : 'jpg';
}

/** Kenali format asli file: { ext, mime } atau null bila bukan JPG/PNG/WebP. */
export function photoInfo(file) {
  const type = String((file && file.type) || '').toLowerCase();
  const typeMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  if (typeMap[type]) {
    const ext = /\.jpeg$/i.test(file.name || '') ? 'jpeg' : typeMap[type];
    return { ext, mime: type };
  }
  const ext = extOf(file && file.name);
  if (MIME[ext]) return { ext, mime: MIME[ext] };
  if (!type) return { ext: 'jpg', mime: 'image/jpeg' };
  return null;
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
      img.onerror = () => reject(new Error('Foto tidak dapat dibaca. Coba pilih foto lain ya.'));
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

function canvasBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Foto gagal diproses. Coba lagi ya.'))),
      mime,
      quality
    );
  });
}

function placeBlock(pos, tw, th, blockW, blockH, margin) {
  const vert = String(pos || 'br')[0]; // t = atas, m = tengah, b = bawah
  const horiz = String(pos || 'br')[1]; // l = kiri, c = tengah, r = kanan
  const x = horiz === 'l' ? margin : horiz === 'r' ? tw - margin - blockW : (tw - blockW) / 2;
  const y = vert === 't' ? margin : vert === 'b' ? th - margin - blockH : (th - blockH) / 2;
  return { x, y };
}

function drawTextWatermark(ctx, tw, th, opts) {
  const text = String(opts.wmText || '').trim();
  if (!text) return;
  const margin = Math.max(8, Math.round(tw * 0.035));
  const unit = tw * (Number(opts.wmTextSize) || 8) / 100;

  ctx.save();
  ctx.globalAlpha = Number(opts.wmTextOpacity);
  let fontSize = Math.max(8, Math.round(unit));
  ctx.font = `800 ${fontSize}px ${FONT_STACK}`;
  let textW = ctx.measureText(text).width;
  const maxTextW = tw * 0.88;
  if (textW > maxTextW) {
    fontSize = Math.max(8, Math.floor(fontSize * (maxTextW / textW)));
    ctx.font = `800 ${fontSize}px ${FONT_STACK}`;
    textW = ctx.measureText(text).width;
  }
  const textH = Math.round(fontSize * 1.05);
  const { x, y } = placeBlock(opts.wmTextPos, tw, th, textW, textH, margin);

  ctx.font = `800 ${fontSize}px ${FONT_STACK}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = opts.wmColor || '#FFFFFF';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = Math.max(2, unit * 0.1);
  ctx.shadowOffsetY = Math.max(1, unit * 0.03);
  ctx.fillText(text, x, y + textH / 2);
  ctx.restore();
}

function drawLogoWatermark(ctx, tw, th, opts) {
  const logo = opts.wmLogoOn ? opts.logo : null;
  if (!logo || !logo.img) return;
  const margin = Math.max(8, Math.round(tw * 0.035));
  const ratio = (logo.h || 1) / (logo.w || 1);
  const logoW = Math.max(8, Math.min(tw * 0.9, (tw * (Number(opts.wmLogoSize) || 14)) / 100));
  const logoH = Math.max(1, Math.round(logoW * ratio));
  const { x, y } = placeBlock(opts.wmLogoPos, tw, th, logoW, logoH, margin);

  ctx.save();
  ctx.globalAlpha = Number(opts.wmLogoOpacity);
  ctx.drawImage(logo.img, x, y, logoW, logoH);
  ctx.restore();
}

function clampPan(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.5;
}

/** Potongan dengan rasio tertentu. panX/panY 0 = kiri/atas, 0,5 = tengah, 1 = kanan/bawah. */
function cropBox(sw, sh, ratio, panX = 0.5, panY = 0.5) {
  const r = ratioValue(ratio);
  if (!r) return { x: 0, y: 0, w: sw, h: sh };
  let cw = sw;
  let ch = sh;
  if (sw / sh > r) cw = sh * r;
  else ch = sw / r;
  return { x: (sw - cw) * clampPan(panX), y: (sh - ch) * clampPan(panY), w: cw, h: ch };
}

function coverSource(box, targetW, targetH, panX = 0.5, panY = 0.5) {
  const targetRatio = targetW / targetH;
  const boxRatio = box.w / box.h;
  let cw = box.w;
  let ch = box.h;
  if (boxRatio > targetRatio) cw = box.h * targetRatio;
  else if (boxRatio < targetRatio) ch = box.w / targetRatio;
  return {
    x: box.x + (box.w - cw) * clampPan(panX),
    y: box.y + (box.h - ch) * clampPan(panY),
    w: cw,
    h: ch,
  };
}

/**
 * Proses satu foto.
 * job: { type:'compress'|'resize'|'watermark', ... }
 * @returns {Promise<{blob:Blob, url:string, name:string, width:number, height:number, size:number, note?:string}>}
 */
export async function processJob(item, index, job) {
  const file = item.file;
  const info = photoInfo(file);
  if (!info) throw new Error(UNSUPPORTED_MSG);

  const source = await loadSource(file);
  try {
    const sw = source.w;
    const sh = source.h;
    if (!sw || !sh) throw new Error('Ukuran foto tidak terbaca. Coba pilih foto lain ya.');
    item.width = sw;
    item.height = sh;

    let tw = sw;
    let th = sh;
    let format = info.ext;
    let mime = info.mime;
    let quality;
    let srcBox = { x: 0, y: 0, w: sw, h: sh };
    let drawBox = null;

    if (job.type === 'compress') {
      format = job.format || 'jpg';
      mime = MIME[format];
      quality = format === 'png' ? undefined : job.quality;
    } else if (job.type === 'resize') {
      const circle = job.shape === 'circle';
      const ratioKey = circle ? '1:1' : job.ratio;
      if (circle) {
        // Potongan bulat butuh sudut transparan, jadi hasil disimpan sebagai PNG.
        mime = 'image/png';
        quality = undefined;
      } else {
        quality = info.mime === 'image/png' ? undefined : 0.92;
      }
      const hasRatio = Boolean(ratioValue(ratioKey));
      const panX = clampPan(job.panX);
      const panY = clampPan(job.panY);
      srcBox = cropBox(sw, sh, ratioKey, panX, panY);
      if (job.size === 'original') {
        tw = Math.max(1, Math.round(srcBox.w));
        th = Math.max(1, Math.round(srcBox.h));
        drawBox = { sx: srcBox.x, sy: srcBox.y, sw: srcBox.w, sh: srcBox.h, dx: 0, dy: 0, dw: tw, dh: th };
      } else {
        tw = Math.max(1, Math.round(job.width));
        th = Math.max(1, Math.round(job.height));
        if (circle && tw !== th) {
          const side = Math.min(tw, th);
          tw = side;
          th = side;
        }
        if (hasRatio) {
          // Rasio crop dipilih: potongan ditaruh utuh di tengah bingkai tanpa gepeng.
          const scale = Math.min(tw / srcBox.w, th / srcBox.h);
          const dw = srcBox.w * scale;
          const dh = srcBox.h * scale;
          drawBox = { sx: srcBox.x, sy: srcBox.y, sw: srcBox.w, sh: srcBox.h, dx: (tw - dw) / 2, dy: (th - dh) / 2, dw, dh };
        } else {
          // Tanpa rasio crop: foto mengisi bingkai tanpa gepeng.
          const cov = coverSource(srcBox, tw, th, panX, panY);
          drawBox = { sx: cov.x, sy: cov.y, sw: cov.w, sh: cov.h, dx: 0, dy: 0, dw: tw, dh: th };
        }
      }
    } else if (job.type === 'watermark') {
      quality = info.mime === 'image/png' ? undefined : 0.92;
    } else {
      throw new Error('Jenis proses tidak dikenal.');
    }

    // Kompresi: foto tidak diperbesar dan file tidak dibuat lebih besar dari aslinya.
    if (job.type === 'compress' && mime === info.mime && (job.format === 'png') === (info.mime === 'image/png')) {
      // Lanjut dulu, cek ukuran setelah dibuat.
    }

    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Perangkat ini belum bisa memproses foto. Coba pakai perangkat lain ya.');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (mime === 'image/jpeg') {
      // JPEG tidak mendukung transparansi: beri latar putih.
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, tw, th);
    }

    if (drawBox) {
      ctx.drawImage(source.src, drawBox.sx, drawBox.sy, drawBox.sw, drawBox.sh, drawBox.dx, drawBox.dy, drawBox.dw, drawBox.dh);
    } else {
      ctx.drawImage(source.src, 0, 0, sw, sh, 0, 0, tw, th);
    }

    if (job.type === 'watermark') {
      drawLogoWatermark(ctx, tw, th, job);
      drawTextWatermark(ctx, tw, th, job);
    }

    if (job.type === 'resize' && job.shape === 'circle') {
      // Buang bagian di luar lingkaran agar sudutnya transparan.
      ctx.save();
      ctx.globalCompositeOperation = 'destination-in';
      ctx.beginPath();
      ctx.ellipse(tw / 2, th / 2, tw / 2, th / 2, 0, 0, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = '#000000';
      ctx.fill();
      ctx.restore();
    }

    let blob = await canvasBlob(canvas, mime, quality);
    let note = '';

    if (job.type === 'compress' && (format === 'webp') && blob.type !== 'image/webp') {
      throw new Error('Perangkat ini belum bisa mengubah ke WebP. Pilih JPG atau PNG ya.');
    }

    // Kompresi dengan target ukuran: cari kualitas tertinggi yang masih di bawah target.
    const maxBytes = job.type === 'compress' ? Math.round(Number(job.maxBytes) || 0) : 0;
    if (maxBytes > 0 && mime !== 'image/png' && blob.size > maxBytes) {
      let best = null;
      let lo = 0.2;
      let hi = Math.max(lo, Math.min(0.85, Number(job.quality) || 0.85));
      for (let i = 0; i < 7; i++) {
        const mid = (lo + hi) / 2;
        const b = await canvasBlob(canvas, mime, mid);
        if (b.size <= maxBytes) {
          best = b;
          lo = mid;
        } else {
          hi = mid;
        }
      }
      if (best) {
        blob = best;
        note = `Kualitas diturunkan otomatis agar file di bawah ${sizeLabel(maxBytes)}.`;
      } else {
        blob = await canvasBlob(canvas, mime, 0.2);
        note = `Belum bisa di bawah ${sizeLabel(maxBytes)} di kualitas terendah. Coba format WebP atau foto yang lebih kecil.`;
      }
    }

    // Bila format sama dan hasil justru lebih besar, pakai file asli agar file tidak membengkak.
    if (job.type === 'compress' && mime === info.mime && blob.size >= file.size) {
      blob = file;
      note = 'File sudah optimal, jadi file asli dipakai.';
    }

    const pad = String(index + 1).padStart(3, '0');
    const prefix = job.type === 'compress' ? 'kompresi' : job.type === 'resize' ? 'resize' : 'watermark';
    const outExt = job.type === 'compress' ? format : job.type === 'resize' ? (mime === 'image/png' ? 'png' : info.ext) : info.ext;
    const name = `${prefix}-${pad}.${outExt}`;

    return {
      blob,
      url: URL.createObjectURL(blob),
      name,
      width: tw,
      height: th,
      size: blob.size,
      note,
    };
  } finally {
    source.done();
  }
}
