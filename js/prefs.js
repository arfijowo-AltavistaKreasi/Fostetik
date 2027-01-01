// Simpan pengaturan terakhir tiap aplikasi di perangkat (localStorage).
const PREFIX = 'fostetik-prefs:';

export function loadPrefs(key) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : null;
  } catch (_) {
    return null;
  }
}

export function savePrefs(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch (_) {
    // Penyimpanan penuh atau tidak tersedia: pengaturan tetap jalan di halaman ini.
  }
}
