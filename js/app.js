// FOSTETIK - router, beranda, menu, FAQ, Upgrade Pro, dan antarmuka bersama.
import { getRemaining, onQuotaChange } from './quota.js';
import { SITE_URL, PAGE_META } from './site.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Nomor WhatsApp bantuan dan kontak pengembang.
const WA_HELP_NUMBER = '6285641627571';

const ROUTES = PAGE_META;

function setHeadTags(info, path) {
  document.title = info.title;
  const desc = document.querySelector('meta[name="description"]');
  if (desc) desc.setAttribute('content', info.description);
  const url = SITE_URL + (path === '/' ? '/' : path);
  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.setAttribute('rel', 'canonical');
    document.head.appendChild(canonical);
  }
  canonical.setAttribute('href', url);
  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) ogTitle.setAttribute('content', info.title);
  const ogDesc = document.querySelector('meta[property="og:description"]');
  if (ogDesc) ogDesc.setAttribute('content', info.description);
  let ogUrl = document.querySelector('meta[property="og:url"]');
  if (!ogUrl) {
    ogUrl = document.createElement('meta');
    ogUrl.setAttribute('property', 'og:url');
    document.head.appendChild(ogUrl);
  }
  ogUrl.setAttribute('content', url);
}

const els = {
  header: $('#siteHeader'),
  menuBtn: $('#menuBtn'),
  brandHome: $('#brandHome'),
  drawer: $('#drawer'),
  drawerClose: $('#drawerClose'),
  installBtn: $('#installBtn'),
  toTopBtn: $('#toTopBtn'),
  toast: $('#toast'),
  pages: $$('[data-page]'),
};

const state = {
  installPrompt: null,
  currentPage: 'home',
};
let toastTimer = 0;
let apps = null;
let renamer = null;

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('is-visible'), 3800);
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  const mb = n / (1024 * 1024);
  return `${mb.toFixed(mb >= 10 ? 0 : 1).replace('.', ',')} MB`;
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

/* ================= Jatah gratis ================= */

function paintQuota() {
  const left = getRemaining();
  for (const node of $$('[data-quota-left]')) node.textContent = String(left);
}

/* ================= Langkah aplikasi ================= */

function setStep(route, step) {
  const routeInfo = ROUTES[route];
  if (!routeInfo) return;
  const page = $(`[data-page="${routeInfo.page}"]`);
  if (!page) return;
  for (const li of $$('.steps li', page)) {
    const n = Number(li.dataset.step);
    li.classList.toggle('is-active', n === step);
    li.classList.toggle('is-done', n < step);
    li.setAttribute('aria-current', n === step ? 'step' : 'false');
  }
}

/* ================= Router ================= */

function pathNow() {
  let path = location.pathname || '/';
  if (path.length > 1) path = path.replace(/\/+$/, '');
  return ROUTES[path] ? path : '/';
}

function showPage(pageName) {
  for (const page of els.pages) page.hidden = page.dataset.page !== pageName;
  state.currentPage = pageName;
}

function renderRoute() {
  const path = pathNow();
  const info = ROUTES[path];
  showPage(info.page);
  setHeadTags(info, path);
  closeDrawer();
  paintQuota();

  if (info.page === 'renamer') {
    if (renamer) renamer.show();
    else loadRenamer().then((r) => { if (r && pathNow() === path) r.show(); }).catch(() => {});
  } else if (['compress', 'resize', 'watermark', 'pdf'].includes(info.page)) {
    if (apps) apps.show(path);
    else loadApps().then((a) => { if (a && pathNow() === path) a.show(path); }).catch(() => {});
  } else if (info.page !== 'home' && renamer) {
    renamer.closePreview();
  }

  scheduleToTop();
}

function navigate(path) {
  const target = ROUTES[path] ? path : '/';
  closeDrawer();
  if (pathNow() !== target) {
    history.pushState({}, '', target);
  } else if (location.pathname !== target) {
    history.replaceState({}, '', target);
  }
  renderRoute();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function navigationLink(path) {
  if (path === '/' && state.currentPage === 'home') {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  navigate(path);
}

/* ================= Menu ================= */

function openDrawer() {
  els.drawer.hidden = false;
  document.body.classList.add('drawer-open');
  els.menuBtn.setAttribute('aria-expanded', 'true');
  try { els.drawerClose.focus({ preventScroll: true }); } catch (_) { /* abaikan */ }
  scheduleToTop();
}

function closeDrawer() {
  if (els.drawer.hidden) return;
  const hadFocus = els.drawer.contains(document.activeElement);
  els.drawer.hidden = true;
  document.body.classList.remove('drawer-open');
  els.menuBtn.setAttribute('aria-expanded', 'false');
  if (hadFocus) {
    try { els.menuBtn.focus({ preventScroll: true }); } catch (_) { /* abaikan */ }
  }
  scheduleToTop();
}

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

  let lift = 0;
  if (show && state.currentPage !== 'home') {
    const bar = $(`.page:not([hidden]) .action-bar`);
    if (bar) {
      const r = bar.getBoundingClientRect();
      if (r.width && r.height && r.top < window.innerHeight) {
        lift = Math.max(0, window.innerHeight - r.top + 12);
        lift = Math.min(lift, Math.max(0, window.innerHeight - 72));
      }
    }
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

/* ================= Event global ================= */

els.menuBtn.addEventListener('click', openDrawer);
els.drawerClose.addEventListener('click', closeDrawer);
for (const node of $$('[data-drawer-close]', els.drawer)) node.addEventListener('click', closeDrawer);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!els.drawer.hidden) closeDrawer();
  }
});

