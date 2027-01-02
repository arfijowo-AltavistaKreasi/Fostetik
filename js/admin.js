const $ = (sel) => document.querySelector(sel);

function formatDate(ts) {
  if (!ts) return '-';
  return new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

function planLabel(plan) {
  if (plan === 'pro_monthly') return 'Pro Bulanan';
  if (plan === 'pro_yearly') return 'Pro Tahunan';
  return 'Gratis';
}

async function loadAdmin() {
  const meRes = await fetch('/api/user/me', { credentials: 'include' });
  if (meRes.status === 401) {
    $('#adminLoginBox').hidden = false;
    $('#adminBox').hidden = true;
    return;
  }
  const usersRes = await fetch('/api/admin/users', { credentials: 'include' });
  if (usersRes.status === 403) {
    $('#adminLoginBox').hidden = false;
    $('#adminBox').hidden = true;
    $('#adminMsg').textContent = 'Akun ini bukan admin.';
    return;
  }
  if (!usersRes.ok) {
    alert('Gagal memuat data admin.');
    return;
  }
  const data = await usersRes.json();
  $('#adminLoginBox').hidden = true;
  $('#adminBox').hidden = false;

  const tbody = $('#usersTable tbody');
  tbody.innerHTML = '';
  for (const u of data.users || []) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${u.name || '-'}</td>
      <td>${u.email || '-'}</td>
      <td>${u.whatsapp || '-'}</td>
      <td>${planLabel(u.plan)}</td>
      <td>${formatDate(u.plan_expires_at)}</td>
      <td>${u.quota_used || 0}/${u.quota_limit || 500}</td>
      <td>${u.request_status || '-'}</td>
    `;
    tbody.appendChild(tr);
  }

  const pending = (data.users || []).filter((u) => u.request_status === 'pending' && u.request_id);
  const box = $('#requestsBox');
  box.innerHTML = '';
  if (pending.length === 0) {
    box.innerHTML = '<p>Tidak ada permintaan menunggu.</p>';
    return;
  }
  for (const u of pending) {
    const div = document.createElement('div');
    div.className = 'card';
    div.style.padding = '1rem';
    div.style.margin = '0.5rem 0';
    div.innerHTML = `
      <p><strong>${u.name || u.email}</strong> - ${u.request_plan === 'tahunan' ? 'Pro Tahunan' : 'Pro Bulanan'}</p>
      <p>Email: ${u.email} | WhatsApp: ${u.whatsapp || '-'}</p>
      <button class="btn btn--gold" type="button">Verifikasi</button>
    `;
    const btn = div.querySelector('button');
    btn.addEventListener('click', async () => {
      const res = await fetch('/api/admin/verify', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: u.request_id }),
      });
      if (!res.ok) {
        alert('Verifikasi gagal.');
        return;
      }
      alert('Pengguna berhasil diverifikasi.');
      loadAdmin();
    });
    box.appendChild(div);
  }
}

$('#adminLoginBtn')?.addEventListener('click', async () => {
  $('#adminMsg').textContent = '';
  const body = {
    email: $('#adminEmail').value.trim(),
    password: $('#adminPassword').value,
  };
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    $('#adminMsg').textContent = 'Login gagal. Periksa email dan password.';
    return;
  }
  await loadAdmin();
});

$('#adminLogoutBtn')?.addEventListener('click', async () => {
  await fetch('/api/auth/logout', { credentials: 'include' });
  await loadAdmin();
});

$('#refreshBtn')?.addEventListener('click', loadAdmin);
$('#printBtn')?.addEventListener('click', () => window.print());

loadAdmin();
