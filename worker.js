// Worker FOSTETIK: pengalihan domain, API akun, dan aset statis.
const SESSION_DAYS = 30;
const SECURE_COOKIE = true;

function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256(text) {
  const data = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders },
  });
}

function redirect(url, status = 302, cookies = []) {
  const headers = new Headers({ Location: url });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status, headers });
}

function getCookie(request, name) {
  const cookie = request.headers.get('Cookie') || '';
  const parts = cookie.split(';').map((p) => p.trim());
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx) === name) return decodeURIComponent(part.slice(idx + 1));
  }
  return null;
}

function cookieString(name, value, maxAge, secure) {
  let c = `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
  if (secure) c += '; Secure';
  return c;
}

async function getSessionUser(request, env) {
  const token = getCookie(request, 'fostetik_session');
  if (!token) return null;
  const hash = await sha256(token);
  const row = await env.DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`
  )
    .bind(hash, Date.now())
    .first();
  return row || null;
}

function isAdmin(user, env) {
  return !!user && !!env.ADMIN_EMAIL && user.email === env.ADMIN_EMAIL;
}

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    whatsapp: user.whatsapp,
    plan: user.plan,
    plan_started_at: user.plan_started_at,
    plan_expires_at: user.plan_expires_at,
    quota_limit: user.quota_limit,
    quota_used: user.quota_used,
    created_at: user.created_at,
  };
}

