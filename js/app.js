// FOSTETIK - logika antarmuka tools proses foto.
import { PRESETS, buildName, processItem } from './processor.js';
import { makeZip } from './zip.js';
import { makePdf } from './pdf.js';
import { initRenamer } from './renamer-ui.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const els = {
  dropzone: $('#dropzone'),
  fileInput: $('#fileInput'),
  pickBtn: $('#pickBtn'),
  photoGrid: $('#photoGrid'),
  photoSummary: $('#photoSummary'),
  clearBtn: $('#clearBtn'),
  settingsFieldset: $('#settingsFieldset'),
  preset: $('#preset'),
  customSizeRow: $('#customSizeRow'),
  customWidth: $('#customWidth'),
  customHeight: $('#customHeight'),
  fitField: $('#fitField'),
  fit: $('#fit'),
  quality: $('#quality'),
  qualityValue: $('#qualityValue'),
  qualityHint: $('#qualityHint'),
  pattern: $('#pattern'),
  namePreview: $('#namePreview'),
  wmTextOn: $('#wmTextOn'),
  wmTextFields: $('#wmTextFields'),
  wmText: $('#wmText'),
  wmColor: $('#wmColor'),
  wmLogoOn: $('#wmLogoOn'),
  wmLogoFields: $('#wmLogoFields'),
  wmLogoBtn: $('#wmLogoBtn'),
  wmLogoInput: $('#wmLogoInput'),
  wmLogoPreview: $('#wmLogoPreview'),
  wmOptions: $('#wmOptions'),
  wmSize: $('#wmSize'),
  wmSizeValue: $('#wmSizeValue'),
  wmOpacity: $('#wmOpacity'),
  wmOpacityValue: $('#wmOpacityValue'),
  processBtn: $('#processBtn'),
  zipBtn: $('#zipBtn'),
  progress: $('#progress'),
  progressFill: $('#progressFill'),
  progressText: $('#progressText'),
  actionHint: $('#actionHint'),
  installBtn: $('#installBtn'),
  toast: $('#toast'),
  // Navigasi panel menu
  menuBtn: $('#menuBtn'),
  drawer: $('#drawer'),
  drawerClose: $('#drawerClose'),
  headerSearchBtn: $('#headerSearchBtn'),
  brandHome: $('#brandHome'),
  bannerStart: $('#bannerStart'),
  homeSection: $('#beranda'),
  toolsSection: $('#alat'),
  backBtn: $('#backBtn'),
  toolLabel: $('#toolLabel'),
  toolTitle: $('#toolTitle'),
  toolDesc: $('#toolDesc'),
  searchForm: $('#searchForm'),
  searchInput: $('#searchInput'),
  filterBtn: $('#filterBtn'),
  filterPanel: $('#filterPanel'),
  filterChips: $('#filterChips'),
  filterBadge: $('#filterBadge'),
  searchStatus: $('#searchStatus'),
  menuGrid: $('#menuGrid'),
  menuEmpty: $('#menuEmpty'),
  resetSearchBtn: $('#resetSearchBtn'),
  menuEmptyReset: $('#menuEmptyReset'),
  // Bagian pengaturan yang disorot saat jalan pintas dipakai
  sizeField: $('#sizeField'),
  formatField: $('#formatField'),
  qualityField: $('#qualityField'),
  nameField: $('#nameField'),
  wmField: $('#wmField'),
  actionPanel: $('#actionPanel'),
  // Area Batch Image Renamer
  toolsSectionRename: $('#alatRename'),
  rnBackBtn: $('#rnBackBtn'),
  // Area Foto ke PDF
  toolsSectionPdf: $('#alatPdf'),
  pdfBackBtn: $('#pdfBackBtn'),
  pdfDropzone: $('#pdfDropzone'),
  pdfInput: $('#pdfInput'),
  pdfPickBtn: $('#pdfPickBtn'),
  pdfList: $('#pdfList'),
  pdfSummary: $('#pdfSummary'),
  pdfClearBtn: $('#pdfClearBtn'),
  pdfBuildBtn: $('#pdfBuildBtn'),
  pdfDownloadBtn: $('#pdfDownloadBtn'),
  pdfProgress: $('#pdfProgress'),
  pdfProgressFill: $('#pdfProgressFill'),
  pdfProgressText: $('#pdfProgressText'),
  pdfHint: $('#pdfHint'),
  // Jalan pintas dan tombol kembali ke atas
  shortcutPanel: $('#shortcutPanel'),
  shortcutList: $('#shortcutList'),
  toTopBtn: $('#toTopBtn'),
};
const filterCards = Array.from(document.querySelectorAll('.menu-card, .shortcut'));

const state = {
  items: [],
  logo: null, // { img, url, name }
  processing: false,
  zipBusy: false,
  installPrompt: null,
};
let idCounter = 0;
let toastTimer = 0;

const ICON_DOWNLOAD =
  '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2v8m0 0 3.2-3.2M8 10 4.8 6.8M2.5 12.8v.7c0 .4.3.7.7.7h9.6c.4 0 .7-.3.7-.7v-.7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_TRASH =
  '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.8 4.2h10.4M6.2 4.2V2.9c0-.4.3-.7.7-.7h2.2c.4 0 .7.3.7.7v1.3M4.2 4.2l.6 8.5c0 .6.5 1 1 1h4.4c.5 0 1-.4 1-1l.6-8.5M6.6 6.8v4.4M9.4 6.8v4.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// Tiga tools utama. Hanya "massal" dan "pdf" yang punya area kerja sendiri.
