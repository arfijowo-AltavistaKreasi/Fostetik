// Pembuat PDF sederhana di browser: satu foto menjadi satu halaman A4.
// Tidak memakai library luar. Foto digambar ulang ke kanvas lalu disimpan
// sebagai JPEG di dalam file PDF (format DCTDecode).

const A4_SHORT = 595.28; // titik (pt)
const A4_LONG = 841.89;
const MARGIN = 28;
const MAX_EDGE = 2200;

const encoder = new TextEncoder();
const enc = (text) => encoder.encode(text);

function pad10(num) {
  return String(num).padStart(10, '0');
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

async function prepareImage(file) {
  const source = await loadSource(file);
  try {
    const sw = source.w;
    const sh = source.h;
    if (!sw || !sh) throw new Error('Ukuran foto tidak terbaca.');

    const scale = Math.min(1, MAX_EDGE / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Perangkat ini belum bisa memproses foto. Coba pakai perangkat lain ya.');

    // JPEG tidak punya transparansi: beri latar putih.
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source.src, 0, 0, sw, sh, 0, 0, w, h);

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Foto gagal disiapkan untuk PDF.'))),
        'image/jpeg',
        0.9
      );
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return { bytes, width: w, height: h };
  } finally {
    source.done();
  }
}

/**
 * Gabungkan foto menjadi satu PDF.
 * @param {File[]} files
 * @param {(done:number, total:number)=>void} [onProgress]
 * @returns {Promise<Blob>}
 */
export async function makePdf(files, onProgress) {
  const list = Array.from(files || []);
  if (!list.length) throw new Error('Belum ada foto untuk dibuat PDF.');

  const pages = [];
  for (let i = 0; i < list.length; i++) {
    if (onProgress) onProgress(i, list.length);
    const page = await prepareImage(list[i]);
    pages.push(page);
    if (i === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  if (onProgress) onProgress(list.length, list.length);

  const chunks = [];
  let length = 0;
  const push = (part) => {
    const bytes = typeof part === 'string' ? enc(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };

  const totalObjects = 2 + pages.length * 3;
  const offsets = new Array(totalObjects + 1).fill(0);
  const startObject = (num) => { offsets[num] = length; };

  // Header PDF dengan penanda biner.
  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // 1: Catalog
  startObject(1);
  push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  const kids = [];
  for (let i = 0; i < pages.length; i++) kids.push(`${3 + i * 3} 0 R`);
  startObject(2);
  push(`2 0 obj\n<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>\nendobj\n`);

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const pageNum = 3 + i * 3;
    const contentNum = pageNum + 1;
    const imageNum = pageNum + 2;

    const landscape = page.width > page.height;
    const pw = landscape ? A4_LONG : A4_SHORT;
    const ph = landscape ? A4_SHORT : A4_LONG;

    const scale = Math.min((pw - MARGIN * 2) / page.width, (ph - MARGIN * 2) / page.height);
    const dw = page.width * scale;
    const dh = page.height * scale;
    const x = (pw - dw) / 2;
    const y = (ph - dh) / 2;

    const content =
      `q\n${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm\n/Im0 Do\nQ\n`;

    startObject(pageNum);
    push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw.toFixed(2)} ${ph.toFixed(2)}] ` +
      `/Resources << /XObject << /Im0 ${imageNum} 0 R >> >> /Contents ${contentNum} 0 R >>\nendobj\n`
    );

    startObject(contentNum);
    push(`${contentNum} 0 obj\n<< /Length ${enc(content).length} >>\nstream\n${content}endstream\nendobj\n`);

    startObject(imageNum);
    push(
      `${imageNum} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.length} >>\nstream\n`
    );
    push(page.bytes);
    push('\nendstream\nendobj\n');
  }

  const xrefOffset = length;
  let xref = `xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`;
  for (let n = 1; n <= totalObjects; n++) xref += `${pad10(offsets[n])} 00000 n \n`;
  push(xref);
  push(`trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return new Blob(chunks, { type: 'application/pdf' });
}
