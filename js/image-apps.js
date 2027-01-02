// Empat aplikasi foto FOSTETIK: Kompresi & Ubah Format, Resize & Crop,
// Watermark Custom, dan Convert Foto ke PDF. Semua proses berjalan lokal di perangkat.
import { processJob, photoInfo, RATIOS, existingRatioKey } from './processor.js';
import { PLAN, checkBatch, consume, getRemaining } from './quota.js';

// Muat pustaka berat hanya saat proses dijalankan, agar rantai unduhan awal lebih pendek.
async function loadPdfModule() {
  return import('./pdf.js');
}
async function loadZipModule() {
  return import('./zip.js');
}
import { loadPrefs, savePrefs } from './prefs.js';

const ICON_DOWNLOAD =
  '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2v8m0 0 3.2-3.2M8 10 4.8 6.8M2.5 12.8v.7c0 .4.3.7.7.7h9.6c.4 0 .7-.3.7-.7v-.7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_TRASH =
  '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.8 4.2h10.4M6.2 4.2V2.9c0-.4.3-.7.7-.7h2.2c.4 0 .7.3.7.7v1.3M4.2 4.2l.6 8.5c0 .6.5 1 1 1h4.4c.5 0 1-.4 1-1l.6-8.5M6.6 6.8v4.4M9.4 6.8v4.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_GRIP =
  '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="4" r="1.3"/><circle cx="10.5" cy="4" r="1.3"/><circle cx="5.5" cy="8" r="1.3"/><circle cx="10.5" cy="8" r="1.3"/><circle cx="5.5" cy="12" r="1.3"/><circle cx="10.5" cy="12" r="1.3"/></svg>';
const ICON_UP =
  '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 12.5v-9m0 0L4.2 7.3M8 3.5l3.8 3.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_DOWN =
  '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3.5v9m0 0 3.8-3.8M8 12.5 4.2 8.7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function stamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function isHeicFile(file) {
  const type = String((file && file.type) || '').toLowerCase();
  const name = String((file && file.name) || '');
  return type === 'image/heic' || type === 'image/heif' || /\.(heic|heif)$/i.test(name);
}

