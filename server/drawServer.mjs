import http from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

// Server-only configuration (NEVER expose DRAW_WEBSITE_TOKEN to client/Vite)
const PORT = Number(process.env.DRAW_SERVER_PORT || 3106);
const API_BASE_URL = (process.env.RAFFLE_API_URL || 'https://ntaxi-campaign.st-soft.eu').replace(/\/+$/, '');
const DRAW_WEBSITE_TOKEN =
  process.env.DRAW_WEBSITE_TOKEN ||
  'b7b2567b271973c1391304e2a955bd193710c37b7e40e66cbca4f0e9274acc83';
const DRAW_AUDIENCE = process.env.DRAW_AUDIENCE || 'https://6106.bg';

// Allowed Origins for Monitor handoff POST /tombola/draw
const MONITOR_ALLOWED_ORIGINS = (
  process.env.MONITOR_ALLOWED_ORIGINS ||
  'https://localhost:7019,https://ntaxi-campaign.st-soft.eu'
)
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

// Allowed Origins for in-session browser API calls (/api/draw/*)
const SITE_ALLOWED_ORIGINS = (
  process.env.SITE_ALLOWED_ORIGINS ||
  'https://6106.bg,https://www.6106.bg,http://localhost:5173,http://127.0.0.1:5173,http://localhost:3106'
)
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const IS_LOCAL_INSECURE = process.env.ALLOW_INSECURE_LOCAL_COOKIE === 'true';
const COOKIE_NAME = IS_LOCAL_INSECURE ? 'ntaxi-draw' : '__Host-ntaxi-draw';
const MAX_SESSION_MS = 15 * 60 * 1000; // 15 minutes max

/**
 * In-memory server session store.
 * Key: random sessionId (cookie value)
 * Value: { sessionToken, csrfToken, session, expiresAtMs }
 */
const sessions = new Map();

// Periodically purge expired sessions
setInterval(() => {
  const now = Date.now();
  for (const [sid, data] of sessions.entries()) {
    if (data.expiresAtMs <= now) {
      sessions.delete(sid);
    }
  }
}, 60 * 1000).unref();

function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function buildCookieHeader(value, maxAgeSeconds) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (!IS_LOCAL_INSECURE) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function clearSessionAndCookie(res, sessionId) {
  if (sessionId) sessions.delete(sessionId);
  res.setHeader('Set-Cookie', buildCookieHeader('', 0));
}

function setSecurityHeaders(res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
}

function sendHtml(res, statusCode, html) {
  setSecurityHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}