const WORKSPACES = {
  massal: {
    title: 'Proses Foto Massal',
    desc: 'Tambahkan foto, atur ukuran, kualitas, format, nama file, dan watermark, lalu klik Proses Semua Foto. Hasil siap diunduh satu per satu atau sebagai ZIP.',
  },
  rename: {
    title: 'Batch Image Renamer',
    desc: 'Ganti nama banyak gambar sekaligus tanpa memproses ulang gambarnya. Atur prefix, nomor, dan urutan, lalu ekspor sebagai ZIP, file satuan, atau PDF.',
  },
  pdf: {
    title: 'Foto ke PDF',
    desc: 'Gabungkan beberapa foto menjadi satu dokumen PDF. Satu foto menjadi satu halaman, urut sesuai daftar di bawah.',
  },
};
let renamer = null;

// Jalan pintas hanya membuka Proses Foto Massal lalu menyorot bagian terkait.
// Tidak ada pengaturan yang diubah, kecuali Watermark yang menyalakan watermark teks.
const SHORTCUTS = {
  size: { target: () => els.sizeField, focus: () => els.preset },
  quality: { target: () => els.qualityField, focus: () => els.quality },
  watermark: {
    target: () => els.wmField,
    before: () => {
      if (!els.wmTextOn.checked) {
        els.wmTextOn.checked = true;
        els.wmTextOn.dispatchEvent(new Event('input', { bubbles: true }));
      }
    },
    focus: () => els.wmText,
  },
  format: { target: () => els.formatField, focus: () => $('input[name="format"]:checked') },
  fit: {
    target: () => (els.fitField.hidden ? els.sizeField : els.fitField),
    focus: () => (els.fitField.hidden ? els.preset : els.fit),
  },
  preset: { target: () => els.sizeField, focus: () => els.preset },
};

/* ================= Utilitas ================= */

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  const mb = n / (1024 * 1024);
  return `${mb.toFixed(mb >= 10 ? 0 : 1).replace('.', ',')} MB`;
}

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('is-visible'), 3600);
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

function triggerDownload(url, name) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function isImageFile(file) {
  if (!file) return false;
  if (file.type) return file.type.startsWith('image/');
  return /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name || '');
}

function rangePercent(input) {
  const min = Number(input.min) || 0;
  const max = Number(input.max) || 100;
  const val = Number(input.value) || 0;
  return max > min ? ((val - min) / (max - min)) * 100 : 0;
}

/* ================= Pengaturan ================= */

function readSettings() {
  const preset = els.preset.value;
  let width = null;
  let height = null;
  if (preset === 'custom') {
    width = clampInt(els.customWidth.value, 16, 8000, 0);
    height = clampInt(els.customHeight.value, 16, 8000, 0);
  } else if (PRESETS[preset]) {
    width = PRESETS[preset].width;
    height = PRESETS[preset].height;
  }
  const format = ($('input[name="format"]:checked') || {}).value || 'jpg';
  const wmPos = ($('input[name="wmPos"]:checked') || {}).value || 'br';
  return {
    preset,
    width,
    height,
    fit: els.fit.value,
    format,
    quality: Number(els.quality.value) / 100,
    pattern: els.pattern.value,
    wmTextOn: els.wmTextOn.checked,
    wmText: els.wmText.value.trim(),
    wmColor: els.wmColor.value,
    wmLogoOn: els.wmLogoOn.checked,
    wmPos,
    wmSize: Number(els.wmSize.value),
    wmOpacity: Number(els.wmOpacity.value) / 100,
    logo: state.logo,
  };
}

function syncControls() {
  const preset = els.preset.value;
  els.customSizeRow.hidden = preset !== 'custom';
  els.fitField.hidden = preset === 'original';

  const format = ($('input[name="format"]:checked') || {}).value || 'jpg';
  els.quality.disabled = format === 'png';
  els.qualityValue.textContent = `${els.quality.value}%`;
  els.qualityHint.textContent =
    format === 'png'
      ? 'PNG bersifat lossless. Slider kualitas tidak dipakai untuk PNG.'
      : 'Berlaku untuk JPG dan WebP. Angka lebih kecil membuat file lebih ringan.';

  els.namePreview.textContent = buildName(els.pattern.value, 0, 'contoh.jpg', format);

  els.wmTextFields.hidden = !els.wmTextOn.checked;
  els.wmText.disabled = !els.wmTextOn.checked;
  els.wmLogoFields.hidden = !els.wmLogoOn.checked;
  els.wmOptions.hidden = !(els.wmTextOn.checked || els.wmLogoOn.checked);
  els.wmSizeValue.textContent = `${els.wmSize.value}%`;
  els.wmOpacityValue.textContent = `${els.wmOpacity.value}%`;

  for (const input of [els.quality, els.wmSize, els.wmOpacity]) {
    input.style.setProperty('--fill', `${rangePercent(input)}%`);
  }
}

function clearResult(item) {
  if (item.result && item.result.url) URL.revokeObjectURL(item.result.url);
  item.result = null;
}

function invalidateResults() {
  if (state.processing) return;
  let changed = false;
  for (const item of state.items) {
    if (item.result || item.status === 'done' || item.status === 'error') {
      clearResult(item);
      item.status = 'idle';
      item.error = null;
      changed = true;
    }
  }
  if (changed) {
    renderGrid();
    updateActionState();
  }
}