export function initImageApps(hooks) {
  const { esc, formatBytes, showToast, triggerDownload, nextFrame, setStep } = hooks;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  let idCounter = 0;
  let downloadPulseTimer = 0;

  function highlightDownload(app) {
    const btn = app.els.downloadBtn;
    if (!btn || btn.disabled) return;
    btn.classList.remove('is-pulse');
    void btn.offsetWidth;
    btn.classList.add('is-pulse');
    clearTimeout(downloadPulseTimer);
    downloadPulseTimer = setTimeout(() => {
      for (const a of apps) {
        if (a.els.downloadBtn) a.els.downloadBtn.classList.remove('is-pulse');
      }
    }, 4000);
    try { btn.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_) { /* abaikan */ }
  }

  /* ================= Lightbox pratinjau sebelum-sesudah ================= */

  const pv = {
    box: $('#pvLightbox'),
    img: $('#pvLightboxImg'),
    caption: $('#pvLightboxCaption'),
    close: $('#pvLightboxClose'),
  };
  let pvCtx = null;

  function previewCaption(app, which) {
    const first = app.state.items[0];
    const name = first ? first.name : 'foto';
    if (which === 'before') return `Sebelum · ${name}`;
    const meta = app.els.previewMeta ? app.els.previewMeta.textContent : '';
    return `Sesudah${meta ? ` · ${meta}` : ''} · ${name}`;
  }

  function closePreviewLightbox() {
    if (!pv.box || pv.box.hidden) return;
    pv.box.hidden = true;
    pv.img.removeAttribute('src');
    pvCtx = null;
    document.body.classList.remove('lightbox-open');
  }

  function openPreviewLightbox(app, which) {
    if (!pv.box) return;
    const img = which === 'before' ? app.els.previewBefore : app.els.previewAfter;
    const src = img && (img.currentSrc || img.getAttribute('src'));
    if (!src) {
      showToast('Pratinjau sesudah belum tersedia.');
      return;
    }
    pvCtx = { app, which };
    pv.img.src = src;
    pv.img.alt = which === 'before' ? 'Foto sebelum diatur' : 'Foto sesudah diatur';
    pv.caption.textContent = previewCaption(app, which);
    pv.box.hidden = false;
    document.body.classList.add('lightbox-open');
    try { pv.close.focus({ preventScroll: true }); } catch (_) { /* abaikan */ }
  }

  if (pv.box) {
    pv.close.addEventListener('click', closePreviewLightbox);
    for (const node of $$('[data-pv-close]', pv.box)) node.addEventListener('click', closePreviewLightbox);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !pv.box.hidden) closePreviewLightbox();
    });
    window.addEventListener('pagehide', closePreviewLightbox);
  }

  function appEls(prefix) {
    const id = (name) => $(`#${prefix}${name}`);
    return {
      section: id('Page'),
      dropzone: id('Dropzone'),
      input: id('Input'),
      pickBtn: id('PickBtn'),
      notice: id('Notice'),
      noticeText: id('NoticeText'),
      noticeUpgrade: id('NoticeUpgrade'),
      summary: id('Summary'),
      clearBtn: id('ClearBtn'),
      grid: id('Grid'),
      list: id('List'),
      settings: id('Settings'),
      fieldset: id('Fieldset'),
      processBtn: id('ProcessBtn'),
      downloadBtn: id('DownloadBtn'),
      progress: id('Progress'),
      progressFill: id('ProgressFill'),
      progressText: id('ProgressText'),
      hint: id('Hint'),
      quotaInfo: id('QuotaInfo'),
      preview: id('Preview'),
      previewMeta: id('PreviewMeta'),
      previewBefore: id('PreviewBefore'),
      previewAfter: id('PreviewAfter'),
      previewStatus: id('PreviewStatus'),
    };
  }

  /* ================= Bagian bersama ================= */

  function makeItem(file) {
    const id = ++idCounter;
    const item = {
      id,
      file,
      name: file.name || `foto-${id}`,
      size: file.size || 0,
      lastModified: file.lastModified || 0,
      width: 0,
      height: 0,
      origUrl: URL.createObjectURL(file),
      result: null,
      status: 'idle',
      error: null,
    };
    const img = new Image();
    img.onload = () => {
      item.width = img.naturalWidth;
      item.height = img.naturalHeight;
      const app = apps.find((a) => a.state.items.includes(item));
      if (app) app.render();
    };
    img.src = item.origUrl;
    return item;
  }

  function clearResult(item) {
    if (item.result && item.result.url) URL.revokeObjectURL(item.result.url);
    item.result = null;
    item.status = 'idle';
    item.error = null;
  }

  function revokeExport(app) {
    const ex = app.state.exported;
    if (!ex) return;
    if (ex.url) URL.revokeObjectURL(ex.url);
    if (ex.files) for (const f of ex.files) if (f.url) URL.revokeObjectURL(f.url);
    app.state.exported = null;
  }

  function clearResults(app) {
    for (const item of app.state.items) clearResult(item);
  }

  function invalidate(app) {
    if (app.state.busy) return;
    revokeExport(app);
    clearResults(app);
  }

  function setProgress(app, done, total, label) {
    const els = app.els;
    els.progress.hidden = false;
    const pct = total ? Math.round((done / total) * 100) : 0;
    els.progressFill.style.width = `${pct}%`;
    els.progressText.textContent = label;
  }

  function resetProgress(app) {
    const els = app.els;
    els.progress.hidden = true;
    els.progressFill.style.width = '0%';
    els.progressText.textContent = '';
  }

  function showNotice(app, text, upgrade) {
    const els = app.els;
    els.noticeText.textContent = text || '';
    els.notice.hidden = !text;
    if (els.noticeUpgrade) els.noticeUpgrade.hidden = !(text && upgrade);
  }

  function clearNotice(app) {
    showNotice(app, '');
  }

  function showQuotaNotice(app, message) {
    showNotice(app, message, true);
  }

  function addFiles(app, fileList) {
    if (app.state.busy) {
      showToast('Tunggu proses selesai.');
      return;
    }
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const valid = [];
    const rejected = [];
    const heic = [];
    for (const file of files) {
      if (isHeicFile(file)) heic.push(file.name || 'tanpa nama');
      else if (photoInfo(file)) valid.push(file);
      else rejected.push(file.name || 'tanpa nama');
    }

    const notes = [];
    if (heic.length) {
      const shown = heic.slice(0, 3).join(', ');
      const more = heic.length > 3 ? `, dan ${heic.length - 3} file lain` : '';
      notes.push(
        `${heic.length} foto HEIC (format iPhone) belum didukung: ${shown}${more}. Ubah dulu ke JPG lewat Pengaturan iPhone → Kamera → Format → Paling Kompatibel, lalu upload lagi.`
      );
    }
    if (rejected.length) {
      const shown = rejected.slice(0, 3).join(', ');
      const more = rejected.length > 3 ? `, dan ${rejected.length - 3} file lain` : '';
      notes.push(
        `${rejected.length} file bukan foto JPG, PNG, atau WebP: ${shown}${more}. Pilih file JPG, PNG, atau WebP ya.`
      );
    }
    if (notes.length) {
      showNotice(app, notes.join(' '));
      if (heic.length) showToast('Foto HEIC belum didukung dan dilewati.');
      else showToast(`${rejected.length} file bukan foto dan dilewati.`);
    }

    if (valid.length) {
      const total = app.state.items.length + valid.length;
      if (total > PLAN.free.perProcess) {
        showQuotaNotice(
          app,
          `Gratis maksimal ${PLAN.free.perProcess} foto sekali proses. Anda memilih ${valid.length} foto, jadi totalnya ${total} foto. Pro bisa ${PLAN.pro.perProcess} foto sekali proses.`
        );
        showToast('Terlalu banyak foto untuk paket Gratis.');
        return;
      }
      for (const file of valid) app.state.items.push(makeItem(file));
      if (!notes.length) clearNotice(app);
      invalidate(app);
      resetProgress(app);
      app.render();
      app.update();
    }
  }

  function removeItem(app, id) {
    if (app.state.busy) return;
    const idx = app.state.items.findIndex((it) => String(it.id) === String(id));
    if (idx === -1) return;
    const [item] = app.state.items.splice(idx, 1);
    clearResult(item);
    URL.revokeObjectURL(item.origUrl);
    revokeExport(app);
    resetProgress(app);
    app.render();
    app.update();
  }

  function clearAll(app) {
    if (app.state.busy || !app.state.items.length) return;
    if (!window.confirm('Kosongkan semua foto? Hasil yang belum di-download akan hilang.')) return;
    for (const item of app.state.items) {
      clearResult(item);
      URL.revokeObjectURL(item.origUrl);
    }
    app.state.items = [];
    revokeExport(app);
    resetProgress(app);
    clearNotice(app);
    app.render();
    app.update();
  }

  function attachUpload(app) {
    const els = app.els;
    const openPicker = () => {
      if (app.state.busy) {
        showToast('Tunggu proses selesai.');
        return;
      }
      els.input.click();
    };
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
    els.input.addEventListener('change', () => {
      const files = els.input.files;
      if (files && files.length) addFiles(app, files);
      els.input.value = '';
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
      if (files && files.length) addFiles(app, files);
    });
    els.clearBtn.addEventListener('click', () => clearAll(app));
    els.processBtn.addEventListener('click', () => runProcess(app));
    els.downloadBtn.addEventListener('click', () => downloadExport(app));
    if (els.preview) {
      els.preview.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-preview-which]');
        if (!btn) return;
        openPreviewLightbox(app, btn.dataset.previewWhich);
      });
    }
  }

  function cardHTML(item, app) {
    const busy = app.state.busy;
    const done = item.status === 'done' && item.result;
    const isMulti = Boolean(done && item.result.multi);
    const canItemDownload = Boolean(done && item.result.url && !busy);
    const sizeLine = `${item.width && item.height ? `${item.width}×${item.height} · ` : ''}${formatBytes(item.size)}`;
    const resultLine = done
      ? isMulti
        ? `<p class="photo-card__result">${item.result.count} versi siap di ZIP · Shopee, Tokopedia, TikTok Shop</p>`
        : `<p class="photo-card__result">${esc(item.result.name)} · ${item.result.width}×${item.result.height}</p>
         <p class="photo-card__compare">Sebelum ${formatBytes(item.size)} → Sesudah ${formatBytes(item.result.size)}</p>
         ${item.result.note ? `<p class="photo-card__note">${esc(item.result.note)}</p>` : ''}`
      : '';
    const errorLine =
      item.status === 'error'
        ? `<p class="photo-card__error">${esc(item.error || 'Foto gagal diproses. Coba lagi.')}</p>`
        : '';
    const spin = item.status === 'processing' ? '<div class="photo-card__spinner" aria-hidden="true"></div>' : '';
    return `
      <div class="photo-card__thumb">
        <img src="${item.origUrl}" alt="Pratinjau ${esc(item.name)}" ${item.width && item.height ? `width="${item.width}" height="${item.height}"` : ''} loading="lazy" decoding="async">
        ${spin}
      </div>
      <div class="photo-card__body">
        <p class="photo-card__name" title="${esc(item.name)}">${esc(item.name)}</p>
        <p class="photo-card__meta">${esc(sizeLine)}</p>
        ${item.status === 'processing' ? '<p class="photo-card__status">Memproses foto…</p>' : ''}
        ${resultLine}${errorLine}
      </div>
      <div class="photo-card__actions">
        <button type="button" class="card-btn card-btn--download" data-action="dl" ${canItemDownload ? '' : 'disabled'}>${ICON_DOWNLOAD} Download</button>
        <button type="button" class="card-btn card-btn--delete" data-action="del" ${busy ? 'disabled' : ''}>${ICON_TRASH} Hapus</button>
      </div>`;
  }

  function renderGrid(app) {
    const els = app.els;
    if (!els.grid) return;
    if (!app.state.items.length) {
      els.grid.innerHTML =
        '<div class="empty-state"><strong>Belum ada foto</strong><span>Tambahkan foto lewat area upload di atas. Foto Anda tidak disimpan di database kami.</span></div>';
      return;
    }
    els.grid.innerHTML = app.state.items.map((item) => `<article class="photo-card" data-id="${item.id}">${cardHTML(item, app)}</article>`).join('');
  }

  function renderPdfList(app) {
    const els = app.els;
    if (!els.list) return;
    const busy = app.state.busy;
    if (!app.state.items.length) {
      els.list.innerHTML =
        '<li class="rn-empty">Belum ada foto. Tambahkan foto lewat area upload di atas, lalu atur urutannya di sini.</li>';
      return;
    }
    els.list.innerHTML = app.state.items
      .map(
        (item, index) => `
      <li class="rn-item rn-item--single" data-id="${item.id}">
        <span class="rn-item__handle" title="Geser untuk mengubah urutan" aria-hidden="true">${ICON_GRIP}</span>
        <span class="rn-item__num" aria-hidden="true">${index + 1}</span>
        <span class="rn-item__thumb"><img src="${item.origUrl}" alt="Pratinjau ${esc(item.name)}" loading="lazy" decoding="async"></span>
        <div class="rn-item__names">
          <p class="rn-item__name"><span class="rn-item__tag">Halaman ${index + 1}</span><span class="rn-item__val">${esc(item.name)}</span></p>
          <p class="rn-item__meta">${item.width && item.height ? `${item.width}×${item.height} · ` : ''}${formatBytes(item.size)}</p>
        </div>
        <div class="rn-item__actions">
          <button type="button" class="rn-icon-btn" data-action="up" ${index === 0 || busy ? 'disabled' : ''} aria-label="Naikkan ${esc(item.name)}" title="Naikkan">${ICON_UP}</button>
          <button type="button" class="rn-icon-btn" data-action="down" ${index === app.state.items.length - 1 || busy ? 'disabled' : ''} aria-label="Turunkan ${esc(item.name)}" title="Turunkan">${ICON_DOWN}</button>
          <button type="button" class="rn-icon-btn rn-icon-btn--danger" data-action="del" ${busy ? 'disabled' : ''} aria-label="Hapus ${esc(item.name)}" title="Hapus">${ICON_TRASH}</button>
        </div>
      </li>`
      )
      .join('');
  }

  function summaryText(app) {
    const items = app.state.items;
    if (!items.length) return 'Belum ada foto';
    const total = items.reduce((sum, item) => sum + (item.size || 0), 0);
    return `${items.length} foto · total ${formatBytes(total)}`;
  }

  function updateCommon(app) {
    const els = app.els;
    const items = app.state.items;
    const busy = app.state.busy;
    const ex = app.state.exported;
    const total = items.length;

    els.summary.textContent = summaryText(app);
    els.clearBtn.disabled = busy || total === 0;
    els.pickBtn.disabled = busy;
    if (els.fieldset) els.fieldset.disabled = busy;

    const job = app.readJob ? app.readJob() : null;
    const blocked = app.isBlocked ? app.isBlocked(job) : false;

    els.processBtn.disabled = busy || total === 0 || blocked;
    els.processBtn.textContent = busy ? 'Memproses…' : app.processLabel;
    els.downloadBtn.disabled = busy || !ex;
    els.downloadBtn.textContent = ex
      ? ex.kind === 'zip'
        ? 'Download ZIP'
        : ex.files && ex.files.length > 1
          ? 'Download Semua'
          : 'Download Hasil'
      : 'Download Hasil';

    let hint;
    if (!total) hint = 'Tambahkan foto untuk mulai.';
    else if (busy) hint = '';
    else if (ex) {
      const kind = ex.kind === 'zip' ? 'dalam satu ZIP' : ex.files && ex.files.length > 1 ? 'sebagai file satuan' : 'siap di-download';
      hint = `Selesai. ${total} foto ${kind}. Klik tombol Download.`;
    } else if (app.blockedHint && blocked) hint = app.blockedHint(job);
    else if (app.readyHint) hint = app.readyHint(job);
    else hint = `${total} foto siap diproses. Klik ${app.processLabel}.`;
    els.hint.textContent = hint;
    els.hint.hidden = busy;

    if (els.quotaInfo) {
      const need = pendingCharge(ex);
      if (!ex) {
        els.quotaInfo.hidden = true;
        els.quotaInfo.textContent = '';
      } else {
        const left = getRemaining();
        els.quotaInfo.hidden = false;
        els.quotaInfo.textContent =
          need > 0
            ? `Download ini memakai ${need} jatah. Sisa jatah gratis bulan ini: ${left} foto.`
            : `Sisa jatah gratis bulan ini: ${left} foto.`;
      }
    }

    const step = ex ? 3 : total ? 2 : 1;
    setStep(app.route, step);
  }

  function updatePreview(app) {
    const els = app.els;
    const box = els.preview;
    if (!box) return;
    if (!app.preview) app.preview = { timer: 0, token: 0, url: null, itemId: null };
    const p = app.preview;
    const first = app.state.items[0];
    if (!first || app.state.busy) {
      box.hidden = true;
      clearTimeout(p.timer);
      p.token += 1;
      if (pvCtx && pvCtx.app === app) closePreviewLightbox();
      return;
    }
    box.hidden = false;
    if (p.itemId !== first.id) {
      els.previewBefore.src = first.origUrl;
      p.itemId = first.id;
    }
    const job = app.getPreviewJob ? app.getPreviewJob() : app.readJob ? app.readJob() : null;
    const problem = !job ? 'Pratinjau belum tersedia.' : app.validate ? app.validate(job) : null;
    if (problem) {
      clearTimeout(p.timer);
      p.token += 1;
      els.previewAfter.removeAttribute('src');
      els.previewMeta.textContent = '';
      els.previewStatus.textContent = problem;
      if (app.onPreviewDone) app.onPreviewDone();
      if (pvCtx && pvCtx.app === app && pvCtx.which === 'after') closePreviewLightbox();
      return;
    }
    clearTimeout(p.timer);
    const token = ++p.token;
    els.previewStatus.textContent = 'Menyiapkan pratinjau…';
    p.timer = setTimeout(async () => {
      try {
        if (job.type === 'watermark' && document.fonts && document.fonts.ready) {
          try { await document.fonts.ready; } catch (_) { /* abaikan */ }
        }
        const res = await processJob({ file: first.file, name: first.name }, 0, job);
        if (token !== p.token) { URL.revokeObjectURL(res.url); return; }
        if (p.url) URL.revokeObjectURL(p.url);
        p.url = res.url;
        els.previewAfter.src = res.url;
        if (app.onPreviewDone) app.onPreviewDone();
        els.previewMeta.textContent = `${res.width}×${res.height} · ${formatBytes(res.size)}`;
        if (pvCtx && pvCtx.app === app && pvCtx.which === 'after') {
          pv.img.src = res.url;
          pv.caption.textContent = previewCaption(app, 'after');
        }
        els.previewStatus.textContent = res.note
          ? res.note
          : job.type === 'resize' && app.isMulti && app.isMulti()
            ? 'Pratinjau versi Shopee. Hasil akhir berisi 3 ukuran dalam satu ZIP.'
            : 'Pratinjau memakai foto pertama. Hasil asli mengikuti semua foto.';
      } catch (err) {
        if (token !== p.token) return;
        els.previewAfter.removeAttribute('src');
        els.previewMeta.textContent = '';
        els.previewStatus.textContent = (err && err.message) || 'Pratinjau belum bisa dibuat. Coba ubah pengaturan.';
        if (app.onPreviewDone) app.onPreviewDone();
        if (pvCtx && pvCtx.app === app && pvCtx.which === 'after') closePreviewLightbox();
      }
    }, 90);
  }

  function update(app) {
    updateCommon(app);
    if (app.extraUpdate) app.extraUpdate();
    if (app.els.preview) updatePreview(app);
  }

  async function runProcess(app) {
    const els = app.els;
    if (app.state.busy || !app.state.items.length) return;

    const check = checkBatch(app.state.items.length);
    if (!check.ok) {
      showQuotaNotice(app, check.message);
      showToast('Jatah gratis belum cukup untuk jumlah foto ini.');
      return;
    }

    const job = app.readJob();
    const problem = app.validate ? app.validate(job) : null;
    if (problem) {
      showNotice(app, problem);
      showToast(problem);
      return;
    }

    clearNotice(app);
    app.state.busy = true;
    revokeExport(app);
    clearResults(app);
    resetProgress(app);
    app.render();
    update(app);
    await nextFrame();

    if (job.type === 'watermark' && document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (_) { /* abaikan */ }
    }

    const items = app.state.items.slice();
    const total = items.length;
    const packageKind = app.readPackage();
    const now = stamp();
    let okCount = 0;

    try {
      if (app.combined) {
        // Convert Foto ke PDF: semua foto jadi satu PDF, urut sesuai daftar.
        try {
          const { makePdf } = await loadPdfModule();
          const blob = await makePdf(
            items.map((it) => it.file),
            (done, count) => {
              setProgress(
                app,
                done,
                count,
                done < count ? `Menyiapkan halaman ${done + 1} dari ${count}…` : `Menyusun PDF (${count} halaman)…`
              );
            }
          );
          const pdfName = `foto-ke-pdf-${now}.pdf`;
          if (packageKind === 'zip') {
            const { makeZip } = await loadZipModule();
            const zipBlob = await makeZip([{ name: pdfName, blob }]);
            app.state.exported = {
              kind: 'zip',
              name: `foto-ke-pdf-${now}.zip`,
              url: URL.createObjectURL(zipBlob),
              blob: zipBlob,
              count: total,
            };
          } else {
            const url = URL.createObjectURL(blob);
            app.state.exported = { kind: 'files', files: [{ name: pdfName, blob, url, weight: total }], count: total };
          }
          okCount = total;
          setProgress(app, total, total, `Selesai. PDF berisi ${total} halaman (${formatBytes(blob.size)}).`);
        } catch (err) {
          clearNotice(app);
          showNotice(app, (err && err.message) || 'PDF gagal dibuat. Coba lagi.');
          showToast((err && err.message) || 'PDF gagal dibuat. Coba lagi.');
        }
      } else if (app.multiMarkets && app.multiMarkets()) {
        // Ekspor multi-ukuran: tiap foto dibuat versi Shopee, Tokopedia, dan TikTok Shop.
        const markets = app.multiMarkets();
        const totalSteps = total * markets.length;
        const files = [];
        const successByItem = new Map();
        const errorByItem = new Map();
        let step = 0;
        for (const market of markets) {
          for (let i = 0; i < total; i++) {
            const item = items[i];
            item.status = 'processing';
            app.render();
            setProgress(app, step, totalSteps, `Memproses ${market.label} ${i + 1} dari ${total} foto… (${item.name})`);
            await nextFrame();
            try {
              const result = await processJob(
                { file: item.file, name: item.name },
                i,
                { type: 'resize', size: market.key, width: market.width, height: market.height, ratio: 'free', panX: job.panX, panY: job.panY }
              );
              files.push({ itemId: item.id, name: `${market.folder}/${result.name}`, blob: result.blob });
              URL.revokeObjectURL(result.url);
              successByItem.set(item.id, (successByItem.get(item.id) || 0) + 1);
            } catch (err) {
              if (!errorByItem.has(item.id)) errorByItem.set(item.id, (err && err.message) || 'Foto gagal diproses. Coba lagi.');
            }
            step += 1;
            setProgress(app, step, totalSteps, `Memproses ${step} dari ${totalSteps} langkah…`);
          }
        }
        for (const item of items) {
          const count = successByItem.get(item.id) || 0;
          if (count > 0) {
            item.status = 'done';
            item.error = null;
            item.result = { multi: true, count, width: item.width, height: item.height, size: 0, url: null, name: '', note: '' };
            okCount += 1;
          } else {
            item.status = 'error';
            item.error = errorByItem.get(item.id) || 'Foto gagal diproses. Coba lagi.';
          }
        }
        if (okCount > 0) {
          try {
            setProgress(app, totalSteps, totalSteps, 'Menyusun file ZIP multi-ukuran…');
            await nextFrame();
            const { makeZip } = await loadZipModule();
            const zipBlob = await makeZip(files.map((f) => ({ name: f.name, blob: f.blob })));
            app.state.exported = {
              kind: 'zip',
              name: `fostetik-multi-ukuran-${now}.zip`,
              url: URL.createObjectURL(zipBlob),
              blob: zipBlob,
              count: okCount,
            };
            setProgress(
              app,
              totalSteps,
              totalSteps,
              `Selesai. ${okCount} foto siap dalam ${files.length} file (3 ukuran).`
            );
          } catch (err) {
            clearNotice(app);
            showNotice(app, 'File ZIP gagal dibuat. Coba proses lagi.');
            showToast('File ZIP gagal dibuat. Coba lagi.');
          }
        } else {
          resetProgress(app);
          const firstError = (items.find((it) => it.error) || {}).error;
          if (firstError) {
            showNotice(app, firstError);
            showToast(firstError);
          }
        }
      } else {
        const files = [];
        for (let i = 0; i < total; i++) {
          const item = items[i];
          item.status = 'processing';
          app.render();
          setProgress(app, i, total, `Memproses ${i + 1} dari ${total} foto… (${item.name})`);
          await nextFrame();
          try {
            const result = await processJob(item, i, job);
            item.result = result;
            item.status = 'done';
            files.push({ itemId: item.id, name: result.name, blob: result.blob });
            okCount += 1;
          } catch (err) {
            item.status = 'error';
            item.error = (err && err.message) || 'Foto gagal diproses. Coba lagi.';
          }
          setProgress(app, i + 1, total, `Memproses ${i + 1} dari ${total} foto…`);
        }

        if (okCount > 0) {
          try {
            if (packageKind === 'zip') {
              setProgress(app, total, total, 'Menyusun file ZIP…');
              await nextFrame();
              const { makeZip } = await loadZipModule();
              const zipBlob = await makeZip(files.map((f) => ({ name: f.name, blob: f.blob })));
              app.state.exported = {
                kind: 'zip',
                name: `${app.baseName}-${now}.zip`,
                url: URL.createObjectURL(zipBlob),
                blob: zipBlob,
                count: okCount,
              };
            } else {
              app.state.exported = {
                kind: 'files',
                files: files.map((f) => ({ ...f, url: URL.createObjectURL(f.blob) })),
                count: okCount,
              };
            }
            setProgress(
              app,
              total,
              total,
              `Selesai. ${okCount} foto berhasil diproses${okCount < total ? `, ${total - okCount} gagal` : ''}.`
            );
          } catch (err) {
            clearNotice(app);
            showNotice(app, 'File ZIP gagal dibuat. Coba proses lagi.');
            showToast('File ZIP gagal dibuat. Coba lagi.');
          }
        } else {
          resetProgress(app);
          const firstError = (items.find((it) => it.error) || {}).error;
          if (firstError) {
            showNotice(app, firstError);
            showToast(firstError);
          }
        }
      }

    } finally {
      app.state.busy = false;
      app.render();
      update(app);
      if (app.state.exported) highlightDownload(app);
    }
  }

  // Hitung jatah yang akan dipakai bila hasil ini di-download (belum dikurangi).
  function pendingCharge(ex) {
    if (!ex) return 0;
    if (ex.kind === 'zip') return ex.billed ? 0 : ex.count || 0;
    if (!ex.files || !ex.files.length) return 0;
    if (!ex.billedIds) ex.billedIds = new Set();
    let n = 0;
    ex.files.forEach((f, index) => {
      const key = f.itemId != null ? `i${f.itemId}` : `x${index}`;
      if (ex.billedIds.has(key)) return;
      n += f.weight || 1;
    });
    return n;
  }

  // Jatah gratis baru dikurangi saat pengguna men-download hasil.
  function chargeExport(app, ex, onlyItemId) {
    if (!ex) return;
    if (ex.kind === 'zip') {
      if (ex.billed) return;
      ex.billed = true;
      if (ex.count > 0) consume(ex.count);
      return;
    }
    if (!ex.files || !ex.files.length) return;
    if (!ex.billedIds) ex.billedIds = new Set();
    let n = 0;
    ex.files.forEach((f, index) => {
      if (onlyItemId !== undefined && String(f.itemId) !== String(onlyItemId)) return;
      const key = f.itemId != null ? `i${f.itemId}` : `x${index}`;
      if (ex.billedIds.has(key)) return;
      ex.billedIds.add(key);
      n += f.weight || 1;
    });
    if (n > 0) consume(n);
  }

  async function downloadExport(app) {
    const ex = app.state.exported;
    if (!ex || app.state.busy) return;
    if (app.els.downloadBtn) app.els.downloadBtn.classList.remove('is-pulse');
    if (ex.kind === 'zip') {
      triggerDownload(ex.url, ex.name);
      chargeExport(app, ex);
      return;
    }
    for (const f of ex.files) {
      triggerDownload(f.url, f.name);
      await new Promise((resolve) => setTimeout(resolve, 260));
    }
    chargeExport(app, ex);
  }

  function downloadOne(app, item) {
    if (!item.result || !item.result.url || app.state.busy) return;
    if (app.els.downloadBtn) app.els.downloadBtn.classList.remove('is-pulse');
    triggerDownload(item.result.url, item.result.name);
    chargeExport(app, app.state.exported, item.id);
  }

  function readPackage(prefix) {
    const input = $(`input[name="${prefix}Package"]:checked`);
    return input ? input.value : 'zip';
  }

  function rangeFill(input) {
    if (!input) return;
    const min = Number(input.min) || 0;
    const max = Number(input.max) || 100;
    const val = Number(input.value) || 0;
    input.style.setProperty('--fill', `${max > min ? ((val - min) / (max - min)) * 100 : 0}%`);
  }

  /* ================= Aplikasi: Kompresi & Ubah Format ================= */

  function createCompress() {
    const els = appEls('cmp');
    const app = {
      route: '/compress-format',
      baseName: 'kompresi',
      processLabel: 'Proses Sekarang',
      els,
      state: { items: [], busy: false, exported: null },
      render: () => renderGrid(app),
      update: () => update(app),
      readPackage: () => readPackage('cmp'),
      readJob: () => {
        const formatInput = $('input[name="cmpFormat"]:checked');
        const format = formatInput ? formatInput.value : 'jpg';
        return {
          type: 'compress',
          format,
          quality: clampInt(els.quality.value, 30, 85, 85) / 100,
          maxBytes: Math.max(0, Math.round(Number(els.target.value) || 0)),
        };
      },
      validate: (job) => {
        if (job.format === 'png' || job.format === 'jpg' || job.format === 'webp') return null;
        return 'Pilih format hasil JPG, WebP, atau PNG.';
      },
      extraUpdate: () => {
        const job = app.readJob();
        const png = job.format === 'png';
        els.quality.disabled = app.state.busy || png;
        els.qualityNum.disabled = app.state.busy || png;
        els.target.disabled = app.state.busy || png;
        els.qualityHint.textContent = png
          ? 'PNG tidak menggunakan slider kualitas. Ukuran file PNG mengikuti isi fotonya.'
          : 'Berlaku untuk JPG dan WebP. Angka lebih kecil membuat file lebih ringan.';
        els.targetHint.textContent = png
          ? 'Target ukuran tidak berlaku untuk PNG. Pilih JPG atau WebP untuk memakai target.'
          : job.maxBytes > 0
            ? 'Kualitas JPG/WebP diturunkan otomatis sampai file di bawah target.'
            : 'Pilih target bila ingin file otomatis di bawah ukuran tertentu. Berlaku untuk JPG dan WebP.';
      },
    };
    app.els.quality = $('#cmpQuality');
    app.els.qualityNum = $('#cmpQualityNum');
    app.els.qualityValue = $('#cmpQualityValue');
    app.els.qualityHint = $('#cmpQualityHint');
    app.els.target = $('#cmpTarget');
    app.els.targetHint = $('#cmpTargetHint');

    const saveSettings = () =>
      savePrefs('compress', {
        quality: clampInt(app.els.quality.value, 30, 85, 85),
        format: (($('input[name="cmpFormat"]:checked') || {}).value) || 'jpg',
        target: app.els.target.value,
        package: readPackage('cmp'),
      });

    const saved = loadPrefs('compress');
    if (saved) {
      if (saved.quality !== undefined) {
        const q = clampInt(saved.quality, 30, 85, 85);
        app.els.quality.value = String(q);
        app.els.qualityNum.value = String(q);
        app.els.qualityValue.textContent = `${q}%`;
        rangeFill(app.els.quality);
      }
      const fmt = saved.format && $(`input[name="cmpFormat"][value="${saved.format}"]`);
      if (fmt) fmt.checked = true;
      if (saved.target && $(`#cmpTarget option[value="${saved.target}"]`)) app.els.target.value = saved.target;
      const pkg = saved.package && $(`input[name="cmpPackage"][value="${saved.package}"]`);
      if (pkg) pkg.checked = true;
    }

    const syncQuality = (source) => {
      let val = clampInt(source === 'num' ? app.els.qualityNum.value : app.els.quality.value, 30, 85, 85);
      app.els.quality.value = String(val);
      app.els.qualityNum.value = String(val);
      app.els.qualityValue.textContent = `${val}%`;
      rangeFill(app.els.quality);
      saveSettings();
      invalidate(app);
      app.render();
      update(app);
    };
    app.els.quality.addEventListener('input', () => syncQuality('range'));
    app.els.qualityNum.addEventListener('input', () => {
      const raw = app.els.qualityNum.value;
      if (raw === '') return;
      syncQuality('num');
    });
    app.els.qualityNum.addEventListener('change', () => syncQuality('num'));

    els.settings.addEventListener('change', (e) => {
      if (e.target === app.els.quality || e.target === app.els.qualityNum) return;
      saveSettings();
      invalidate(app);
      app.render();
      update(app);
    });
    els.grid.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn || btn.disabled) return;
      const card = btn.closest('.photo-card');
      const item = card && app.state.items.find((it) => String(it.id) === card.dataset.id);
      if (!item) return;
      if (btn.dataset.action === 'del') removeItem(app, item.id);
      else if (btn.dataset.action === 'dl') downloadOne(app, item);
    });
    attachUpload(app);
    return app;
  }

  /* ================= Aplikasi: Resize & Crop ================= */

  function createResize() {
    const els = appEls('rsz');
    const app = {
      route: '/resize-crop',
      baseName: 'resize',
      processLabel: 'Proses Sekarang',
      els,
      state: { items: [], busy: false, exported: null, panX: 0.5, panY: 0.5 },
      render: () => renderGrid(app),
      update: () => update(app),
      readPackage: () => readPackage('rsz'),
      readJob: () => {
        const shape = els.shape && els.shape.value === 'circle' ? 'circle' : 'square';
        let ratio = els.ratio.value || 'free';
        if (shape === 'circle') ratio = '1:1';
        else if (ratio === 'custom') {
          const w = clampInt(els.ratioW.value, 1, 1000, 0);
          const h = clampInt(els.ratioH.value, 1, 1000, 0);
          ratio = w && h ? `${w}:${h}` : 'custom';
        }
        return {
          type: 'resize',
          size: 'original',
          ratio,
          shape,
          panX: app.state.panX,
          panY: app.state.panY,
        };
      },
      validate: (job) => {
        if (app.isMulti && app.isMulti()) return null;
        if (els.ratio.value === 'custom' && job.shape !== 'circle') {
          const w = clampInt(els.ratioW.value, 1, 1000, 0);
          const h = clampInt(els.ratioH.value, 1, 1000, 0);
          if (!w || !h) return 'Isi angka rasio antara 1 sampai 1000 ya. Contoh: 5 dan 7 untuk rasio 5 : 7.';
          const dup = existingRatioKey(w, h);
          if (dup) return `Rasio ${w} : ${h} sama dengan ${dup} yang sudah ada di pilihan. Pilih ${dup} di daftar rasio.`;
        }
        return null;
      },
      readyHint: (job) => {
        if (app.isMulti && app.isMulti()) {
          return 'Klik Proses Sekarang untuk membuat versi Shopee, Tokopedia, dan TikTok Shop dalam satu ZIP.';
        }
        if (job.ratio === 'free') {
          return 'Klik Proses Sekarang untuk menyalin foto dengan ukuran asli.';
        }
        return `Klik Proses Sekarang untuk memotong foto dengan rasio ${job.ratio.replace(':', ' : ')}.`;
      },
      extraUpdate: () => {
        const job = app.readJob();
        const multi = els.multi.checked;
        const circle = job.shape === 'circle';
        const customRatio = !circle && els.ratio.value === 'custom';
        els.ratioCustomRow.hidden = !customRatio;
        for (const input of els.packageInputs) input.disabled = app.state.busy || multi;
        els.ratio.disabled = app.state.busy || circle;
        for (const input of [els.ratioW, els.ratioH]) input.disabled = app.state.busy || circle;
        els.shapeHint.textContent = circle
          ? 'Foto dipotong bulat dan selalu 1:1. Hasil disimpan sebagai PNG agar sudut transparan.'
          : 'Pilih Bulat untuk foto profil toko dengan sudut transparan.';
        els.packageHint.textContent = multi
          ? 'Multi-ukuran selalu dikemas dalam satu ZIP dengan folder terpisah.'
          : 'ZIP membungkus semua hasil jadi satu file. File satuan di-download satu per satu.';
        els.ratioHint.textContent = customRatio
          ? 'Isi angka lebar dan tinggi, misalnya 5 dan 7 untuk rasio 5 : 7. Ukuran hasil mengikuti foto asli.'
          : 'Foto dipotong dengan rasio ini dan ukurannya mengikuti foto asli. Posisi potongan bisa digeser di pratinjau.';
        if (els.panBtns) {
          for (const btn of els.panBtns) {
            const [px, py] = btn.dataset.pan.split(',').map(Number);
            const active = Math.abs(app.state.panX - px) < 0.02 && Math.abs(app.state.panY - py) < 0.02;
            btn.disabled = app.state.busy;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
          }
        }
      },
    };
    app.els.ratio = $('#rszRatio');
    app.els.ratioW = $('#rszRatioW');
    app.els.ratioH = $('#rszRatioH');
    app.els.ratioCustomRow = $('#rszRatioCustomRow');
    app.els.ratioHint = $('#rszRatioHint');
    app.els.shape = $('#rszShape');
    app.els.shapeHint = $('#rszShapeHint');
    app.els.panBtns = $$('#rszPanButtons [data-pan]');
    app.els.previewZoom = $('#rszPreviewZoom');
    app.els.previewZoomValue = $('#rszPreviewZoomValue');
    app.els.multi = $('#rszMulti');
    app.els.packageHint = $('#rszPackageHint');
    app.els.packageInputs = $$('input[name="rszPackage"]', els.settings);
    app.isMulti = () => els.multi.checked;
    app.getPreviewJob = () => {
      const job = app.readJob();
      if (app.isMulti()) {
        return { type: 'resize', size: 'shopee', width: 1024, height: 1024, ratio: 'free', panX: job.panX, panY: job.panY };
      }
      return job;
    };
    app.multiMarkets = () =>
      app.isMulti()
        ? [
            { key: 'shopee', folder: 'shopee', label: 'Shopee', width: 1024, height: 1024 },
            { key: 'tokopedia', folder: 'tokopedia', label: 'Tokopedia', width: 1000, height: 1000 },
            { key: 'tiktok-shop', folder: 'tiktok-shop', label: 'TikTok Shop', width: 1080, height: 1080 },
          ]
        : null;

    const saveSettings = () =>
      savePrefs('resize', {
        ratio: els.ratio.value,
        ratioW: els.ratioW.value,
        ratioH: els.ratioH.value,
        shape: els.shape.value,
        package: readPackage('rsz'),
        multi: els.multi.checked,
        zoom: els.previewZoom ? els.previewZoom.value : '1',
      });

    const saved = loadPrefs('resize');
    if (saved) {
      if (['free', ...Object.keys(RATIOS), 'custom'].includes(saved.ratio)) els.ratio.value = saved.ratio;
      if (saved.ratioW) els.ratioW.value = saved.ratioW;
      if (saved.ratioH) els.ratioH.value = saved.ratioH;
      if (saved.shape === 'circle' || saved.shape === 'square') els.shape.value = saved.shape;
      const pkg = saved.package && $(`input[name="rszPackage"][value="${saved.package}"]`);
      if (pkg) pkg.checked = true;
      els.multi.checked = Boolean(saved.multi);
      if (saved.zoom && els.previewZoom) els.previewZoom.value = saved.zoom;
    }

    els.settings.addEventListener('change', (e) => {
      if (e.target === app.els.shape && els.shape.value === 'circle') {
        els.ratio.value = '1:1';
      }
      saveSettings();
      invalidate(app);
      app.render();
      update(app);
    });
    els.settings.addEventListener('input', (e) => {
      if (e.target === app.els.ratioW || e.target === app.els.ratioH) {
        saveSettings();
        invalidate(app);
        app.render();
        update(app);
      }
    });
    els.grid.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn || btn.disabled) return;
      const card = btn.closest('.photo-card');
      const item = card && app.state.items.find((it) => String(it.id) === card.dataset.id);
      if (!item) return;
      if (btn.dataset.action === 'del') removeItem(app, item.id);
      else if (btn.dataset.action === 'dl') downloadOne(app, item);
    });

    /* ===== Geser foto di pratinjau untuk mengatur posisi potongan ===== */
    let panDrag = null;
    let suppressPreviewClick = false;
    // Tiruan pratinjau langsung saat menggeser: foto asli dipotong dengan CSS
    // (object-fit: cover + object-position) supaya ikut bergerak tanpa menunggu proses ulang.
    let panOverlay = null;
    const clearPanOverlay = () => {
      if (!panOverlay) return;
      const host = panOverlay.parentElement;
      panOverlay.remove();
      panOverlay = null;
      if (host) host.classList.remove('is-panning');
    };
    const ensurePanOverlay = () => {
      const first = app.state.items[0];
      const btn = els.preview && els.preview.querySelector('.preview-frame__btn[data-preview-which="after"]');
      if (!first || !btn || !els.previewAfter) return null;
      const rect = btn.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      if (!panOverlay || panOverlay.parentElement !== btn) {
        clearPanOverlay();
        panOverlay = document.createElement('img');
        panOverlay.className = 'preview-pan-live';
        panOverlay.alt = '';
        panOverlay.src = first.origUrl;
        btn.appendChild(panOverlay);
        btn.classList.add('is-panning');
        const r = first.width && first.height ? first.width / first.height : 4 / 3;
        const frame = 4 / 3;
        const w = r > frame ? rect.width : rect.height * r;
        const h = r > frame ? rect.width / r : rect.height;
        panOverlay.style.width = `${w}px`;
        panOverlay.style.height = `${h}px`;
        panOverlay.style.left = `${(rect.width - w) / 2}px`;
        panOverlay.style.top = `${(rect.height - h) / 2}px`;
      }
      return panOverlay;
    };
    const syncPanOverlay = () => {
      const overlay = ensurePanOverlay();
      if (overlay) overlay.style.objectPosition = `${app.state.panX * 100}% ${app.state.panY * 100}%`;
    };
    app.onPreviewDone = clearPanOverlay;
    const onPanDown = (e) => {
      if (app.state.busy) return;
      const btn = e.target.closest ? e.target.closest('.preview-frame__btn') : null;
      if (!btn || !els.preview.contains(btn)) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      panDrag = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        panX: app.state.panX,
        panY: app.state.panY,
        moved: false,
        btn,
      };
    };
    const onPanMove = (e) => {
      if (!panDrag || e.pointerId !== panDrag.pointerId) return;
      const dx = e.clientX - panDrag.startX;
      const dy = e.clientY - panDrag.startY;
      if (!panDrag.moved && Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (!panDrag.moved) {
        panDrag.moved = true;
        document.body.classList.add('rsz-panning');
        invalidate(app);
        syncPanOverlay();
      }
      e.preventDefault();
      const rect = panDrag.btn.getBoundingClientRect();
      const w = Math.max(40, rect.width);
      const h = Math.max(40, rect.height);
      // Geser foto ke kiri = lihat bagian kanan foto, dan sebaliknya.
      app.state.panX = Math.min(1, Math.max(0, panDrag.panX - dx / w));
      app.state.panY = Math.min(1, Math.max(0, panDrag.panY - dy / h));
      const overlay = panOverlay;
      if (overlay) overlay.style.objectPosition = `${app.state.panX * 100}% ${app.state.panY * 100}%`;
    };
    const onPanEnd = (e) => {
      if (!panDrag || e.pointerId !== panDrag.pointerId) return;
      const d = panDrag;
      panDrag = null;
      document.body.classList.remove('rsz-panning');
      if (d.moved) {
        suppressPreviewClick = true;
        setTimeout(() => { suppressPreviewClick = false; }, 120);
        syncPanOverlay();
        update(app);
      }
    };
    if (els.preview) {
      els.preview.addEventListener('pointerdown', onPanDown);
      els.preview.addEventListener('click', (e) => {
        if (!suppressPreviewClick) return;
        suppressPreviewClick = false;
        e.stopPropagation();
        e.preventDefault();
      }, true);
    }
    window.addEventListener('pointermove', onPanMove, { passive: false });
    window.addEventListener('pointerup', onPanEnd);
    window.addEventListener('pointercancel', onPanEnd);
    const rszPanButtons = $('#rszPanButtons');
    if (rszPanButtons) {
      rszPanButtons.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-pan]');
        if (!btn || btn.disabled || app.state.busy) return;
        const [px, py] = btn.dataset.pan.split(',').map(Number);
        app.state.panX = px;
        app.state.panY = py;
        clearPanOverlay();
        invalidate(app);
        app.render();
        update(app);
      });
    }

    /* ===== Perbesar pratinjau (zoom) ===== */
    const applyPreviewZoom = () => {
      const input = app.els.previewZoom;
      if (!input || !els.preview) return;
      const z = Number(input.value) || 1;
      els.preview.style.setProperty('--preview-zoom', String(z));
      if (app.els.previewZoomValue) app.els.previewZoomValue.textContent = `${Math.round(z * 100)}%`;
    };
    applyPreviewZoom();
    if (app.els.previewZoom) {
      app.els.previewZoom.addEventListener('input', () => {
        applyPreviewZoom();
        saveSettings();
      });
    }

    attachUpload(app);
    return app;
  }

  /* ================= Aplikasi: Watermark Custom ================= */

  function createWatermark() {
    const els = appEls('wat');
    const app = {
      route: '/watermark',
      baseName: 'watermark',
      processLabel: 'Proses Sekarang',
      els,
      state: { items: [], busy: false, exported: null, logo: null },
      render: () => renderGrid(app),
      update: () => update(app),
      readPackage: () => readPackage('wat'),
      readJob: () => {
        const textPos = ($('input[name="watTextPos"]:checked') || {}).value || 'br';
        const logoPos = ($('input[name="watLogoPos"]:checked') || {}).value || 'br';
        return {
          type: 'watermark',
          wmTextOn: els.textOn.checked,
          wmText: els.text.value,
          wmColor: els.color.value,
          wmTextPos: textPos,
          wmTextSize: Number(els.textSize.value),
          wmTextOpacity: Number(els.textOpacity.value) / 100,
          wmLogoOn: els.logoOn.checked,
          logo: app.state.logo,
          wmLogoPos: logoPos,
          wmLogoSize: Number(els.logoSize.value),
          wmLogoOpacity: Number(els.logoOpacity.value) / 100,
        };
      },
      validate: (job) => {
        if (!job.wmTextOn && !job.wmLogoOn) return 'Aktifkan watermark tulisan atau watermark logo terlebih dahulu.';
        if (job.wmTextOn && !String(job.wmText || '').trim()) return 'Isi teks watermark terlebih dahulu.';
        if (job.wmLogoOn && !job.logo) return 'Upload logo watermark terlebih dahulu.';
        return null;
      },
      isBlocked: (job) => {
        if (!job || app.state.busy) return false;
        if (!job.wmTextOn && !job.wmLogoOn) return true;
        if (job.wmTextOn && !String(job.wmText || '').trim()) return true;
        if (job.wmLogoOn && !job.logo) return true;
        return false;
      },
      blockedHint: (job) => {
        if (!job) return '';
        if (!job.wmTextOn && !job.wmLogoOn) return 'Aktifkan watermark tulisan atau watermark logo terlebih dahulu.';
        if (job.wmTextOn && !String(job.wmText || '').trim()) return 'Isi teks watermark terlebih dahulu.';
        if (job.wmLogoOn && !job.logo) return 'Upload logo watermark terlebih dahulu.';
        return '';
      },
      extraUpdate: () => {
        const job = app.readJob();
        els.textFields.hidden = !job.wmTextOn;
        els.text.disabled = !job.wmTextOn || app.state.busy;
        els.color.disabled = !job.wmTextOn || app.state.busy;
        els.textOptions.hidden = !job.wmTextOn;
        els.logoFields.hidden = !job.wmLogoOn;
        els.logoOptions.hidden = !job.wmLogoOn;
        els.textSizeValue.textContent = `${els.textSize.value}%`;
        els.textOpacityValue.textContent = `${els.textOpacity.value}%`;
        els.logoSizeValue.textContent = `${els.logoSize.value}%`;
        els.logoOpacityValue.textContent = `${els.logoOpacity.value}%`;
        for (const input of [els.textSize, els.textOpacity, els.logoSize, els.logoOpacity]) rangeFill(input);
      },
    };
    app.els.textOn = $('#watTextOn');
    app.els.textFields = $('#watTextFields');
    app.els.textOptions = $('#watTextOptions');
    app.els.text = $('#watText');
    app.els.color = $('#watColor');
    app.els.textSize = $('#watTextSize');
    app.els.textSizeValue = $('#watTextSizeValue');
    app.els.textOpacity = $('#watTextOpacity');
    app.els.textOpacityValue = $('#watTextOpacityValue');
    app.els.logoOn = $('#watLogoOn');
    app.els.logoFields = $('#watLogoFields');
    app.els.logoOptions = $('#watLogoOptions');
    app.els.logoBtn = $('#watLogoBtn');
    app.els.logoInput = $('#watLogoInput');
    app.els.logoPreview = $('#watLogoPreview');
    app.els.logoSize = $('#watLogoSize');
    app.els.logoSizeValue = $('#watLogoSizeValue');
    app.els.logoOpacity = $('#watLogoOpacity');
    app.els.logoOpacityValue = $('#watLogoOpacityValue');

    // Tab Tulisan / Logo agar panel watermark tidak terlalu panjang.
    const wmTabButtons = $$('[data-wm-tab]', els.settings);
    const wmPanels = $$('[data-wm-panel]', els.settings);
    const setWmTab = (tab) => {
      els.settings.dataset.wmTab = tab;
      for (const btn of wmTabButtons) {
        const on = btn.dataset.wmTab === tab;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
        btn.tabIndex = on ? 0 : -1;
      }
      for (const panel of wmPanels) panel.hidden = panel.dataset.wmPanel !== tab;
    };
    for (const btn of wmTabButtons) {
      btn.addEventListener('click', () => setWmTab(btn.dataset.wmTab));
      btn.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const next = btn.dataset.wmTab === 'text' ? 'logo' : 'text';
        setWmTab(next);
        const target = wmTabButtons.find((b) => b.dataset.wmTab === next);
        if (target) target.focus();
      });
    }
    setWmTab('text');

    const saveSettings = () =>
      savePrefs('watermark', {
        textOn: app.els.textOn.checked,
        text: app.els.text.value,
        color: app.els.color.value,
        textPos: (($('input[name="watTextPos"]:checked') || {}).value) || 'br',
        textSize: app.els.textSize.value,
        textOpacity: app.els.textOpacity.value,
        logoOn: app.els.logoOn.checked,
        logoPos: (($('input[name="watLogoPos"]:checked') || {}).value) || 'br',
        logoSize: app.els.logoSize.value,
        logoOpacity: app.els.logoOpacity.value,
        package: readPackage('wat'),
        logoData: app.state.logoData || null,
        logoName: app.state.logoName || '',
      });

    const saved = loadPrefs('watermark');
    if (saved) {
      if (typeof saved.textOn === 'boolean') app.els.textOn.checked = saved.textOn;
      if (typeof saved.text === 'string') app.els.text.value = saved.text;
      if (/^#[0-9a-f]{6}$/i.test(saved.color || '')) app.els.color.value = saved.color;
      const tp = saved.textPos && $(`input[name="watTextPos"][value="${saved.textPos}"]`);
      if (tp) tp.checked = true;
      if (saved.textSize) app.els.textSize.value = saved.textSize;
      if (saved.textOpacity) app.els.textOpacity.value = saved.textOpacity;
      if (typeof saved.logoOn === 'boolean') app.els.logoOn.checked = saved.logoOn;
      const lp = saved.logoPos && $(`input[name="watLogoPos"][value="${saved.logoPos}"]`);
      if (lp) lp.checked = true;
      if (saved.logoSize) app.els.logoSize.value = saved.logoSize;
      if (saved.logoOpacity) app.els.logoOpacity.value = saved.logoOpacity;
      const pkg = saved.package && $(`input[name="watPackage"][value="${saved.package}"]`);
      if (pkg) pkg.checked = true;
      if (saved.logoData && /^data:image\//.test(saved.logoData)) {
        const img = new Image();
        img.onload = () => {
          app.state.logo = { img, w: img.naturalWidth, h: img.naturalHeight, url: saved.logoData, name: saved.logoName || 'logo' };
          app.state.logoData = saved.logoData;
          app.state.logoName = saved.logoName || 'logo';
          const previewImg = $('img', app.els.logoPreview);
          const previewName = $('span', app.els.logoPreview);
          if (previewImg) previewImg.src = saved.logoData;
          if (previewName) previewName.textContent = app.state.logoName;
          app.els.logoPreview.hidden = false;
          app.els.logoBtn.textContent = 'Ganti Logo';
          if (!app.state.busy) update(app);
        };
        img.src = saved.logoData;
      }
    }

    if (!app.els.textOn.checked && app.els.logoOn.checked) setWmTab('logo');

    const sync = () => {
      saveSettings();
      invalidate(app);
      app.render();
      update(app);
    };

    // Kecilkan logo ke data URL agar tersimpan di perangkat dan ikut masuk preset.
    const logoToDataUrl = (srcImg) => {
      const max = 512;
      const iw = srcImg.naturalWidth || 1;
      const ih = srcImg.naturalHeight || 1;
      const scale = Math.min(1, max / Math.max(iw, ih));
      const w = Math.max(1, Math.round(iw * scale));
      const h = Math.max(1, Math.round(ih * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(srcImg, 0, 0, w, h);
      let data = '';
      try { data = canvas.toDataURL('image/webp', 0.9); } catch (_) { /* abaikan */ }
      if (!data || !/^data:image\/webp/i.test(data)) {
        try { data = canvas.toDataURL('image/png'); } catch (_) { return null; }
      }
      return data && data.length <= 700000 ? data : null;
    };

    /* ===== Preset watermark tersimpan ===== */
    const PRESET_KEY = 'watermark-presets';
    const presetRaw = loadPrefs(PRESET_KEY);
    let presets = presetRaw && Array.isArray(presetRaw.list)
      ? presetRaw.list.filter((p) => p && typeof p === 'object' && typeof p.name === 'string')
      : [];
    const presetSelect = $('#watPreset');
    const presetSaveBtn = $('#watPresetSave');
    const presetDeleteBtn = $('#watPresetDelete');

    const renderPresetOptions = (selected) => {
      presetSelect.innerHTML =
        '<option value="">— Pilih preset —</option>' +
        presets.map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join('');
      const idx = presets.findIndex((p) => p.name === selected);
      presetSelect.value = idx >= 0 ? String(idx) : '';
      presetDeleteBtn.disabled = !presetSelect.value;
    };

    const watermarkSnapshot = (name) => ({
      name,
      textOn: app.els.textOn.checked,
      text: app.els.text.value,
      color: app.els.color.value,
      textPos: (($('input[name="watTextPos"]:checked') || {}).value) || 'br',
      textSize: app.els.textSize.value,
      textOpacity: app.els.textOpacity.value,
      logoOn: app.els.logoOn.checked,
      logoPos: (($('input[name="watLogoPos"]:checked') || {}).value) || 'br',
      logoSize: app.els.logoSize.value,
      logoOpacity: app.els.logoOpacity.value,
      logoData: app.state.logoData || null,
      logoName: app.state.logoName || '',
    });

    const showLogoPreview = (url, name) => {
      const previewImg = $('img', els.logoPreview);
      const previewName = $('span', els.logoPreview);
      if (previewImg) previewImg.src = url;
      if (previewName) previewName.textContent = name;
      els.logoPreview.hidden = false;
      els.logoBtn.textContent = 'Ganti Logo';
    };

    const applyPreset = (p) => {
      if (!p) return;
      app.els.textOn.checked = Boolean(p.textOn);
      if (typeof p.text === 'string') app.els.text.value = p.text;
      if (/^#[0-9a-f]{6}$/i.test(p.color || '')) app.els.color.value = p.color;
      const tp = p.textPos && $(`input[name="watTextPos"][value="${p.textPos}"]`);
      if (tp) tp.checked = true;
      if (p.textSize) app.els.textSize.value = p.textSize;
      if (p.textOpacity) app.els.textOpacity.value = p.textOpacity;
      app.els.logoOn.checked = Boolean(p.logoOn);
      const lp = p.logoPos && $(`input[name="watLogoPos"][value="${p.logoPos}"]`);
      if (lp) lp.checked = true;
      if (p.logoSize) app.els.logoSize.value = p.logoSize;
      if (p.logoOpacity) app.els.logoOpacity.value = p.logoOpacity;
      if (p.logoData && /^data:image\//i.test(p.logoData)) {
        const img = new Image();
        img.onload = () => {
          if (app.state.logo && /^blob:/.test(app.state.logo.url || '')) URL.revokeObjectURL(app.state.logo.url);
          const logoName = p.logoName || 'logo';
          app.state.logo = { img, w: img.naturalWidth, h: img.naturalHeight, url: p.logoData, name: logoName };
          app.state.logoData = p.logoData;
          app.state.logoName = logoName;
          showLogoPreview(p.logoData, logoName);
          clearNotice(app);
          sync();
        };
        img.src = p.logoData;
      } else {
        clearNotice(app);
        sync();
      }
    };

    renderPresetOptions('');
    presetSelect.addEventListener('change', () => {
      presetDeleteBtn.disabled = !presetSelect.value;
      if (presetSelect.value === '') return;
      const p = presets[Number(presetSelect.value)];
      if (p) {
        applyPreset(p);
        showToast(`Preset "${p.name}" digunakan.`);
      }
    });
    presetSaveBtn.addEventListener('click', () => {
      if (app.state.busy) return;
      const job = app.readJob();
      const problem = app.validate(job);
      if (problem) {
        showToast(problem);
        return;
      }
      const def = String(app.els.text.value || '').trim().slice(0, 30) || 'Watermark';
      const raw = window.prompt('Nama preset watermark:', def);
      if (raw === null) return;
      const name = String(raw).trim().slice(0, 40) || def;
      const snap = watermarkSnapshot(name);
      const idx = presets.findIndex((p) => String(p.name).toLowerCase() === name.toLowerCase());
      if (idx >= 0) {
        presets[idx] = snap;
      } else {
        if (presets.length >= 8) {
          showToast('Maksimal 8 preset tersimpan. Hapus salah satu terlebih dahulu.');
          return;
        }
        presets.push(snap);
      }
      savePrefs(PRESET_KEY, { list: presets });
      renderPresetOptions(name);
      showToast(`Preset "${name}" tersimpan.`);
    });
    presetDeleteBtn.addEventListener('click', () => {
      if (app.state.busy || presetSelect.value === '') return;
      const i = Number(presetSelect.value);
      const p = presets[i];
      if (!p) return;
      if (!window.confirm(`Hapus preset "${p.name}"?`)) return;
      presets.splice(i, 1);
      savePrefs(PRESET_KEY, { list: presets });
      renderPresetOptions('');
      showToast('Preset dihapus.');
    });

    els.settings.addEventListener('change', (e) => {
      if (e.target === app.els.logoInput || e.target === presetSelect) return;
      sync();
    });
    els.settings.addEventListener('input', (e) => {
      if (e.target === app.els.logoInput) return;
      sync();
    });

    els.logoBtn.addEventListener('click', () => {
      if (app.state.busy) return;
      els.logoInput.click();
    });
    els.logoInput.addEventListener('change', () => {
      const file = els.logoInput.files && els.logoInput.files[0];
      els.logoInput.value = '';
      if (!file) return;
      if (!photoInfo(file)) {
        showNotice(app, 'File logo harus berupa gambar JPG, PNG, atau WebP. Coba pilih file lain.');
        showToast('File logo harus berupa gambar.');
        return;
      }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        if (app.state.logo && /^blob:/.test(app.state.logo.url || '')) URL.revokeObjectURL(app.state.logo.url);
        app.state.logo = { img, w: img.naturalWidth, h: img.naturalHeight, url, name: file.name };
        // Simpan logo kecil sebagai data URL agar ikut tersimpan dan bisa masuk preset.
        app.state.logoData = logoToDataUrl(img);
        app.state.logoName = file.name;
        showLogoPreview(url, file.name);
        els.logoOn.checked = true;
        clearNotice(app);
        sync();
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        showNotice(app, 'Logo tidak bisa dibaca. Coba pilih file logo lain.');
        showToast('Logo tidak bisa dibaca.');
      };
      img.src = url;
    });

    els.grid.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn || btn.disabled) return;
      const card = btn.closest('.photo-card');
      const item = card && app.state.items.find((it) => String(it.id) === card.dataset.id);
      if (!item) return;
      if (btn.dataset.action === 'del') removeItem(app, item.id);
      else if (btn.dataset.action === 'dl') downloadOne(app, item);
    });
    attachUpload(app);
    return app;
  }

  /* ================= Aplikasi: Convert Foto ke PDF ================= */

  function createPdf() {
    const els = appEls('pdf');
    const app = {
      route: '/pdf-converter',
      baseName: 'foto-ke-pdf',
      processLabel: 'Buat PDF',
      combined: true,
      els,
      state: { items: [], busy: false, exported: null, drag: null },
      render: () => renderPdfList(app),
      update: () => update(app),
      readPackage: () => readPackage('pdf'),
      readJob: () => ({ type: 'pdf' }),
      readyHint: () => 'Urutan foto bisa diubah lewat tombol naik, turun, atau geser. Setiap foto jadi satu halaman A4; foto lebar otomatis lanskap.',
      extraUpdate: () => {},
    };

    const savedPdf = loadPrefs('pdf');
    if (savedPdf && savedPdf.package) {
      const pkg = $(`input[name="pdfPackage"][value="${savedPdf.package}"]`);
      if (pkg) pkg.checked = true;
    }

    els.settings.addEventListener('change', () => {
      savePrefs('pdf', { package: readPackage('pdf') });
      invalidate(app);
      app.render();
      update(app);
    });

    const findItem = (id) => app.state.items.find((it) => String(it.id) === String(id));
    const revokePdfResult = () => {
      revokeExport(app);
      resetProgress(app);
    };
    const moveItem = (id, delta) => {
      if (app.state.busy) return;
      const idx = app.state.items.findIndex((it) => String(it.id) === String(id));
      const target = idx + delta;
      if (idx === -1 || target < 0 || target >= app.state.items.length) return;
      [app.state.items[idx], app.state.items[target]] = [app.state.items[target], app.state.items[idx]];
      revokePdfResult();
      app.render();
      update(app);
    };

    els.list.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn || btn.disabled) return;
      const row = btn.closest('.rn-item');
      if (!row) return;
      const id = row.dataset.id;
      if (btn.dataset.action === 'up') moveItem(id, -1);
      else if (btn.dataset.action === 'down') moveItem(id, 1);
      else if (btn.dataset.action === 'del') removeItem(app, id);
    });

    // Urutan bisa digeser dengan jari atau mouse lewat pegangan.
    els.list.addEventListener('pointerdown', (e) => {
      if (app.state.busy) return;
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      const handle = e.target.closest ? e.target.closest('.rn-item__handle') : null;
      if (!handle || !els.list.contains(handle)) return;
      const item = handle.closest('.rn-item');
      if (!item) return;
      e.preventDefault();
      app.state.drag = { pointerId: e.pointerId, handle, item, id: item.dataset.id };
      try { handle.setPointerCapture(e.pointerId); } catch (_) { /* abaikan */ }
      item.classList.add('is-dragging');
      document.body.classList.add('rn-dragging');
    });
    window.addEventListener('pointermove', (e) => {
      const d = app.state.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      e.preventDefault();
      const edge = 90;
      if (e.clientY < edge) window.scrollBy(0, -14);
      else if (e.clientY > window.innerHeight - edge) window.scrollBy(0, 14);
      const siblings = $$('.rn-item', els.list).filter((node) => node !== d.item);
      let ref = null;
      for (const node of siblings) {
        const rect = node.getBoundingClientRect();
        if (e.clientY < rect.top + rect.height / 2) {
          ref = node;
          break;
        }
      }
      if (d.item.nextElementSibling !== ref) els.list.insertBefore(d.item, ref);
    }, { passive: false });
    const endDrag = (e) => {
      const d = app.state.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      app.state.drag = null;
      try { d.handle.releasePointerCapture(e.pointerId); } catch (_) { /* abaikan */ }
      d.item.classList.remove('is-dragging');
      document.body.classList.remove('rn-dragging');
      const ids = $$('.rn-item', els.list).map((node) => node.dataset.id);
      const map = new Map(app.state.items.map((it) => [String(it.id), it]));
      const next = ids.map((id) => map.get(id)).filter(Boolean);
      if (next.length === app.state.items.length) {
        const changed = next.some((it, i) => it !== app.state.items[i]);
        if (changed) {
          app.state.items = next;
          revokeExport(app);
          resetProgress(app);
        }
      }
      app.render();
      update(app);
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    attachUpload(app);
    return app;
  }

  /* ================= Mulai ================= */

  const apps = [createCompress(), createResize(), createWatermark(), createPdf()];

  for (const app of apps) {
    app.render();
    update(app);
  }

  return {
    show(route) {
      closePreviewLightbox();
      const app = apps.find((a) => a.route === route);
      if (!app) return;
      update(app);
    },
    refresh() {
      for (const app of apps) if (!app.state.busy) update(app);
    },
  };
}
