// Jatah gratis FOSTETIK: 20 foto sekali proses, 500 foto sebulan (gabungan semua aplikasi).
// Hitungan disimpan di perangkat (localStorage), bulan berjalan saja. Ganti bulan otomatis mulai dari nol.

export const PLAN = {
  free: { label: 'Gratis', perProcess: 20, monthly: 500 },
  pro: { label: 'Pro', perProcess: 100, monthly: 2000 },
};

const KEY = 'fostetik-usage-v1';

function monthNow() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function emit() {
  window.dispatchEvent(new CustomEvent('quota:change'));
}

function readUsed() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return 0;
    const data = JSON.parse(raw);
    if (!data || data.month !== monthNow()) return 0;
    const used = Math.floor(Number(data.used) || 0);
    return Math.min(PLAN.free.monthly, Math.max(0, used));
  } catch (_) {
    return 0;
  }
}

function writeUsed(used) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ month: monthNow(), used }));
  } catch (_) {
    // Penyimpanan tidak tersedia: jatah tetap dihitung di memori halaman ini.
  }
}

export function getRemaining() {
  return Math.max(0, PLAN.free.monthly - readUsed());
}

/** Kurangi jatah setelah hasil berhasil di-download. Kembalikan sisa jatah terbaru. */
export function consume(count) {
  const add = Math.max(0, Math.floor(Number(count) || 0));
  if (!add) return getRemaining();
  const used = Math.min(PLAN.free.monthly, readUsed() + add);
  writeUsed(used);
  emit();
  return Math.max(0, PLAN.free.monthly - used);
}

/**
 * Cek apakah sejumlah foto boleh diproses dengan paket Gratis.
 * @returns {{ok:boolean, reason?:'perProcess'|'quota', remaining:number, message?:string}}
 */
export function checkBatch(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const remaining = getRemaining();
  if (n > PLAN.free.perProcess) {
    return {
      ok: false,
      reason: 'perProcess',
      remaining,
      message: `Gratis maksimal ${PLAN.free.perProcess} foto sekali proses. Pro bisa ${PLAN.pro.perProcess} foto sekali proses.`,
    };
  }
  if (n > remaining) {
    return {
      ok: false,
      reason: 'quota',
      remaining,
      message:
        remaining === 0
          ? 'Jatah gratis bulan ini sudah habis. Jatah kembali bulan depan, atau upgrade ke Pro untuk melanjutkan sekarang.'
          : `Sisa jatah gratis bulan ini tinggal ${remaining} foto, sedangkan foto yang dipilih ${n} foto. Kurangi foto yang dipilih, atau upgrade ke Pro.`,
    };
  }
  return { ok: true, remaining };
}

export function onQuotaChange(callback) {
  window.addEventListener('quota:change', callback);
}

/** Simpan logo watermark (data URL kecil) agar tidak hilang saat pindah halaman. */
export function resetForTest() {
  try {
    localStorage.removeItem(KEY);
  } catch (_) {
    // abaikan
  }
  emit();
}