/* ================= Daftar foto ================= */

function metaText(item) {
  const parts = [];
  if (item.width && item.height) parts.push(`${item.width}×${item.height}`);
  parts.push(formatBytes(item.size));
  return parts.join(' · ');
}

function cardHTML(item) {
  const done = item.status === 'done' && item.result;
  const thumbSrc = done ? item.result.url : item.origUrl;
  const canDownload = done && !state.processing;
  const canDelete = !state.processing;
  const badge = done ? `<span class="photo-card__badge">${item.result.width}×${item.result.height}</span>` : '';
  const spinner = item.status === 'processing' ? '<div class="photo-card__spinner" aria-hidden="true"></div>' : '';
  const resultLine = done
    ? `<p class="photo-card__result">→ ${esc(item.result.name)} · ${formatBytes(item.result.size)}</p>`
    : '';
  const errorLine =
    item.status === 'error' ? `<p class="photo-card__error">${esc(item.error || 'Gagal diproses.')}</p>` : '';
  const statusLine = item.status === 'processing' ? '<p class="photo-card__status">Memproses foto…</p>' : '';

  return `
    <div class="photo-card__thumb">
      <img src="${thumbSrc}" alt="Pratinjau ${esc(item.name)}" loading="lazy" decoding="async">
      ${badge}${spinner}
    </div>
    <div class="photo-card__body">
      <p class="photo-card__name" title="${esc(item.name)}">${esc(item.name)}</p>
      <p class="photo-card__meta">${esc(metaText(item))}</p>
      ${resultLine}${errorLine}${statusLine}
    </div>
    <div class="photo-card__actions">
      <button type="button" class="card-btn card-btn--download" data-action="download" ${canDownload ? '' : 'disabled'} aria-label="Unduh ${esc(item.name)}">${ICON_DOWNLOAD} Unduh</button>
      <button type="button" class="card-btn card-btn--delete" data-action="delete" ${canDelete ? '' : 'disabled'} aria-label="Hapus ${esc(item.name)}">${ICON_TRASH} Hapus</button>
    </div>`;
}

function buildCard(item) {
  const card = document.createElement('article');
  card.className = `photo-card${item.status === 'processing' ? ' is-processing' : ''}${item.status === 'error' ? ' is-error' : ''}`;
  card.dataset.id = String(item.id);
  card.innerHTML = cardHTML(item);
  return card;
}

function renderGrid() {
  if (!state.items.length) {
    els.photoGrid.innerHTML =
      '<div class="empty-state"><strong>Belum ada foto</strong><span>Tambahkan foto lewat area unggah di atas. Foto akan tampil di sini dan siap diproses.</span></div>';
    return;
  }
  els.photoGrid.innerHTML = '';
  for (const item of state.items) els.photoGrid.appendChild(buildCard(item));
}

function updateCard(item) {
  const old = els.photoGrid.querySelector(`[data-id="${item.id}"]`);
  if (old) old.replaceWith(buildCard(item));
  else renderGrid();
}

function updateSummary() {
  const count = state.items.length;
  if (!count) {
    els.photoSummary.textContent = 'Belum ada foto';
    return;
  }
  const total = state.items.reduce((sum, item) => sum + (item.size || 0), 0);
  els.photoSummary.textContent = `${count} foto · total asli ${formatBytes(total)}`;
}

function probeDimensions(item) {
  const img = new Image();
  img.onload = () => {
    if (!state.items.includes(item)) return;
    item.width = img.naturalWidth;
    item.height = img.naturalHeight;
    const card = els.photoGrid.querySelector(`[data-id="${item.id}"]`);
    const meta = card ? $('.photo-card__meta', card) : null;
    if (meta) meta.textContent = metaText(item);
  };
  img.onerror = () => {};
  img.src = item.origUrl;
}

function addFiles(fileList) {
  if (state.processing) {
    showToast('Tunggu proses selesai sebelum menambah foto.');
    return;
  }
  const files = Array.from(fileList || []);
  if (!files.length) return;

  let added = 0;
  let skipped = 0;
  for (const file of files) {
    if (!isImageFile(file)) {
      skipped += 1;
      continue;
    }
    const item = {
      id: ++idCounter,
      file,
      name: file.name || `foto-${idCounter}`,
      origUrl: URL.createObjectURL(file),
      width: 0,
      height: 0,
      size: file.size || 0,
      status: 'idle',
      result: null,
      error: null,
    };
    state.items.push(item);
    added += 1;
    probeDimensions(item);
  }

  if (added) renderGrid();
  updateSummary();
  updateActionState();
  if (added && !state.items.some((i) => i.result)) {
    resetProgress();
  }
  if (skipped) showToast(`${skipped} file dilewati karena bukan foto.`);
}

function resetProgress() {
  els.progress.hidden = true;
  els.progressFill.style.width = '0%';
  els.progressText.textContent = '';
}

function deleteItem(item) {
  if (state.processing) return;
  const idx = state.items.indexOf(item);
  if (idx === -1) return;
  clearResult(item);
  URL.revokeObjectURL(item.origUrl);
  state.items.splice(idx, 1);
  renderGrid();
  updateSummary();
  updateActionState();
  if (!state.items.length) resetProgress();
}

function clearAll() {
  if (state.processing || state.zipBusy || !state.items.length) return;
  const ok = window.confirm('Kosongkan semua foto? Hasil yang belum diunduh akan hilang.');
  if (!ok) return;
  for (const item of state.items) {
    clearResult(item);
    URL.revokeObjectURL(item.origUrl);
  }
  state.items = [];
  renderGrid();
  updateSummary();
  updateActionState();
  resetProgress();
}

