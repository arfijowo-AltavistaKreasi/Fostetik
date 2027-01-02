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

async function authRequest(path) {
  const body = {
    email: $('#authEmail').value.trim(),
    password: $('#authPassword').value,
    name: $('#authName').value.trim(),
  };
  const res = await fetch(path, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res;
}

async function loadUser() {
  const res = await fetch('/api/user/me', { credentials: 'include' });
  if (res.status === 401) {
    $('#authBox').hidden = false;
    $('#accountBox').hidden = true;
    $('#proBox').hidden = true;
    return;
  }
  const data = await res.json();
  const user = data.user;
  $('#authBox').hidden = true;
  $('#accountBox').hidden = false;
  $('#proBox').hidden = false;

  $('#userName').textContent = user.name || '-';
  $('#userEmail').textContent = user.email || '-';
  $('#userPlan').textContent = planLabel(user.plan);
  $('#userExpiry').textContent = user.plan_expires_at ? formatDate(user.plan_expires_at) : '-';
  $('#userQuota').textContent = `${user.quota_used || 0} / ${user.quota_limit || 500}`;

  $('#proName').value = user.name || '';
  $('#proEmail').value = user.email || '';
  $('#proWa').value = user.whatsapp || '';
}

$('#loginBtn')?.addEventListener('click', async () => {
  $('#authMsg').textContent = '';
  const res = await authRequest('/api/auth/login');
  if (!res.ok) {
    $('#authMsg').textContent = 'Login gagal. Periksa email dan password.';
    return;
  }
  await loadUser();
});

$('#registerBtn')?.addEventListener('click', async () => {
  $('#authMsg').textContent = '';
  const res = await authRequest('/api/auth/register');
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    $('#authMsg').textContent = data.error === 'email_sudah_terdaftar' ? 'Email sudah terdaftar.' : 'Daftar gagal. Password minimal 6 karakter.';
    return;
  }
  await loadUser();
});

$('#logoutBtn')?.addEventListener('click', async () => {
  await fetch('/api/auth/logout', { credentials: 'include' });
  await loadUser();
});

$('#proSubmit')?.addEventListener('click', async () => {
  const body = {
    plan: $('#proPlan').value,
    name: $('#proName').value.trim(),
    whatsapp: $('#proWa').value.trim(),
    email: $('#proEmail').value.trim(),
  };
  if (!body.name || !body.whatsapp || !body.email) {
    alert('Lengkapi semua data.');
    return;
  }
  const res = await fetch('/api/user/pro-request', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    alert('Gagal mengirim data.');
    return;
  }
  $('#qrisBox').hidden = false;
  $('#proStatus').textContent = 'menunggu verifikasi admin';
});

loadUser();