async function upsertGoogleUser(env, profile) {
  const now = Date.now();
  const existing = await env.DB.prepare('SELECT * FROM users WHERE google_sub = ?').bind(profile.sub).first();
  if (existing) {
    await env.DB.prepare('UPDATE users SET email = ?, name = ?, updated_at = ? WHERE id = ?')
      .bind(profile.email, profile.name || existing.name, now, existing.id)
      .run();
    return { ...existing, email: profile.email, name: profile.name || existing.name, updated_at: now };
  }
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO users (id, google_sub, email, name, plan, quota_limit, quota_used, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'free', 500, 0, ?, ?)`
  )
    .bind(id, profile.sub, profile.email, profile.name || '', now, now)
    .run();
  return {
    id,
    google_sub: profile.sub,
    email: profile.email,
    name: profile.name || '',
    whatsapp: null,
    plan: 'free',
    plan_started_at: null,
    plan_expires_at: null,
    quota_limit: 500,
    quota_used: 0,
    created_at: now,
    updated_at: now,
  };
}

async function handleApi(request, env, url) {
  const path = url.pathname;
  const method = request.method;

  if (path === '/api/auth/google/start' && method === 'GET') {
    const state = randomToken();
    const redirectUri = `${url.origin}/api/auth/google/callback`;
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'openid email profile');
    authUrl.searchParams.set('state', state);
    const secure = url.protocol === 'https:';
    return redirect(authUrl.toString(), 302, [cookieString('oauth_state', state, 600, secure)]);
  }

  if (path === '/api/auth/google/callback' && method === 'GET') {
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const cookieState = getCookie(request, 'oauth_state');
    if (!code || !state || !cookieState || state !== cookieState) {
      return json({ error: 'state_tidak_valid' }, 400);
    }

    const redirectUri = `${url.origin}/api/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) return json({ error: 'token_gagal' }, 400);
    const tokenData = await tokenRes.json();
    const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!userRes.ok) return json({ error: 'profil_gagal' }, 400);
    const profile = await userRes.json();

    const user = await upsertGoogleUser(env, profile);
    const sessionToken = randomToken();
    const tokenHash = await sha256(sessionToken);
    const sessionId = crypto.randomUUID();
    const expiresAt = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
    await env.DB.prepare(
      'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(sessionId, user.id, tokenHash, expiresAt, Date.now())
      .run();

    const secure = url.protocol === 'https:';
    const cookies = [
      cookieString('fostetik_session', sessionToken, SESSION_DAYS * 24 * 60 * 60, secure),
      `oauth_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`,
    ];
    return redirect('/user', 302, cookies);
  }

  if (path === '/api/auth/logout' && method === 'GET') {
    const token = getCookie(request, 'fostetik_session');
    if (token) {
      const hash = await sha256(token);
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run();
    }
    const secure = url.protocol === 'https:';
    return redirect('/', 302, [`fostetik_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`]);
  }

  if (path === '/api/user/me' && method === 'GET') {
    const user = await getSessionUser(request, env);
    if (!user) return json({ user: null }, 401);
    return json({ user: sanitizeUser(user) });
  }

  if (path === '/api/user/pro-request' && method === 'POST') {
    const user = await getSessionUser(request, env);
    if (!user) return json({ error: 'belum_login' }, 401);
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'data_tidak_valid' }, 400);
    }
    const plan = body.plan === 'tahunan' ? 'tahunan' : body.plan === 'bulanan' ? 'bulanan' : null;
    if (!plan || !body.name || !body.whatsapp || !body.email) {
      return json({ error: 'data_tidak_lengkap' }, 400);
    }
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO pro_requests (id, user_id, plan, name, whatsapp, email, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`
    )
      .bind(id, user.id, plan, String(body.name), String(body.whatsapp), String(body.email), Date.now())
      .run();
    return json({ ok: true, requestId: id });
  }

  if (path === '/api/admin/users' && method === 'GET') {
    const user = await getSessionUser(request, env);
    if (!isAdmin(user, env)) return json({ error: 'akses_ditolak' }, 403);
    const result = await env.DB.prepare(
      `SELECT u.id, u.email, u.name, u.whatsapp, u.plan, u.plan_started_at, u.plan_expires_at,
              u.quota_limit, u.quota_used, u.created_at,
              (SELECT status FROM pro_requests WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1) AS request_status,
              (SELECT plan FROM pro_requests WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1) AS request_plan,
              (SELECT id FROM pro_requests WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1) AS request_id
       FROM users u ORDER BY u.created_at DESC`
    ).all();
    return json({ users: result.results || [] });
  }

  if (path === '/api/admin/verify' && method === 'POST') {
    const user = await getSessionUser(request, env);
    if (!isAdmin(user, env)) return json({ error: 'akses_ditolak' }, 403);
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'data_tidak_valid' }, 400);
    }
    const requestId = body.requestId;
    if (!requestId) return json({ error: 'request_id_kosong' }, 400);

    const reqRow = await env.DB.prepare('SELECT * FROM pro_requests WHERE id = ?').bind(requestId).first();
    if (!reqRow || reqRow.status !== 'pending') return json({ error: 'request_tidak_valid' }, 400);

    const now = Date.now();
    const isYearly = reqRow.plan === 'tahunan';
    const expires = now + (isYearly ? 365 : 30) * 24 * 60 * 60 * 1000;

    await env.DB.prepare(
      `UPDATE pro_requests SET status = 'verified', verified_at = ?, verified_by = ? WHERE id = ?`
    )
      .bind(now, user.email, requestId)
      .run();

    await env.DB.prepare(
      `UPDATE users SET plan = ?, plan_started_at = ?, plan_expires_at = ?, quota_limit = 2000, quota_used = 0, whatsapp = COALESCE(whatsapp, ?), updated_at = ? WHERE id = ?`
    )
      .bind(isYearly ? 'pro_yearly' : 'pro_monthly', now, expires, reqRow.whatsapp, now, reqRow.user_id)
      .run();

    return json({ ok: true });
  }

  return json({ error: 'tidak_ditemukan' }, 404);
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);

      if (url.hostname === 'fostetik.arfijowo.workers.dev') {
        url.protocol = 'https:';
        url.hostname = 'fostetik.biz.id';
        return Response.redirect(url.toString(), 301);
      }

      if (url.pathname.startsWith('/api/')) {
        return handleApi(request, env, url);
      }

      if (url.pathname === '/user' || url.pathname === '/user/') {
        const res = await env.ASSETS.fetch(new Request(new URL('/user.html', request.url), { method: 'GET' }));
        const headers = new Headers(res.headers);
        headers.set('X-FOSTETIK-WORKER', 'user-v2');
        return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
      }

      if (url.pathname === '/admin' || url.pathname === '/admin/') {
        const res = await env.ASSETS.fetch(new Request(new URL('/admin.html', request.url), { method: 'GET' }));
        const headers = new Headers(res.headers);
        headers.set('X-FOSTETIK-WORKER', 'admin-v2');
        return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
      }

      return env.ASSETS.fetch(request);
    } catch (err) {
      return new Response(
        JSON.stringify({ error: 'worker_exception', message: String(err && err.message ? err.message : err), stack: err && err.stack ? err.stack : null }),
        { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }
  },
};