function openPicker() {
  if (state.processing || state.zipBusy) {
    showToast('Tunggu proses selesai.');
    return;
  }
  els.fileInput.click();
}

/* ================= Proses & unduh ================= */

function updateActionState() {
  const total = state.items.length;
  const done = state.items.filter((i) => i.status === 'done').length;
  const failed = state.items.filter((i) => i.status === 'error').length;
  const busy = state.processing || state.zipBusy;

  els.processBtn.disabled = busy || total === 0;
  els.zipBtn.disabled = busy || total === 0 || done !== total;
  els.clearBtn.disabled = busy || total === 0;
  els.pickBtn.disabled = busy;
  els.wmLogoBtn.disabled = busy;
  if (!state.processing) els.processBtn.textContent = 'Proses Semua Foto';
  els.zipBtn.textContent = state.zipBusy ? 'Menyiapkan ZIP…' : 'Download Semua (ZIP)';

  let hint;
  if (!total) hint = 'Tambahkan foto untuk mulai.';
  else if (state.processing) hint = '';
  else if (done === total) hint = `Selesai. ${total} foto siap diunduh satu per satu atau sebagai ZIP.`;
  else if (failed && done + failed === total) {
    hint = `${done ? `${done} foto siap. ` : ''}${failed} foto gagal diproses. Hapus foto yang bermasalah lalu coba lagi.`;
  } else if (done > 0) hint = `${done} dari ${total} foto sudah diproses. Klik Proses Semua Foto untuk memproses sisanya.`;
  else hint = 'Klik Proses Semua Foto untuk membuat hasil.';

  els.actionHint.textContent = hint;
  els.actionHint.hidden = state.processing;
}

function setProgress(doneCount, total, label) {
  els.progress.hidden = false;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;
  els.progressFill.style.width = `${pct}%`;
  els.progressText.textContent = label;
}

async function processAll() {
  if (state.processing || state.zipBusy || !state.items.length) return;
  const opts = readSettings();
  if (opts.preset === 'custom' && (!opts.width || !opts.height)) {
    showToast('Isi lebar dan tinggi untuk ukuran custom.');
    return;
  }

  state.processing = true;
  els.settingsFieldset.disabled = true;
  els.processBtn.textContent = 'Memproses…';

  for (const item of state.items) {
    clearResult(item);
    item.status = 'idle';
    item.error = null;
  }
  renderGrid();
  updateActionState();
  resetProgress();

  if (document.fonts && document.fonts.ready) {
    try { await document.fonts.ready; } catch (_) { /* abaikan */ }
  }

  const items = state.items.slice();
  const total = items.length;
  let okCount = 0;

  for (let i = 0; i < total; i++) {
    const item = items[i];
    if (!state.items.includes(item)) continue;
    item.status = 'processing';
    updateCard(item);
    setProgress(i, total, `Memproses ${i + 1} dari ${total} foto… (${item.name})`);
    await nextFrame();

    try {
      const index = state.items.indexOf(item);
      const result = await processItem(item, index, opts);
      item.result = result;
      item.status = 'done';
      okCount += 1;
    } catch (err) {
      item.status = 'error';
      item.error = (err && err.message) || 'Gagal diproses.';
    }
    updateCard(item);
    setProgress(i + 1, total, `Memproses ${i + 1} dari ${total} foto…`);
  }

  setProgress(
    total,
    total,
    `Selesai memproses ${total} foto (${okCount} berhasil${okCount < total ? `, ${total - okCount} gagal` : ''}).`
  );

  state.processing = false;
  els.settingsFieldset.disabled = false;
  els.processBtn.textContent = 'Proses Semua Foto';
  renderGrid();
  updateActionState();
}

function downloadItem(item) {
  if (!item.result || state.processing) return;
  triggerDownload(item.result.url, item.result.name);
}

function zipFileName() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `FOSTETIK-foto-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.zip`;
}

async function downloadZip() {
  if (state.zipBusy || state.processing) return;
  const total = state.items.length;
  const doneItems = state.items.filter((i) => i.status === 'done' && i.result);
  if (!total || doneItems.length !== total) return;

  state.zipBusy = true;
  updateActionState();
  await nextFrame();

  try {
    const used = new Map();
    const files = doneItems.map((item) => {
      let name = item.result.name;
      const count = (used.get(name) || 0) + 1;
      used.set(name, count);
      if (count > 1) {
        const dot = name.lastIndexOf('.');
        name = dot > 0 ? `${name.slice(0, dot)}-${count}${name.slice(dot)}` : `${name}-${count}`;
      }
      return { name, blob: item.result.blob };
    });

    const zipBlob = await makeZip(files);
    const zipUrl = URL.createObjectURL(zipBlob);
    triggerDownload(zipUrl, zipFileName());
    setTimeout(() => URL.revokeObjectURL(zipUrl), 60000);
  } catch (err) {
    showToast('ZIP gagal dibuat. Coba lagi ya.');
  } finally {
    state.zipBusy = false;
    updateActionState();
  }
}

/* ================= Logo watermark ================= */

