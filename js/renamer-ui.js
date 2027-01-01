// Antarmuka Batch Image Renamer. Semua proses berjalan lokal di browser.
import { isSupportedImage, planNames, encodeImage } from './renamer.js';
import { makeZip } from './zip.js';
import { makePdf } from './pdf.js';

const ICON_TRASH =
  '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.8 4.2h10.4M6.2 4.2V2.9c0-.4.3-.7.7-.7h2.2c.4 0 .7.3.7.7v1.3M4.2 4.2l.6 8.5c0 .6.5 1 1 1h4.4c.5 0 1-.4 1-1l.6-8.5M6.6 6.8v4.4M9.4 6.8v4.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_GRIP =
  '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="4" r="1.3"/><circle cx="10.5" cy="4" r="1.3"/><circle cx="5.5" cy="8" r="1.3"/><circle cx="10.5" cy="8" r="1.3"/><circle cx="5.5" cy="12" r="1.3"/><circle cx="10.5" cy="12" r="1.3"/></svg>';
const ICON_UP =
  '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 12.5v-9m0 0L4.2 7.3M8 3.5l3.8 3.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_DOWN =
  '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3.5v9m0 0 3.8-3.8M8 12.5 4.2 8.7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_DOWNLOAD =
  '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2v8m0 0 3.2-3.2M8 10 4.8 6.8M2.5 12.8v.7c0 .4.3.7.7.7h9.6c.4 0 .7-.3.7-.7v-.7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const FORMAT_LABEL = { original: 'Asli', jpg: 'JPG', webp: 'WebP', png: 'PNG', pdf: 'PDF' };
const PACKAGE_LABEL = { zip: 'ZIP', files: 'file satuan' };