document.addEventListener('click', (e) => {
  const link = e.target.closest('a[data-link]');
  if (!link) return;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  e.preventDefault();
  const href = link.getAttribute('href');
  navigationLink(href || '/');
});

window.addEventListener('popstate', () => {
  renderRoute();
  window.scrollTo({ top: 0, behavior: 'auto' });
});

for (const btn of $$('.js-login')) {
  btn.addEventListener('click', () => {
    showToast('Login sedang disiapkan. Nanti Anda bisa masuk lewat tombol Masuk.');
  });
}
const PRO_WA_TEXT = {
  bulanan: 'Halo admin FOSTETIK, saya mau upgrade Pro Bulanan (Rp6.000/bulan). Mohon info cara pembayaran dan aktivasi Pro.',
  tahunan: 'Halo admin FOSTETIK, saya mau upgrade Pro Tahunan (Rp60.000/tahun). Mohon info cara pembayaran dan aktivasi Pro.',
};
for (const link of $$('[data-wa-pro]')) {
  const text = PRO_WA_TEXT[link.dataset.waPro] || PRO_WA_TEXT.bulanan;
  link.setAttribute('href', `https://wa.me/${WA_HELP_NUMBER}?text=${encodeURIComponent(text)}`);
}
for (const btn of $$('.js-install')) {
  btn.addEventListener('click', async () => {
    if (state.installPrompt) {
      const promptEvent = state.installPrompt;
      state.installPrompt = null;
      promptEvent.prompt();
      try { await promptEvent.userChoice; } catch (_) { /* abaikan */ }
      return;
    }
    showToast('Aplikasi belum bisa dipasang dari sini. Buka lewat Chrome atau Safari, lalu pilih Pasang Aplikasi.');
  });
}
for (const link of $$('[data-wa-link]')) {
  link.setAttribute('href', `https://wa.me/${WA_HELP_NUMBER}`);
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
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

/* ================= PWA ================= */

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  state.installPrompt = e;
});
window.addEventListener('appinstalled', () => {
  state.installPrompt = null;
  showToast('Fostetik sudah terpasang di perangkat Anda.');
});
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

/* ================= Mulai ================= */

onQuotaChange(() => {
  paintQuota();
  if (apps) apps.refresh();
  if (state.currentPage === 'renamer' && renamer) renamer.show();
});

paintQuota();
renderRoute();

function appsHooks() {
  return {
    esc,
    formatBytes,
    showToast,
    triggerDownload,
    nextFrame,
    setStep,
  };
}

function renamerHooks() {
  return {
    formatBytes,
    showToast,
    triggerDownload,
    nextFrame,
    esc,
    setStep,
  };
}

async function loadApps() {
  if (apps) return apps;
  const mod = await import('./image-apps.min.js');
  apps = mod.initImageApps(appsHooks());
  const path = pathNow();
  const info = ROUTES[path];
  if (info && ['compress', 'resize', 'watermark', 'pdf'].includes(info.page)) apps.show(path);
  return apps;
}

async function loadRenamer() {
  if (renamer) return renamer;
  const mod = await import('./renamer-ui.js');
  renamer = mod.initRenamer(renamerHooks());
  const path = pathNow();
  const info = ROUTES[path];
  if (info && info.page === 'renamer') renamer.show();
  return renamer;
}

// Muat modul aplikasi setelah interaksi pertama atau saat browser idle,
// agar rantai unduhan tidak menghalangi render awal halaman.
window.addEventListener('pointerdown', () => {
  loadApps().catch(() => {});
  loadRenamer().catch(() => {});
}, { once: true, capture: true });

if ('requestIdleCallback' in window) {
  requestIdleCallback(() => {
    loadApps().catch(() => {});
    loadRenamer().catch(() => {});
  }, { timeout: 2500 });
} else {
  setTimeout(() => {
    loadApps().catch(() => {});
    loadRenamer().catch(() => {});
  }, 1500);
}