function loadLogoFile(file) {
  if (!file) return;
  if (!isImageFile(file)) {
    showToast('File logo harus berupa gambar.');
    return;
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    if (state.logo) URL.revokeObjectURL(state.logo.url);
    state.logo = { img, url, name: file.name };
    const previewImg = $('img', els.wmLogoPreview);
    const previewName = $('span', els.wmLogoPreview);
    if (previewImg) previewImg.src = url;
    if (previewName) previewName.textContent = file.name;
    els.wmLogoPreview.hidden = false;
    els.wmLogoBtn.textContent = 'Ganti Logo';
    els.wmLogoOn.checked = true;
    syncControls();
    invalidateResults();
    updateActionState();
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    showToast('Logo tidak dapat dibaca. Coba file lain.');
  };
  img.src = url;
}

/* ================= Foto ke PDF ================= */

const pdfState = { items: [], busy: false, resultBlob: null, resultUrl: null };

function renderPdfList() {
  if (!pdfState.items.length) {
    els.pdfList.innerHTML =
      '<li class="pdf-empty">Belum ada foto. Tambahkan foto lewat area unggah di atas, lalu klik Buat PDF.</li>';
    return;
  }
  els.pdfList.innerHTML = '';
  pdfState.items.forEach((item, index) => {
    const li = document.createElement('li');
    li.className = 'pdf-item';
    li.dataset.id = String(item.id);
    li.innerHTML = `
      <span class="pdf-item__num">${index + 1}</span>
      <span class="pdf-item__thumb"><img src="${item.url}" alt="Pratinjau ${esc(item.name)}" loading="lazy" decoding="async"></span>
      <span class="pdf-item__body">
        <p class="pdf-item__name">${esc(item.name)}</p>
        <p class="pdf-item__meta">${formatBytes(item.size)} · Halaman ${index + 1}</p>
      </span>
      <button type="button" class="pdf-item__remove" data-action="pdf-delete" ${pdfState.busy ? 'disabled' : ''} aria-label="Hapus ${esc(item.name)}">${ICON_TRASH} Hapus</button>`;
    els.pdfList.appendChild(li);
  });
}

function invalidatePdfResult() {
  if (pdfState.resultUrl) URL.revokeObjectURL(pdfState.resultUrl);
  pdfState.resultUrl = null;
  pdfState.resultBlob = null;
}

function resetPdfProgress() {
  els.pdfProgress.hidden = true;
  els.pdfProgressFill.style.width = '0%';
  els.pdfProgressText.textContent = '';
}

function updatePdfState() {
  const total = pdfState.items.length;
  const busy = pdfState.busy;
  els.pdfBuildBtn.disabled = busy || total === 0;
  els.pdfDownloadBtn.disabled = busy || !pdfState.resultBlob;
  els.pdfClearBtn.disabled = busy || total === 0;
  els.pdfPickBtn.disabled = busy;
  els.pdfBuildBtn.textContent = busy ? 'Membuat PDF…' : 'Buat PDF';

  let hint;
  if (!total) hint = 'Tambahkan foto untuk mulai.';
  else if (busy) hint = '';
  else if (pdfState.resultBlob) hint = `PDF siap. ${total} halaman. Klik Unduh PDF.`;
  else hint = `${total} foto siap dibuat PDF. Klik Buat PDF.`;
  els.pdfHint.textContent = hint;
  els.pdfHint.hidden = busy;
}

function updatePdfSummary() {
  const count = pdfState.items.length;
  if (!count) {
    els.pdfSummary.textContent = 'Belum ada foto';
    return;
  }
  const total = pdfState.items.reduce((sum, item) => sum + (item.size || 0), 0);
  els.pdfSummary.textContent = `${count} foto · total ${formatBytes(total)}`;
}

function addPdfFiles(fileList) {
  if (pdfState.busy) {
    showToast('Tunggu pembuatan PDF selesai.');
    return;
  }
  const files = Array.from(fileList || []);
  if (!files.length) return;
  let added = 0;
  let skipped = 0;
  for (const file of files) {
    if (!isImageFile(file)) {
      skipped += 1;
      continue;
    }
    pdfState.items.push({
      id: ++idCounter,
      file,
      name: file.name || `foto-${idCounter}`,
      size: file.size || 0,
      url: URL.createObjectURL(file),
    });
    added += 1;
  }
  if (added) {
    invalidatePdfResult();
    resetPdfProgress();
    renderPdfList();
  }
  updatePdfSummary();
  updatePdfState();
  if (skipped) showToast(`${skipped} file dilewati karena bukan foto.`);
}

function deletePdfItem(item) {
  if (pdfState.busy) return;
  const idx = pdfState.items.indexOf(item);
  if (idx === -1) return;
  URL.revokeObjectURL(item.url);
  pdfState.items.splice(idx, 1);
  invalidatePdfResult();
  resetPdfProgress();
  renderPdfList();
  updatePdfSummary();
  updatePdfState();
}

function clearPdfItems() {
  if (pdfState.busy || !pdfState.items.length) return;
  const ok = window.confirm('Kosongkan semua foto PDF?');
  if (!ok) return;
  for (const item of pdfState.items) URL.revokeObjectURL(item.url);
  pdfState.items = [];
  invalidatePdfResult();
  resetPdfProgress();
  renderPdfList();
  updatePdfSummary();
  updatePdfState();
}

function openPdfPicker() {
  if (pdfState.busy) return;
  els.pdfInput.click();
}