export function initRenamer(hooks) {
  const { formatBytes, showToast, triggerDownload, nextFrame, esc } = hooks;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const el = {
    section: $('#alatRename'),
    dropzone: $('#rnDropzone'),
    input: $('#rnInput'),
    pickBtn: $('#rnPickBtn'),
    notice: $('#rnNotice'),
    summary: $('#rnSummary'),
    clearBtn: $('#rnClearBtn'),
    dndOn: $('#rnDndOn'),
    sortName: $('#rnSortName'),
    sortTime: $('#rnSortTime'),
    list: $('#rnList'),
    settings: $('#rnSettings'),
    fieldset: $('#rnFieldset'),
    prefix: $('#rnPrefix'),
    start: $('#rnStart'),
    digits: $('#rnDigits'),
    suffix: $('#rnSuffix'),
    seo: $('#rnSeo'),
    format: $('#rnFormat'),
    formatHint: $('#rnFormatHint'),
    qualityField: $('#rnQualityField'),
    quality: $('#rnQuality'),
    qualityValue: $('#rnQualityValue'),
    packageField: $('#rnPackageField'),
    exportBtn: $('#rnExportBtn'),
    downloadBtn: $('#rnDownloadBtn'),
    progress: $('#rnProgress'),
    progressFill: $('#rnProgressFill'),
    progressText: $('#rnProgressText'),
    hint: $('#rnHint'),
    lightbox: $('#rnLightbox'),
    lightboxImg: $('#rnLightboxImg'),
    lightboxCaption: $('#rnLightboxCaption'),
    lightboxClose: $('#rnLightboxClose'),
  };

  const state = { items: [], exported: null, busy: false, nextId: 1, drag: null };
  let noticeTimer = 0;

  /* ================= Pengaturan ================= */

  function readOptions() {
    const packageInput = $('input[name="rnPackage"]:checked');
    return {
      prefix: el.prefix.value,
      start: el.start.value,
      digits: el.digits.value,
      suffix: el.suffix.value,
      seo: el.seo.checked,
      format: el.format.value,
      quality: Number(el.quality.value) / 100,
      package: packageInput ? packageInput.value : 'zip',
    };
  }

  function rangePercent(input) {
    const min = Number(input.min) || 0;
    const max = Number(input.max) || 100;
    const val = Number(input.value) || 0;
    return max > min ? ((val - min) / (max - min)) * 100 : 0;
  }

  function syncControls() {
    const opts = readOptions();
    const showQuality = opts.format === 'jpg' || opts.format === 'webp';
    el.qualityField.hidden = !showQuality;
    el.quality.disabled = !showQuality;
    el.qualityValue.textContent = `${el.quality.value}%`;
    el.quality.style.setProperty('--fill', `${rangePercent(el.quality)}%`);
    el.packageField.hidden = opts.format === 'pdf';

    if (opts.format === 'original') {
      el.formatHint.textContent =
        'Format Asli memakai file asli tanpa encode ulang, jadi kualitasnya utuh 100% dan prosesnya instan.';
    } else if (opts.format === 'png') {
      el.formatHint.textContent = 'PNG bersifat lossless. Gambar tidak dikompres ulang dengan slider kualitas.';
    } else if (opts.format === 'pdf') {
      el.formatHint.textContent =
        'Semua gambar digabung jadi satu PDF sesuai urutan thumbnail, satu gambar per halaman.';
    } else {
      el.formatHint.textContent = `Semua gambar di-encode ulang ke ${FORMAT_LABEL[opts.format]} dengan kualitas ${el.quality.value}%.`;
    }
  }

  /* ================= Status & tampilan ================= */

  function setNotice(text) {
    clearTimeout(noticeTimer);
    el.notice.textContent = text || '';
    el.notice.hidden = !text;
    if (text) noticeTimer = setTimeout(() => { el.notice.hidden = true; }, 9000);
  }

  function resetProgress() {
    el.progress.hidden = true;
    el.progressFill.style.width = '0%';
    el.progressText.textContent = '';
  }

  function setProgress(done, total, label) {
    el.progress.hidden = false;
    const pct = total ? Math.round((done / total) * 100) : 0;
    el.progressFill.style.width = `${pct}%`;
    el.progressText.textContent = label;
  }

  function revokeExport() {
    const ex = state.exported;
    if (!ex) return;
    if (ex.url) URL.revokeObjectURL(ex.url);
    if (ex.files) for (const f of ex.files) if (f.url) URL.revokeObjectURL(f.url);
    state.exported = null;
  }

  function updateState() {
    const total = state.items.length;
    const busy = state.busy;
    const ex = state.exported;
    const opts = readOptions();

    el.exportBtn.disabled = busy || total === 0;
    el.downloadBtn.disabled = busy || !ex;
    el.clearBtn.disabled = busy || total === 0;
    el.pickBtn.disabled = busy;
    el.exportBtn.textContent = busy ? 'Mengekspor…' : 'Ekspor Sekarang';
    el.downloadBtn.textContent = ex
      ? ex.kind === 'zip'
        ? 'Unduh ZIP'
        : ex.kind === 'pdf'
          ? 'Unduh PDF'
          : 'Unduh Semua (File)'
      : 'Unduh Hasil';

    const totalSize = state.items.reduce((sum, item) => sum + (item.size || 0), 0);
    if (!total) {
      el.summary.textContent = 'Belum ada gambar';
    } else {
      el.summary.textContent = `${total} gambar · total ${formatBytes(totalSize)}`;
    }

    let hint;
    if (!total) hint = 'Tambahkan gambar untuk mulai.';
    else if (busy) hint = '';
    else if (ex) {
      const kindText =
        ex.kind === 'zip'
          ? 'dalam satu ZIP'
          : ex.kind === 'pdf'
            ? 'sebagai satu PDF'
            : 'sebagai file satuan';
      hint = `Selesai. ${total} gambar siap diunduh ${kindText}.`;
    } else {
      const target = opts.format === 'pdf' ? 'satu PDF' : `${PACKAGE_LABEL[opts.package]} ${FORMAT_LABEL[opts.format]}`;
      hint = `${total} gambar · total ${formatBytes(totalSize)} siap diekspor ke ${target} (${FORMAT_LABEL[opts.format] === 'Asli' ? 'format Asli, kualitas utuh' : `format ${FORMAT_LABEL[opts.format]}`}). Klik Ekspor Sekarang.`;
    }
    el.hint.textContent = hint;
    el.hint.hidden = busy;
  }

  function itemHTML(item, index, plan, exportedEntry) {
    const downDisabled = index === state.items.length - 1 || state.busy;
    const upDisabled = index === 0 || state.busy;
    const actionDisabled = state.busy ? 'disabled' : '';
    const getBtn = exportedEntry
      ? `<button type="button" class="rn-icon-btn rn-icon-btn--get" data-action="rn-get" ${actionDisabled} aria-label="Unduh ${esc(exportedEntry.name)}" title="Unduh ${esc(exportedEntry.name)}">${ICON_DOWNLOAD}</button>`
      : '';
    return `
      <li class="rn-item" data-id="${item.id}">
        <span class="rn-item__handle" aria-hidden="true" title="Seret untuk mengubah urutan">${ICON_GRIP}</span>
        <span class="rn-item__num" aria-hidden="true">${index + 1}</span>
        <button type="button" class="rn-item__thumb" data-action="rn-preview" ${actionDisabled} aria-label="Pratinjau ${esc(item.name)}">
          <img src="${item.url}" alt="Thumbnail ${esc(item.name)}" loading="lazy" decoding="async">
        </button>
        <div class="rn-item__names">
          <p class="rn-item__name rn-item__name--old"><span class="rn-item__tag">Lama</span><span class="rn-item__val">${esc(item.name)}</span></p>
          <p class="rn-item__name rn-item__name--new"><span class="rn-item__tag rn-item__tag--new">Baru</span><span class="rn-item__val">${esc(plan.name)}</span></p>
        </div>
        <div class="rn-item__actions">
          ${getBtn}
          <button type="button" class="rn-icon-btn" data-action="rn-up" ${upDisabled ? 'disabled' : ''} aria-label="Naikkan ${esc(item.name)}" title="Naikkan">${ICON_UP}</button>
          <button type="button" class="rn-icon-btn" data-action="rn-down" ${downDisabled ? 'disabled' : ''} aria-label="Turunkan ${esc(item.name)}" title="Turunkan">${ICON_DOWN}</button>
          <button type="button" class="rn-icon-btn rn-icon-btn--danger" data-action="rn-delete" ${actionDisabled} aria-label="Hapus ${esc(item.name)}" title="Hapus">${ICON_TRASH}</button>
        </div>
      </li>`;
  }

  function render() {
    const opts = readOptions();
    const plan = planNames(state.items, opts);
    el.list.classList.toggle('is-dnd-off', !el.dndOn.checked);

    if (!state.items.length) {
      el.list.innerHTML =
        '<li class="rn-empty">Belum ada gambar. Tambahkan gambar lewat area unggah di atas untuk mulai mengganti nama.</li>';
      return;
    }

    const exportedMap = new Map();
    if (state.exported && state.exported.kind === 'files') {
      for (const f of state.exported.files) exportedMap.set(String(f.itemId), f);
    }

    el.list.innerHTML = '';
    state.items.forEach((item, index) => {
      const li = document.createElement('li');
      li.innerHTML = itemHTML(item, index, plan[index], exportedMap.get(String(item.id)));
      const row = li.firstElementChild;
      if (row) el.list.appendChild(row);
    });
  }

  /* ================= Daftar gambar ================= */

  function addFiles(fileList) {
    if (state.busy) {
      showToast('Tunggu proses ekspor selesai.');
      return;
    }
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const rejected = [];
    let added = 0;
    for (const file of files) {
      if (!isSupportedImage(file)) {
        rejected.push(file.name || 'tanpa nama');
        continue;
      }
      const id = state.nextId++;
      state.items.push({
        id,
        file,
        name: file.name || `gambar-${id}`,
        size: file.size || 0,
        lastModified: file.lastModified || 0,
        url: URL.createObjectURL(file),
      });
      added += 1;
    }

    if (added) {
      revokeExport();
      resetProgress();
      render();
    }

    if (rejected.length) {
      const shown = rejected.slice(0, 3).join(', ');
      const more = rejected.length > 3 ? `, dan ${rejected.length - 3} file lain` : '';
      setNotice(
        `${rejected.length} file tidak didukung: ${shown}${more}. Hanya JPG, JPEG, PNG, dan WebP yang bisa dipakai.`
      );
      showToast(`${rejected.length} file tidak didukung dan dilewati.`);
    } else if (added) {
      setNotice('');
    }
    updateState();
  }

  function removeItem(id) {
    if (state.busy) return;
    const idx = state.items.findIndex((it) => String(it.id) === String(id));
    if (idx === -1) return;
    URL.revokeObjectURL(state.items[idx].url);
    state.items.splice(idx, 1);
    revokeExport();
    resetProgress();
    render();
    updateState();
  }

  function clearAll() {
    if (state.busy || !state.items.length) return;
    const ok = window.confirm('Hapus semua gambar dari daftar?');
    if (!ok) return;
    for (const item of state.items) URL.revokeObjectURL(item.url);
    state.items = [];
    revokeExport();
    resetProgress();
    setNotice('');
    render();
    updateState();
  }

  function moveItem(id, delta) {
    if (state.busy) return;
    const idx = state.items.findIndex((it) => String(it.id) === String(id));
    const target = idx + delta;
    if (idx === -1 || target < 0 || target >= state.items.length) return;
    [state.items[idx], state.items[target]] = [state.items[target], state.items[idx]];
    revokeExport();
    resetProgress();
    render();
    updateState();
  }

  function sortItems(by) {
    if (state.busy || state.items.length < 2) return;
    const byName = (a, b) =>
      a.name.localeCompare(b.name, 'id', { numeric: true, sensitivity: 'base' }) || a.id - b.id;
    const sorted = state.items.slice();
    if (by === 'time') {
      sorted.sort((a, b) => a.lastModified - b.lastModified || byName(a, b));
    } else {
      sorted.sort(byName);
    }
    state.items = sorted;
    revokeExport();
    resetProgress();
    render();
    updateState();
  }

  /* ================= Drag & drop urutan (mouse + sentuh) ================= */

  function onPointerDown(e) {
    if (!el.dndOn.checked || state.busy) return;
    const handle = e.target.closest ? e.target.closest('.rn-item__handle') : null;
    if (!handle || !el.list.contains(handle)) return;
    const item = handle.closest('.rn-item');
    if (!item) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    state.drag = { pointerId: e.pointerId, handle, item, id: item.dataset.id };
    try { handle.setPointerCapture(e.pointerId); } catch (_) { /* abaikan */ }
    item.classList.add('is-dragging');
    document.body.classList.add('rn-dragging');
  }

  function onPointerMove(e) {
    const d = state.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    e.preventDefault();

    // Gulir otomatis saat jari atau kursor dekat tepi layar.
    const edge = 90;
    if (e.clientY < edge) window.scrollBy(0, -14);
    else if (e.clientY > window.innerHeight - edge) window.scrollBy(0, 14);

    // Cari posisi sisip yang stabil: sebelum item pertama yang titik tengahnya ada di bawah jari/kursor.
    const siblings = $$('.rn-item', el.list).filter((node) => node !== d.item);
    let ref = null;
    for (const node of siblings) {
      const rect = node.getBoundingClientRect();
      if (e.clientY < rect.top + rect.height / 2) {
        ref = node;
        break;
      }
    }
    if (d.item.nextElementSibling !== ref) el.list.insertBefore(d.item, ref);
  }

  function endDrag(e) {
    const d = state.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    state.drag = null;
    try { d.handle.releasePointerCapture(e.pointerId); } catch (_) { /* abaikan */ }
    d.item.classList.remove('is-dragging');
    document.body.classList.remove('rn-dragging');

    const ids = $$('.rn-item', el.list).map((node) => node.dataset.id);
    const map = new Map(state.items.map((it) => [String(it.id), it]));
    const next = ids.map((id) => map.get(id)).filter(Boolean);
    if (next.length === state.items.length) {
      const changed = next.some((it, i) => it !== state.items[i]);
      state.items = next;
      if (changed) {
        revokeExport();
        resetProgress();
      }
    }
    render();
    updateState();
  }

  /* ================= Pratinjau ================= */

  function openLightbox(item) {
    const plan = planNames(state.items, readOptions());
    const index = state.items.indexOf(item);
    const newName = index >= 0 && plan[index] ? plan[index].name : '-';
    el.lightboxImg.src = item.url;
    el.lightboxImg.alt = `Pratinjau ${item.name}`;
    el.lightboxCaption.textContent = `Lama: ${item.name} → Baru: ${newName}`;
    el.lightbox.hidden = false;
    document.body.classList.add('lightbox-open');
    try { el.lightboxClose.focus({ preventScroll: true }); } catch (_) { /* abaikan */ }
  }

  function closeLightbox() {
    if (el.lightbox.hidden) return;
    el.lightbox.hidden = true;
    el.lightboxImg.removeAttribute('src');
    document.body.classList.remove('lightbox-open');
  }

  /* ================= Ekspor ================= */

  function timestamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  }

  async function exportAll() {
    if (state.busy || !state.items.length) return;
    revokeExport();
    state.busy = true;
    resetProgress();
    if (el.fieldset) el.fieldset.disabled = true;
    render();
    updateState();

    const opts = readOptions();
    const plan = planNames(state.items, opts);
    const total = state.items.length;
    const stamp = timestamp();

    try {
      if (opts.format === 'pdf') {
        setProgress(0, total, 'Menyiapkan halaman PDF…');
        const blob = await makePdf(
          state.items.map((item) => item.file),
          (done, count) => {
            setProgress(
              done,
              count,
              done < count ? `Menyiapkan halaman ${done + 1} dari ${count}…` : `Menyusun PDF (${count} halaman)…`
            );
          }
        );
        state.exported = {
          kind: 'pdf',
          name: `FOSTETIK-renamer-${stamp}.pdf`,
          url: URL.createObjectURL(blob),
          blob,
        };
        setProgress(total, total, `Selesai. PDF berisi ${total} halaman (${formatBytes(blob.size)}).`);
      } else {
        const files = [];
        for (let i = 0; i < total; i++) {
          const item = state.items[i];
          setProgress(i, total, `Mengekspor ${i + 1} dari ${total}: ${plan[i].name}`);
          await nextFrame();
          const blob = await encodeImage(item.file, opts.format, opts.quality);
          files.push({ itemId: item.id, name: plan[i].name, blob });
        }

        if (opts.package === 'zip') {
          setProgress(total, total, 'Menyusun file ZIP…');
          await nextFrame();
          const zipBlob = await makeZip(files.map((f) => ({ name: f.name, blob: f.blob })));
          state.exported = {
            kind: 'zip',
            name: `FOSTETIK-renamer-${stamp}.zip`,
            url: URL.createObjectURL(zipBlob),
            blob: zipBlob,
          };
          setProgress(total, total, `Selesai. ${total} gambar masuk ke ZIP (${formatBytes(zipBlob.size)}).`);
        } else {
          const out = files.map((f) => ({ ...f, url: URL.createObjectURL(f.blob) }));
          state.exported = { kind: 'files', files: out };
          setProgress(total, total, `Selesai. ${total} gambar siap diunduh sebagai file satuan.`);
        }
      }
    } catch (err) {
      resetProgress();
      showToast((err && err.message) || 'Ekspor gagal. Coba lagi ya.');
    } finally {
      state.busy = false;
      if (el.fieldset) el.fieldset.disabled = false;
      render();
      updateState();
    }
  }

  async function downloadResult() {
    const ex = state.exported;
    if (!ex || state.busy) return;
    if (ex.kind === 'zip' || ex.kind === 'pdf') {
      triggerDownload(ex.url, ex.name);
      return;
    }
    for (const f of ex.files) {
      triggerDownload(f.url, f.name);
      await new Promise((resolve) => setTimeout(resolve, 260));
    }
  }

  function downloadOne(itemId) {
    const ex = state.exported;
    if (!ex || ex.kind !== 'files' || state.busy) return;
    const f = ex.files.find((x) => String(x.itemId) === String(itemId));
    if (f) triggerDownload(f.url, f.name);
  }

  /* ================= Event ================= */

  function onSettingsChange() {
    syncControls();
    if (state.exported) {
      revokeExport();
      resetProgress();
    }
    render();
    updateState();
  }

  el.settings.addEventListener('input', onSettingsChange);
  el.settings.addEventListener('change', onSettingsChange);

  el.dropzone.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    if (!state.busy) el.input.click();
  });
  el.dropzone.addEventListener('keydown', (e) => {
    if (e.target !== el.dropzone) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!state.busy) el.input.click();
    }
  });
  el.pickBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!state.busy) el.input.click();
  });
  el.input.addEventListener('change', () => {
    const files = el.input.files;
    if (files && files.length) addFiles(files);
    el.input.value = '';
  });
  for (const evt of ['dragenter', 'dragover']) {
    el.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.dropzone.classList.add('is-dragover');
    });
  }
  for (const evt of ['dragleave', 'dragend']) {
    el.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      if (e.target === el.dropzone) el.dropzone.classList.remove('is-dragover');
    });
  }
  el.dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    el.dropzone.classList.remove('is-dragover');
    const files = e.dataTransfer && e.dataTransfer.files;
    if (files && files.length) addFiles(files);
  });

  el.clearBtn.addEventListener('click', clearAll);
  el.dndOn.addEventListener('change', () => {
    el.list.classList.toggle('is-dnd-off', !el.dndOn.checked);
  });
  el.sortName.addEventListener('click', () => sortItems('name'));
  el.sortTime.addEventListener('click', () => sortItems('time'));
  el.exportBtn.addEventListener('click', exportAll);
  el.downloadBtn.addEventListener('click', downloadResult);

  el.list.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn || btn.disabled) return;
    const row = btn.closest('.rn-item');
    if (!row) return;
    const id = row.dataset.id;
    const item = state.items.find((it) => String(it.id) === String(id));
    if (!item) return;
    const action = btn.dataset.action;
    if (action === 'rn-preview') openLightbox(item);
    else if (action === 'rn-up') moveItem(id, -1);
    else if (action === 'rn-down') moveItem(id, 1);
    else if (action === 'rn-delete') removeItem(id);
    else if (action === 'rn-get') downloadOne(id);
  });

  el.list.addEventListener('pointerdown', onPointerDown);
  // Dengar di window agar drag tetap jalan walau item dipindah di dalam daftar
  // (pointer capture bisa lepas saat elemen berpindah posisi di DOM).
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  el.lightboxClose.addEventListener('click', closeLightbox);
  for (const node of $$('[data-lightbox-close]', el.lightbox)) node.addEventListener('click', closeLightbox);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !el.lightbox.hidden) closeLightbox();
  });

  // Gambar bisa hilang dari modul ini? Bersihkan URL saat halaman ditutup.
  window.addEventListener('pagehide', () => {
    closeLightbox();
  });

  /* ================= Mulai ================= */

  syncControls();
  render();
  updateState();

  return {
    show() {
      syncControls();
      render();
      updateState();
    },
    closePreview() {
      closeLightbox();
    },
  };
}
