// Antarmuka Batch Renamer. Hanya ganti nama: format dan isi file tidak diubah.
import { isSupportedImage, planNames } from './renamer.js';
import { makeZip } from './zip.js';
import { PLAN, checkBatch, consume, getRemaining } from './quota.js';
import { loadPrefs, savePrefs } from './prefs.js';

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

function timestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

function isHeicFile(file) {
  const type = String((file && file.type) || '').toLowerCase();
  const name = String((file && file.name) || '');
  return type === 'image/heic' || type === 'image/heif' || /\.(heic|heif)$/i.test(name);
}

export function initRenamer(hooks) {
  const { formatBytes, showToast, triggerDownload, nextFrame, esc, setStep } = hooks;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const el = {
    section: $('#rnPage'),
    dropzone: $('#rnDropzone'),
    input: $('#rnInput'),
    pickBtn: $('#rnPickBtn'),
    notice: $('#rnNotice'),
    noticeText: $('#rnNoticeText'),
    noticeUpgrade: $('#rnNoticeUpgrade'),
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
    processBtn: $('#rnProcessBtn'),
    downloadBtn: $('#rnDownloadBtn'),
    progress: $('#rnProgress'),
    progressFill: $('#rnProgressFill'),
    progressText: $('#rnProgressText'),
    hint: $('#rnHint'),
    quotaInfo: $('#rnQuotaInfo'),
    lightbox: $('#rnLightbox'),
    lightboxImg: $('#rnLightboxImg'),
    lightboxCaption: $('#rnLightboxCaption'),
    lightboxClose: $('#rnLightboxClose'),
  };

  const state = { items: [], exported: null, busy: false, nextId: 1, drag: null };
  let noticeTimer = 0;
  let downloadPulseTimer = 0;

  function highlightDownload() {
    const btn = el.downloadBtn;
    if (!btn || btn.disabled) return;
    btn.classList.remove('is-pulse');
    void btn.offsetWidth;
    btn.classList.add('is-pulse');
    clearTimeout(downloadPulseTimer);
    downloadPulseTimer = setTimeout(() => btn.classList.remove('is-pulse'), 4000);
    try { btn.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_) { /* abaikan */ }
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
      if (!ex.billedIds.has(key)) n += 1;
    });
    return n;
  }

  /* ================= Pengaturan ================= */

  function readOptions() {
    return {
      prefix: el.prefix.value,
      start: el.start.value,
      digits: el.digits.value,
      suffix: el.suffix.value,
      seo: el.seo.checked,
    };
  }

  function readPackage() {
    const input = $('input[name="rnPackage"]:checked');
    return input ? input.value : 'zip';
  }

  function syncControls() {
    // Tidak ada pilihan format: hasil selalu mengikuti format asli file.
  }

  function saveSettings() {
    const opts = readOptions();
    savePrefs('renamer', {
      prefix: opts.prefix,
      start: opts.start,
      digits: opts.digits,
      suffix: opts.suffix,
      seo: opts.seo,
      package: readPackage(),
      dndOn: el.dndOn.checked,
    });
  }

  function restoreSettings() {
    const saved = loadPrefs('renamer');
    if (!saved) return;
    if (typeof saved.prefix === 'string') el.prefix.value = saved.prefix;
    if (saved.start !== undefined && saved.start !== null && saved.start !== '') el.start.value = saved.start;
    if (saved.digits !== undefined) {
      const hasOption = Array.from(el.digits.options).some((o) => o.value === String(saved.digits));
      if (hasOption) el.digits.value = String(saved.digits);
    }
    if (typeof saved.suffix === 'string') el.suffix.value = saved.suffix;
    if (typeof saved.seo === 'boolean') el.seo.checked = saved.seo;
    if (saved.package) {
      const pkg = $(`input[name="rnPackage"][value="${saved.package}"]`);
      if (pkg) pkg.checked = true;
    }
    if (typeof saved.dndOn === 'boolean') el.dndOn.checked = saved.dndOn;
  }

  /* ================= Status & tampilan ================= */

  function setNotice(text, upgrade) {
    clearTimeout(noticeTimer);
    el.noticeText.textContent = text || '';
    el.notice.hidden = !text;
    if (el.noticeUpgrade) el.noticeUpgrade.hidden = !(text && upgrade);
    if (text && !upgrade) noticeTimer = setTimeout(() => { el.notice.hidden = true; }, 9000);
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

    el.fieldset.disabled = busy;
    el.processBtn.disabled = busy || total === 0;
    el.downloadBtn.disabled = busy || !ex;
    el.clearBtn.disabled = busy || total === 0;
    el.pickBtn.disabled = busy;
    el.processBtn.textContent = busy ? 'Memproses…' : 'Proses & Ganti Nama';
    el.downloadBtn.textContent = ex
      ? ex.kind === 'zip'
        ? 'Download ZIP'
        : 'Download Semua'
      : 'Download Hasil';

    const totalSize = state.items.reduce((sum, item) => sum + (item.size || 0), 0);
    if (!total) {
      el.summary.textContent = 'Belum ada foto';
    } else {
      el.summary.textContent = `${total} foto · total ${formatBytes(totalSize)}`;
    }

    let hint;
    if (!total) hint = 'Tambahkan foto untuk mulai.';
    else if (busy) hint = '';
    else if (ex) {
      const kindText = ex.kind === 'zip' ? 'dalam satu ZIP' : 'sebagai file satuan';
      hint = `Selesai. ${total} foto siap di-download ${kindText}. Format dan isi file tidak berubah.`;
    } else {
      hint = `${total} foto siap diganti namanya. Klik Proses & Ganti Nama. Format dan isi file tidak berubah.`;
    }
    el.hint.textContent = hint;
    el.hint.hidden = busy;

    if (el.quotaInfo) {
      const need = pendingCharge(ex);
      if (!ex) {
        el.quotaInfo.hidden = true;
        el.quotaInfo.textContent = '';
      } else {
        const left = getRemaining();
        el.quotaInfo.hidden = false;
        el.quotaInfo.textContent =
          need > 0
            ? `Download ini memakai ${need} jatah. Sisa jatah gratis bulan ini: ${left} foto.`
            : `Sisa jatah gratis bulan ini: ${left} foto.`;
      }
    }

    setStep('/renamer', ex ? 3 : total ? 2 : 1);
  }

  function itemHTML(item, index, plan, exportedEntry) {
    const downDisabled = index === state.items.length - 1 || state.busy;
    const upDisabled = index === 0 || state.busy;
    const actionDisabled = state.busy ? 'disabled' : '';
    const getBtn = exportedEntry
      ? `<button type="button" class="rn-icon-btn rn-icon-btn--get" data-action="rn-get" ${actionDisabled} aria-label="Download ${esc(exportedEntry.name)}" title="Download ${esc(exportedEntry.name)}">${ICON_DOWNLOAD}</button>`
      : '';
    return `
      <li class="rn-item" data-id="${item.id}">
        <span class="rn-item__handle" aria-hidden="true" title="Geser untuk mengubah urutan">${ICON_GRIP}</span>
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
        '<li class="rn-empty">Belum ada foto. Tambahkan foto lewat area upload di atas untuk mulai mengganti nama.</li>';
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
      showToast('Tunggu proses selesai dulu ya.');
      return;
    }
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const rejected = [];
    const heic = [];
    const valid = [];
    for (const file of files) {
      if (isHeicFile(file)) {
        heic.push(file.name || 'tanpa nama');
        continue;
      }
      if (!isSupportedImage(file)) {
        rejected.push(file.name || 'tanpa nama');
        continue;
      }
      valid.push(file);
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
      setNotice(notes.join(' '));
      if (heic.length) showToast('Foto HEIC belum didukung dan dilewati.');
      else showToast(`${rejected.length} file bukan foto dan dilewati.`);
    }

    if (valid.length) {
      const total = state.items.length + valid.length;
      if (total > PLAN.free.perProcess) {
        setNotice(
          `Gratis maksimal ${PLAN.free.perProcess} foto sekali proses. Anda memilih ${valid.length} foto, jadi totalnya ${total} foto. Pro bisa ${PLAN.pro.perProcess} foto sekali proses.`,
          true
        );
        showToast('Terlalu banyak foto untuk paket Gratis.');
        return;
      }
      for (const file of valid) {
        const id = state.nextId++;
        state.items.push({
          id,
          file,
          name: file.name || `foto-${id}`,
          size: file.size || 0,
          lastModified: file.lastModified || 0,
          url: URL.createObjectURL(file),
        });
      }
      if (!notes.length) setNotice('');
      revokeExport();
      resetProgress();
      render();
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
    if (!window.confirm('Hapus semua foto dari daftar? Hasil yang belum di-download akan hilang.')) return;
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

    const edge = 90;
    if (e.clientY < edge) window.scrollBy(0, -14);
    else if (e.clientY > window.innerHeight - edge) window.scrollBy(0, 14);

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

  /* ================= Proses ================= */

  async function processAll() {
    if (state.busy || !state.items.length) return;

    const check = checkBatch(state.items.length);
    if (!check.ok) {
      setNotice(check.message, true);
      showToast('Jatah gratis belum cukup untuk jumlah foto ini.');
      return;
    }

    setNotice('');
    revokeExport();
    state.busy = true;
    resetProgress();
    render();
    updateState();
    await nextFrame();

    const opts = readOptions();
    const packageKind = readPackage();
    const total = state.items.length;
    const now = timestamp();
    let okCount = 0;

    try {
      if (packageKind === 'zip') {
        const files = [];
        for (let i = 0; i < total; i++) {
          const item = state.items[i];
          const plan = planNames(state.items, opts)[i];
          setProgress(i, total, `Menyiapkan nama ${i + 1} dari ${total}: ${plan.name}`);
          await nextFrame();
          // File asli dipakai apa adanya: format dan isi tidak berubah.
          files.push({ name: plan.name, blob: item.file });
          okCount += 1;
        }
        setProgress(total, total, 'Menyusun file ZIP…');
        await nextFrame();
        const zipBlob = await makeZip(files);
        state.exported = {
          kind: 'zip',
          name: `fostetik-renamer-${now}.zip`,
          url: URL.createObjectURL(zipBlob),
          blob: zipBlob,
          count: okCount,
        };
        setProgress(total, total, `Selesai. ${total} foto masuk ke ZIP (${formatBytes(zipBlob.size)}).`);
      } else {
        const files = [];
        for (let i = 0; i < total; i++) {
          const item = state.items[i];
          const plan = planNames(state.items, opts)[i];
          setProgress(i, total, `Menyiapkan nama ${i + 1} dari ${total}: ${plan.name}`);
          await nextFrame();
          files.push({
            itemId: item.id,
            name: plan.name,
            blob: item.file,
            url: URL.createObjectURL(item.file),
          });
          okCount += 1;
        }
        state.exported = { kind: 'files', files, count: okCount };
        setProgress(total, total, `Selesai. ${total} foto siap di-download sebagai file satuan.`);
      }
    } catch (err) {
      revokeExport();
      resetProgress();
      setNotice((err && err.message) || 'Gagal menyiapkan hasil. Coba lagi ya.');
      showToast((err && err.message) || 'Gagal menyiapkan hasil. Coba lagi ya.');
    } finally {
      state.busy = false;
      render();
      updateState();
      if (state.exported) highlightDownload();
    }
  }

  // Jatah gratis baru dikurangi saat pengguna men-download hasil.
  function chargeExport(ex, onlyItemId) {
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
      n += 1;
    });
    if (n > 0) consume(n);
  }

  async function downloadResult() {
    const ex = state.exported;
    if (!ex || state.busy) return;
    el.downloadBtn.classList.remove('is-pulse');
    if (ex.kind === 'zip') {
      triggerDownload(ex.url, ex.name);
      chargeExport(ex);
      return;
    }
    for (const f of ex.files) {
      triggerDownload(f.url, f.name);
      await new Promise((resolve) => setTimeout(resolve, 260));
    }
    chargeExport(ex);
  }

  function downloadOne(itemId) {
    const ex = state.exported;
    if (!ex || ex.kind !== 'files' || state.busy) return;
    el.downloadBtn.classList.remove('is-pulse');
    const f = ex.files.find((x) => String(x.itemId) === String(itemId));
    if (f) {
      triggerDownload(f.url, f.name);
      chargeExport(ex, itemId);
    }
  }

  /* ================= Event ================= */

  function onSettingsChange(e) {
    saveSettings();
    if (e && e.target && e.target.name === 'rnPackage') {
      revokeExport();
      resetProgress();
      updateState();
      return;
    }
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
    saveSettings();
  });
  el.sortName.addEventListener('click', () => sortItems('name'));
  el.sortTime.addEventListener('click', () => sortItems('time'));
  el.processBtn.addEventListener('click', processAll);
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
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  el.lightboxClose.addEventListener('click', closeLightbox);
  for (const node of $$('[data-lightbox-close]', el.lightbox)) node.addEventListener('click', closeLightbox);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !el.lightbox.hidden) closeLightbox();
  });
  window.addEventListener('pagehide', () => {
    closeLightbox();
  });

  /* ================= Mulai ================= */

  restoreSettings();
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