async function buildPdf() {
  if (pdfState.busy || !pdfState.items.length) return;
  pdfState.busy = true;
  invalidatePdfResult();
  resetPdfProgress();
  renderPdfList();
  updatePdfState();

  const total = pdfState.items.length;
  try {
    const blob = await makePdf(
      pdfState.items.map((item) => item.file),
      (done, count) => {
        els.pdfProgress.hidden = false;
        const pct = count ? Math.round((done / count) * 100) : 0;
        els.pdfProgressFill.style.width = `${pct}%`;
        els.pdfProgressText.textContent =
          done < count ? `Menyiapkan halaman ${done + 1} dari ${count}…` : `Menyusun dokumen PDF (${count} halaman)…`;
      }
    );
    pdfState.resultBlob = blob;
    pdfState.resultUrl = URL.createObjectURL(blob);
    els.pdfProgress.hidden = false;
    els.pdfProgressFill.style.width = '100%';
    els.pdfProgressText.textContent = `Selesai. PDF berisi ${total} halaman (${formatBytes(blob.size)}).`;
  } catch (err) {
    resetPdfProgress();
    showToast((err && err.message) || 'PDF gagal dibuat. Coba lagi ya.');
  } finally {
    pdfState.busy = false;
    renderPdfList();
    updatePdfState();
  }
}

function pdfFileName() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `FOSTETIK-foto-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.pdf`;
}

function downloadPdf() {
  if (!pdfState.resultUrl || pdfState.busy) return;
  triggerDownload(pdfState.resultUrl, pdfFileName());
}

// Event area Foto ke PDF
els.pdfDropzone.addEventListener('click', (e) => {
  if (e.target.closest('button')) return;
  openPdfPicker();
});
els.pdfDropzone.addEventListener('keydown', (e) => {
  if (e.target !== els.pdfDropzone) return;
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    openPdfPicker();
  }
});
els.pdfPickBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  openPdfPicker();
});
els.pdfInput.addEventListener('change', () => {
  const files = els.pdfInput.files;
  if (files && files.length) addPdfFiles(files);
  els.pdfInput.value = '';
});
for (const evt of ['dragenter', 'dragover']) {
  els.pdfDropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    e.stopPropagation();
    els.pdfDropzone.classList.add('is-dragover');
  });
}
for (const evt of ['dragleave', 'dragend']) {
  els.pdfDropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    if (e.target === els.pdfDropzone) els.pdfDropzone.classList.remove('is-dragover');
  });
}
els.pdfDropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  e.stopPropagation();
  els.pdfDropzone.classList.remove('is-dragover');
  const files = e.dataTransfer && e.dataTransfer.files;
  if (files && files.length) addPdfFiles(files);
});
els.pdfList.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action="pdf-delete"]');
  if (!btn || btn.disabled) return;
  const row = btn.closest('.pdf-item');
  if (!row) return;
  const item = pdfState.items.find((i) => String(i.id) === row.dataset.id);
  if (item) deletePdfItem(item);
});
els.pdfClearBtn.addEventListener('click', clearPdfItems);
els.pdfBuildBtn.addEventListener('click', buildPdf);
els.pdfDownloadBtn.addEventListener('click', downloadPdf);

/* ================= Tombol kembali ke atas ================= */

let toTopFrame = 0;
const EDITABLE_SELECTOR =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="file"]):not([type="button"]), textarea, select';

function isKeyboardOpen() {
  const vv = window.visualViewport;
  if (vv && window.innerHeight - vv.height > 120) return true;
  const small = window.matchMedia('(max-width: 820px)').matches;
  const el = document.activeElement;
  return Boolean(small && el && el.matches && el.matches(EDITABLE_SELECTOR));
}

function updateToTop() {
  toTopFrame = 0;
  const btn = els.toTopBtn;
  if (!btn) return;

  const show = window.scrollY > 600 && els.drawer.hidden && !isKeyboardOpen();

  // Hitung jarak aman agar tombol tidak menutupi tombol aksi penting di kanan bawah.
  let lift = 0;
  if (show) {
    const size = btn.offsetWidth || 48;
    const baseRight = 16;
    const baseBottom = 18;
    const bLeft = window.innerWidth - baseRight - size;
    const bRight = window.innerWidth - baseRight;
    const bBottom = window.innerHeight - baseBottom;
    const bTop = bBottom - size;
    for (const el of [
      els.processBtn,
      els.zipBtn,
      els.pdfBuildBtn,
      els.pdfDownloadBtn,
      $('#rnExportBtn'),
      $('#rnDownloadBtn'),
    ]) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (r.bottom < 0 || r.top > window.innerHeight) continue;
      if (r.right < bLeft - 8 || r.left > bRight + 8) continue;
      if (r.bottom + 8 <= bTop || r.top - 8 >= bBottom) continue;
      lift = Math.max(lift, bBottom - r.top + 12);
    }
    if (lift > 0) lift = Math.min(lift, Math.max(0, window.innerHeight - size - 24));
  }

  btn.style.setProperty('--lift', `${Math.round(lift)}px`);
  btn.classList.toggle('is-visible', show);
  btn.setAttribute('aria-hidden', show ? 'false' : 'true');
  btn.tabIndex = show ? 0 : -1;
}

function scheduleToTop() {
  if (toTopFrame) return;
  toTopFrame = requestAnimationFrame(updateToTop);
}

els.toTopBtn.addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: 'smooth' });
});
window.addEventListener('scroll', scheduleToTop, { passive: true });
window.addEventListener('resize', scheduleToTop);
window.addEventListener('focusin', scheduleToTop);
window.addEventListener('focusout', () => setTimeout(scheduleToTop, 60));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', scheduleToTop);
  window.visualViewport.addEventListener('scroll', scheduleToTop);
}