function sendJson(res, statusCode, payload) {
  setSecurityHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function renderAccessErrorHtml(message) {
  return `<!doctype html>
<html lang="bg">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>Достъпът е отказан | Ен Такси 6106</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 24px; }
    .card { max-width: 460px; width: 100%; background: #1e293b; border: 2px solid #FED500; border-radius: 8px; padding: 32px; text-align: center; box-shadow: 0 20px 40px rgba(0,0,0,0.4); }
    .badge { display: inline-block; background: #FED500; color: #2A3182; font-weight: 800; font-size: 12px; padding: 4px 12px; border-radius: 999px; text-transform: uppercase; margin-bottom: 16px; }
    h1 { font-size: 20px; margin: 0 0 12px; color: #ffffff; }
    p { font-size: 15px; color: #cbd5e1; line-height: 1.5; margin: 0; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">Ен Такси 6106 • Защитен достъп</div>
    <h1>Достъпът е отказан</h1>
    <p>${message}</p>
  </div>
</body>
</html>`;
}

function readBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function safeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function getValidSession(req) {
  const cookies = parseCookies(req.headers.cookie);
  const sessionId = cookies[COOKIE_NAME];
  if (!sessionId) return { sessionId: null, record: null };

  const record = sessions.get(sessionId);
  if (!record) return { sessionId, record: null };

  if (record.expiresAtMs <= Date.now()) {
    sessions.delete(sessionId);
    return { sessionId, record: null };
  }
  return { sessionId, record };
}

function sanitizeSessionForClient(session) {
  if (!session || typeof session !== 'object') return null;
  return {
    campaignId: session.campaignId,
    taxiCompanyId: session.taxiCompanyId,
    campaignName: session.campaignName,
    administratorId: session.administratorId,
    expiresAtUtc: session.expiresAtUtc,
    campaignCompleted: Boolean(session.campaignCompleted),
    rounds: Array.isArray(session.rounds) ? session.rounds : [],
  };
}

async function callCampaignApi(endpointPath, { sessionToken, body } = {}) {
  if (!DRAW_WEBSITE_TOKEN) {
    throw new Error('DRAW_WEBSITE_TOKEN is not configured on the server.');
  }

  const headers = {
    Authorization: `Bearer ${DRAW_WEBSITE_TOKEN}`,
    'X-Draw-Audience': DRAW_AUDIENCE,
    'Content-Type': 'application/json',
  };
  if (sessionToken) {
    headers['X-Draw-Session'] = sessionToken;
  }

  const res = await fetch(`${API_BASE_URL}${endpointPath}`, {
    method: 'POST',
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  return { ok: res.ok, status: res.status, data };
}

function validateOrigin(req, allowedList) {
  const origin = req.headers.origin;
  if (!origin) return false;
  return allowedList.includes(origin.replace(/\/+$/, ''));
}

function validateSessionRequest(req, res, { requireCsrf = false } = {}) {
  if (!validateOrigin(req, SITE_ALLOWED_ORIGINS)) {
    sendJson(res, 403, { status: 'error', message: 'Неразрешен Origin.' });
    return null;
  }

  const { sessionId, record } = getValidSession(req);
  if (!record) {
    clearSessionAndCookie(res, sessionId);
    sendJson(res, 401, {
      status: 'error',
      message: 'Сесията е невалидна или е изтекла. Отворете страницата от Monitor.',
    });
    return null;
  }

  if (requireCsrf) {
    const csrfHeader = req.headers['x-csrf-token'];
    if (!csrfHeader || !safeCompare(String(csrfHeader), record.csrfToken)) {
      sendJson(res, 403, { status: 'error', message: 'Невалиден или липсващ CSRF токен.' });
      return null;
    }
  }

  return { sessionId, record };
}

// 1. POST /tombola/draw — Handoff from Monitor
async function handleDrawHandoffPost(req, res) {
  if (!validateOrigin(req, MONITOR_ALLOWED_ORIGINS)) {
    sendHtml(
      res,
      403,
      renderAccessErrorHtml('Неразрешен източник на заявката. Отворете страницата от Monitor.')
    );
    return;
  }

  const contentType = (req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('application/x-www-form-urlencoded')) {
    sendHtml(
      res,
      400,
      renderAccessErrorHtml('Невалиден формат на заявката. Отворете страницата от Monitor.')
    );
    return;
  }

  let drawCode = '';
  try {
    const raw = await readBody(req);
    const params = new URLSearchParams(raw);
    drawCode = (params.get('drawCode') || '').trim();
  } catch {
    sendHtml(res, 400, renderAccessErrorHtml('Грешка при прочитане на заявката.'));
    return;
  }

  if (!drawCode) {
    sendHtml(
      res,
      403,
      renderAccessErrorHtml('Достъпът е невалиден или е изтекъл. Отворете страницата от Monitor.')
    );
    return;
  }

  try {
    const apiRes = await callCampaignApi('/raffle/draw-session/exchange', {
      body: { code: drawCode },
    });

    if (!apiRes.ok || !apiRes.data?.sessionToken || !apiRes.data?.session) {
      sendHtml(
        res,
        403,
        renderAccessErrorHtml('Достъпът е невалиден или е изтекъл. Отворете страницата от Monitor.')
      );
      return;
    }

    const { sessionToken, session } = apiRes.data;
    const apiExpiresMs = session.expiresAtUtc ? new Date(session.expiresAtUtc).getTime() : 0;
    const now = Date.now();
    const maxAllowedMs = now + MAX_SESSION_MS;
    const expiresAtMs =
      apiExpiresMs > now ? Math.min(apiExpiresMs, maxAllowedMs) : maxAllowedMs;
    const maxAgeSec = Math.max(1, Math.floor((expiresAtMs - now) / 1000));

    const sessionId = randomBytes(32).toString('hex');
    const csrfToken = randomBytes(32).toString('hex');

    sessions.set(sessionId, {
      sessionToken,
      csrfToken,
      session,
      expiresAtMs,
    });

    setSecurityHeaders(res);
    res.setHeader('Set-Cookie', buildCookieHeader(sessionId, maxAgeSec));
    res.writeHead(303, { Location: '/tombola/draw' });
    res.end();
  } catch {
    sendHtml(
      res,
      502,
      renderAccessErrorHtml('Временна грешка при проверка на достъпа. Опитайте отново от Monitor.')
    );
  }
}

// 2. GET /tombola/draw — Protected page
async function handleDrawPageGet(req, res) {
  const { sessionId, record } = getValidSession(req);
  if (!record) {
    clearSessionAndCookie(res, sessionId);
    sendHtml(
      res,
      403,
      renderAccessErrorHtml('Достъпът е невалиден или е изтекъл. Отворете страницата от Monitor.')
    );
    return;
  }

  try {
    const stateRes = await callCampaignApi('/raffle/draw-session/state', {
      sessionToken: record.sessionToken,
    });

    if (stateRes.status === 401) {
      clearSessionAndCookie(res, sessionId);
      sendHtml(
        res,
        401,
        renderAccessErrorHtml('Сесията е изтекла. Отворете страницата отново от Monitor.')
      );
      return;
    }

    if (stateRes.ok && stateRes.data) {
      record.session = stateRes.data.session || stateRes.data;
    }
  } catch {
    // If state check fails due to transient network, let the React app handle /api/draw/state
  }

  const indexPath = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(indexPath)) {
    sendHtml(
      res,
      500,
      renderAccessErrorHtml('Приложението не е компилирано (липсва dist/index.html).')
    );
    return;
  }

  const html = fs.readFileSync(indexPath, 'utf8');
  sendHtml(res, 200, html);
}

// 3. GET /api/draw/state
async function handleApiStateGet(req, res) {
  if (!validateOrigin(req, SITE_ALLOWED_ORIGINS)) {
    // Allow same-origin GET without Origin header when loaded directly from browser
    const referer = req.headers.referer || '';
    const isSameOrigin = SITE_ALLOWED_ORIGINS.some((o) => referer.startsWith(o));
    if (req.headers.origin || !isSameOrigin) {
      sendJson(res, 403, { status: 'error', message: 'Неразрешен достъп.' });
      return;
    }
  }

  const { sessionId, record } = getValidSession(req);
  if (!record) {
    clearSessionAndCookie(res, sessionId);
    sendJson(res, 401, {
      status: 'error',
      message: 'Достъпът е невалиден или е изтекъл. Отворете страницата от Monitor.',
    });
    return;
  }

  try {
    const apiRes = await callCampaignApi('/raffle/draw-session/state', {
      sessionToken: record.sessionToken,
    });

    if (apiRes.status === 401) {
      clearSessionAndCookie(res, sessionId);
      sendJson(res, 401, {
        status: 'error',
        message: 'Сесията е изтекла. Отворете страницата отново от Monitor.',
      });
      return;
    }

    if (!apiRes.ok) {
      sendJson(res, apiRes.status, {
        status: 'error',
        message: apiRes.data?.message || 'Грешка при зареждане на състоянието.',
      });
      return;
    }

    const latestSession = apiRes.data?.session || apiRes.data;
    record.session = latestSession;

    sendJson(res, 200, {
      status: 'success',
      csrfToken: record.csrfToken,
      session: sanitizeSessionForClient(latestSession),
    });
  } catch {
    sendJson(res, 502, { status: 'error', message: 'Грешка при връзка с рекламното API.' });
  }
}

// 4. POST /api/draw/shuffle
async function handleApiShufflePost(req, res) {
  const ctx = validateSessionRequest(req, res, { requireCsrf: true });
  if (!ctx) return;
  const { sessionId, record } = ctx;

  let bodyJson = {};
  try {
    const raw = await readBody(req);
    bodyJson = raw ? JSON.parse(raw) : {};
  } catch {
    sendJson(res, 400, { status: 'error', message: 'Невалидно JSON тяло.' });
    return;
  }

  const requestId = typeof bodyJson.requestId === 'string' ? bodyJson.requestId.trim() : '';
  if (!requestId) {
    sendJson(res, 400, { status: 'error', message: 'Липсва requestId.' });
    return;
  }

  try {
    const apiRes = await callCampaignApi('/raffle/draw-session/shuffle', {
      sessionToken: record.sessionToken,
      body: { requestId },
    });

    if (apiRes.status === 401) {
      clearSessionAndCookie(res, sessionId);
      sendJson(res, 401, {
        status: 'error',
        message: 'Сесията е изтекла. Отворете страницата отново от Monitor.',
      });
      return;
    }

    if (!apiRes.ok) {
      sendJson(res, apiRes.status, {
        status: 'error',
        message: apiRes.data?.message || 'Грешка при разбъркване.',
      });
      return;
    }

    sendJson(res, 200, {
      status: 'success',
      ...apiRes.data,
    });
  } catch {
    sendJson(res, 502, { status: 'error', message: 'Грешка при връзка с рекламното API.' });
  }
}

// 5. POST /api/draw/finish
async function handleApiFinishPost(req, res) {
  const ctx = validateSessionRequest(req, res, { requireCsrf: true });
  if (!ctx) return;
  const { sessionId, record } = ctx;

  let bodyJson = {};
  try {
    const raw = await readBody(req);
    bodyJson = raw ? JSON.parse(raw) : {};
  } catch {
    sendJson(res, 400, { status: 'error', message: 'Невалидно JSON тяло.' });
    return;
  }

  const roundId = bodyJson.roundId !== undefined && bodyJson.roundId !== null ? String(bodyJson.roundId).trim() : '';
  if (!roundId) {
    sendJson(res, 400, { status: 'error', message: 'Липсва roundId.' });
    return;
  }

  try {
    const apiRes = await callCampaignApi('/raffle/draw-session/finish', {
      sessionToken: record.sessionToken,
      body: { roundId },
    });

    if (apiRes.status === 401) {
      clearSessionAndCookie(res, sessionId);
      sendJson(res, 401, {
        status: 'error',
        message: 'Сесията е изтекла. Отворете страницата отново от Monitor.',
      });
      return;
    }

    if (!apiRes.ok) {
      sendJson(res, apiRes.status, {
        status: 'error',
        message: apiRes.data?.message || 'Грешка при потвърждаване на победителя.',
      });
      return;
    }

    sendJson(res, 200, {
      status: 'success',
      ...apiRes.data,
    });
  } catch {
    sendJson(res, 502, { status: 'error', message: 'Мрежова грешка при потвърждаване.' });
  }
}

// 6. POST /api/draw/logout
async function handleApiLogoutPost(req, res) {
  const ctx = validateSessionRequest(req, res, { requireCsrf: true });
  if (!ctx) return;
  const { sessionId, record } = ctx;

  try {
    await callCampaignApi('/raffle/draw-session/logout', {
      sessionToken: record.sessionToken,
    });
  } catch {
    // Even if upstream logout fails, clear local session & cookie
  }

  clearSessionAndCookie(res, sessionId);
  sendJson(res, 200, { status: 'success', message: 'Успешен изход.' });
}

export function createDrawServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (pathname === '/tombola/draw') {
      if (req.method === 'POST') {
        await handleDrawHandoffPost(req, res);
        return;
      }
      if (req.method === 'GET') {
        await handleDrawPageGet(req, res);
        return;
      }
      setSecurityHeaders(res);
      res.writeHead(405, { Allow: 'GET, POST' });
      res.end('Method Not Allowed');
      return;
    }

    if (pathname === '/api/draw/state' && req.method === 'GET') {
      await handleApiStateGet(req, res);
      return;
    }

    if (pathname === '/api/draw/shuffle' && req.method === 'POST') {
      await handleApiShufflePost(req, res);
      return;
    }

    if (pathname === '/api/draw/finish' && req.method === 'POST') {
      await handleApiFinishPost(req, res);
      return;
    }

    if (pathname === '/api/draw/logout' && req.method === 'POST') {
      await handleApiLogoutPost(req, res);
      return;
    }

    setSecurityHeaders(res);
    res.writeHead(404);
    res.end('Not Found');
  });
}

// Start server when executed directly
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createDrawServer();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[draw-server] Listening on http://127.0.0.1:${PORT}`);
  });
}