/* ================= Event ================= */

els.settingsFieldset.addEventListener('input', () => {
  syncControls();
  invalidateResults();
  updateActionState();
});

els.dropzone.addEventListener('click', (e) => {
  if (e.target.closest('button')) return;
  openPicker();
});
els.dropzone.addEventListener('keydown', (e) => {
  if (e.target !== els.dropzone) return;
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    openPicker();
  }
});
els.pickBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  openPicker();
});
els.fileInput.addEventListener('change', () => {
  const files = els.fileInput.files;
  if (files && files.length) addFiles(files);
  els.fileInput.value = '';
});

for (const evt of ['dragenter', 'dragover']) {
  els.dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    e.stopPropagation();
    els.dropzone.classList.add('is-dragover');
  });
}
for (const evt of ['dragleave', 'dragend']) {
  els.dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    if (e.target === els.dropzone) els.dropzone.classList.remove('is-dragover');
  });
}
els.dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  e.stopPropagation();
  els.dropzone.classList.remove('is-dragover');
  const files = e.dataTransfer && e.dataTransfer.files;
  if (files && files.length) addFiles(files);
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

els.photoGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn || btn.disabled) return;
  const card = btn.closest('.photo-card');
  if (!card) return;
  const item = state.items.find((i) => String(i.id) === card.dataset.id);
  if (!item) return;
  if (btn.dataset.action === 'delete') deleteItem(item);
  else if (btn.dataset.action === 'download') downloadItem(item);
});

/* Navigasi menu, pencarian, dan filter */
els.menuBtn.addEventListener('click', openDrawer);
els.drawerClose.addEventListener('click', closeDrawer);
for (const el of $$('[data-drawer-close]', els.drawer)) el.addEventListener('click', closeDrawer);
for (const btn of $$('[data-drawer-tool]', els.drawer)) {
  btn.addEventListener('click', () => openTool(btn.dataset.drawerTool));
}
const drawerHomeBtn = $('[data-drawer-home]', els.drawer);
if (drawerHomeBtn) drawerHomeBtn.addEventListener('click', showHome);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.drawer.hidden) closeDrawer();
});

els.brandHome.addEventListener('click', (e) => {
  e.preventDefault();
  showHome();
});
for (const link of $$('.site-footer .brand')) link.addEventListener('click', goHomeFromFooter);
els.bannerStart.addEventListener('click', () => openTool('massal'));
els.backBtn.addEventListener('click', showHome);
els.pdfBackBtn.addEventListener('click', showHome);
els.rnBackBtn.addEventListener('click', showHome);
els.menuGrid.addEventListener('click', (e) => {
  const card = e.target.closest('.menu-card');
  if (card) openTool(card.dataset.tool);
});
els.shortcutList.addEventListener('click', (e) => {
  const btn = e.target.closest('.shortcut');
  if (btn) openShortcut(btn.dataset.target);
});

els.headerSearchBtn.addEventListener('click', () => {
  if (els.homeSection.hidden) showHome();
  els.searchForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => {
    focusEl(els.searchInput);
    if (els.searchInput.select) els.searchInput.select();
  }, 280);
});
els.searchInput.addEventListener('input', applyMenuFilter);
els.searchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  applyMenuFilter();
  els.searchInput.blur();
});
els.filterBtn.addEventListener('click', () => {
  const willShow = els.filterPanel.hidden;
  els.filterPanel.hidden = !willShow;
  els.filterBtn.setAttribute('aria-expanded', willShow ? 'true' : 'false');
});
els.filterChips.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (chip) setCategory(chip.dataset.cat);
});
els.resetSearchBtn.addEventListener('click', () => resetFilters(true));
els.menuEmptyReset.addEventListener('click', () => resetFilters(false));

els.clearBtn.addEventListener('click', clearAll);
els.processBtn.addEventListener('click', processAll);
els.zipBtn.addEventListener('click', downloadZip);

els.wmLogoBtn.addEventListener('click', () => els.wmLogoInput.click());
els.wmLogoInput.addEventListener('change', () => {
  const file = els.wmLogoInput.files && els.wmLogoInput.files[0];
  els.wmLogoInput.value = '';
  loadLogoFile(file);
});

/* ================= Navigasi panel menu ================= */

const menuState = { category: 'Semua' };

function focusEl(el) {
  if (!el || el.disabled) return;
  try {
    el.focus({ preventScroll: true });
  } catch (_) {
    el.focus();
  }
}

function openDrawer() {
  els.drawer.hidden = false;
  document.body.classList.add('drawer-open');
  els.menuBtn.setAttribute('aria-expanded', 'true');
  focusEl(els.drawerClose);
  scheduleToTop();
}

function closeDrawer() {
  if (els.drawer.hidden) return;
  const hadFocus = els.drawer.contains(document.activeElement);
  els.drawer.hidden = true;
  document.body.classList.remove('drawer-open');
  els.menuBtn.setAttribute('aria-expanded', 'false');
  if (hadFocus) focusEl(els.menuBtn);
  scheduleToTop();
}

let highlightTimer = 0;
function highlight(el) {
  if (!el) return;
  clearTimeout(highlightTimer);
  for (const old of $$('.is-highlight')) old.classList.remove('is-highlight');
  void el.offsetWidth;
  el.classList.add('is-highlight');
  highlightTimer = setTimeout(() => el.classList.remove('is-highlight'), 2000);
}

function showHome() {
  closeDrawer();
  if (renamer) renamer.closePreview();
  els.toolsSection.hidden = true;
  els.toolsSectionRename.hidden = true;
  els.toolsSectionPdf.hidden = true;
  els.homeSection.hidden = false;
  window.scrollTo({ top: 0, behavior: 'auto' });
  scheduleToTop();
}

function showWorkspace(key) {
  els.homeSection.hidden = true;
  els.toolsSection.hidden = key !== 'massal';
  els.toolsSectionRename.hidden = key !== 'rename';
  els.toolsSectionPdf.hidden = key !== 'pdf';
  window.scrollTo({ top: 0, behavior: 'auto' });
  if (key === 'pdf') updatePdfState();
  else if (key === 'rename') {
    if (renamer) renamer.show();
  } else updateActionState();
  scheduleToTop();
}

function openTool(key) {
  const active = WORKSPACES[key] ? key : 'massal';
  const tool = WORKSPACES[active];
  closeDrawer();
  if (active !== 'pdf') {
    els.toolLabel.textContent = 'Area Kerja';
    els.toolTitle.textContent = tool.title;
    els.toolDesc.textContent = tool.desc;
  }
  showWorkspace(active);
}

function openShortcut(targetKey) {
  const shortcut = SHORTCUTS[targetKey];
  if (!shortcut) return;
  closeDrawer();
  els.toolLabel.textContent = 'Area Kerja';
  els.toolTitle.textContent = WORKSPACES.massal.title;
  els.toolDesc.textContent = WORKSPACES.massal.desc;
  showWorkspace('massal');
  // Hanya Watermark yang menyalakan pengaturannya. Pintasan lain tidak mengubah nilai apa pun.
  if (shortcut.before) shortcut.before();
  updateActionState();

  requestAnimationFrame(() => {
    const target = shortcut.target ? shortcut.target() : null;
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      highlight(target);
    }
    if (shortcut.focus) focusEl(shortcut.focus());
  });
}

function applyMenuFilter() {
  const query = els.searchInput.value.trim().toLowerCase();
  const tokens = query.split(/\s+/).filter(Boolean);
  let mainVisible = 0;
  let shortcutVisible = 0;

  for (const item of filterCards) {
    const catOk = menuState.category === 'Semua' || item.dataset.cat === menuState.category;
    const hay = `${item.dataset.search || ''} ${item.dataset.cat || ''}`.toLowerCase();
    const queryOk = tokens.length === 0 || tokens.some((token) => hay.includes(token));
    const show = catOk && queryOk;
    item.hidden = !show;
    if (show) {
      if (item.classList.contains('shortcut')) shortcutVisible += 1;
      else mainVisible += 1;
    }
  }

  const totalVisible = mainVisible + shortcutVisible;
  const filtered = tokens.length > 0 || menuState.category !== 'Semua';
  els.menuEmpty.hidden = totalVisible > 0;
  els.menuGrid.hidden = mainVisible === 0;
  els.shortcutPanel.hidden = shortcutVisible === 0;
  els.resetSearchBtn.hidden = !filtered;
  els.filterBtn.classList.toggle('is-active', menuState.category !== 'Semua');
  els.filterBadge.hidden = menuState.category === 'Semua';
  els.filterBadge.textContent = menuState.category === 'Semua' ? '' : '1';

  if (filtered) {
    const parts = [];
    if (query) parts.push(`kata kunci "${query}"`);
    if (menuState.category !== 'Semua') parts.push(`kategori ${menuState.category}`);
    const label = parts.join(' dan ');
    els.searchStatus.textContent =
      totalVisible > 0
        ? `Menampilkan ${mainVisible} tools dan ${shortcutVisible} jalan pintas untuk ${label}.`
        : `Tidak ada tools untuk ${label}.`;
    els.searchStatus.hidden = false;
  } else {
    els.searchStatus.textContent = '';
    els.searchStatus.hidden = true;
  }
}

function setCategory(cat) {
  menuState.category = cat || 'Semua';
  for (const chip of $$('.chip', els.filterChips)) {
    const active = chip.dataset.cat === menuState.category;
    chip.classList.toggle('is-active', active);
    chip.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  applyMenuFilter();
}

function resetFilters(focusSearch) {
  els.searchInput.value = '';
  setCategory('Semua');
  if (focusSearch) focusEl(els.searchInput);
}

function goHomeFromFooter(e) {
  e.preventDefault();
  showHome();
}

/* ================= PWA ================= */

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  state.installPrompt = e;
  els.installBtn.hidden = false;
});
els.installBtn.addEventListener('click', async () => {
  if (!state.installPrompt) return;
  const promptEvent = state.installPrompt;
  state.installPrompt = null;
  els.installBtn.hidden = true;
  promptEvent.prompt();
  try { await promptEvent.userChoice; } catch (_) { /* abaikan */ }
});
window.addEventListener('appinstalled', () => {
  els.installBtn.hidden = true;
  state.installPrompt = null;
});
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

/* ================= Mulai ================= */

renamer = initRenamer({ formatBytes, showToast, triggerDownload, nextFrame, esc });
syncControls();
renderGrid();
updateSummary();
updateActionState();
renderPdfList();
updatePdfSummary();
updatePdfState();
setCategory('Semua');
if (location.hash === '#alat') openTool('massal');
if (location.hash === '#alatPdf') openTool('pdf');
if (location.hash === '#alatRename') openTool('rename');
scheduleToTop();
