'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const db = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const SESSION_COOKIE = 'zozh_session';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

const ALLOWED_STATIC_FILES = new Set([
  'index.html',
  'auth.html',
  'routine.html',
  'nutrition.html',
  'workouts.html',
  'sleep.html',
  'progress.html',
  'settings.html',
  'styles.css',
  'app.js'
]);

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    if (key) cookies[key] = val;
  }
  return cookies;
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function buildSessionCookie(token, maxAgeSeconds = 7 * 24 * 60 * 60) {
  const secure = process.env.VERCEL ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}${secure}`;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalSize = 0;
    const MAX_SIZE = 2 * 1024 * 1024; // 2 MB

    req.on('data', chunk => {
      totalSize += chunk.length;
      if (totalSize > MAX_SIZE) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed);
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });

    req.on('error', err => reject(err));
  });
}

async function handleAuthApi(req, res, pathname) {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE];

  if (req.method === 'GET' && pathname === '/api/auth/me') {
    const user = await db.getUserBySessionToken(token);
    if (!user) {
      sendJson(res, 401, { error: 'Не авторизован' });
      return;
    }
    sendJson(res, 200, { user });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/auth/register') {
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (name.length < 2) {
      sendJson(res, 400, { error: 'Укажите имя (минимум 2 символа)' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      sendJson(res, 400, { error: 'Укажите корректный email' });
      return;
    }
    if (password.length < 6) {
      sendJson(res, 400, { error: 'Пароль должен содержать минимум 6 символов' });
      return;
    }

    const user = await db.createUser({ email, name, password });
    const session = await db.createSession(user.id);
    sendJson(res, 201, { user }, { 'Set-Cookie': buildSessionCookie(session.token) });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!email || !password) {
      sendJson(res, 400, { error: 'Введите email и пароль' });
      return;
    }

    const user = await db.authenticateUser({ email, password });
    if (!user) {
      sendJson(res, 401, { error: 'Неверный email или пароль' });
      return;
    }

    const session = await db.createSession(user.id);
    sendJson(res, 200, { user }, { 'Set-Cookie': buildSessionCookie(session.token) });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/auth/logout') {
    await db.deleteSession(token);
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': buildSessionCookie('', 0) });
    return;
  }

  sendJson(res, 404, { error: 'Auth endpoint not found' });
}

async function handleApi(req, res, pathname) {
  try {
    if (req.method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, { ok: true, db: db.isTurso ? 'turso' : 'sqlite' });
      return;
    }

    if (pathname.startsWith('/api/auth/')) {
      await handleAuthApi(req, res, pathname);
      return;
    }

    const cookies = parseCookies(req);
    const user = await db.getUserBySessionToken(cookies[SESSION_COOKIE]);
    if (!user) {
      sendJson(res, 401, { error: 'Требуется авторизация' });
      return;
    }

    const userId = user.id;

    if (req.method === 'GET' && pathname === '/api/state') {
      sendJson(res, 200, await db.getFullState(userId));
      return;
    }

    if (req.method === 'PUT' && pathname === '/api/state') {
      const body = await readJsonBody(req);
      if (!body || typeof body !== 'object' || !body.profile) {
        sendJson(res, 400, { error: 'Invalid state payload' });
        return;
      }
      await db.replaceFullState(userId, body);
      sendJson(res, 200, await db.getFullState(userId));
      return;
    }

    if (req.method === 'DELETE' && pathname === '/api/state') {
      await db.resetAllData(userId);
      sendJson(res, 200, await db.getFullState(userId));
      return;
    }

    if (req.method === 'PUT' && pathname === '/api/profile') {
      const body = await readJsonBody(req);
      await db.updateProfile(userId, body);
      const state = await db.getFullState(userId);
      sendJson(res, 200, { ok: true, profile: state.profile });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/habits/items') {
      const body = await readJsonBody(req);
      if (!body.title || typeof body.title !== 'string') {
        sendJson(res, 400, { error: 'Habit title is required' });
        return;
      }
      const item = {
        id: String(body.id || `h_${Date.now()}`),
        time: String(body.time || '09:00'),
        title: body.title.trim()
      };
      await db.addHabitItem(userId, item);
      sendJson(res, 201, item);
      return;
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/habits/items/')) {
      const id = decodeURIComponent(pathname.slice('/api/habits/items/'.length));
      const body = await readJsonBody(req);
      if (!body.time) {
        sendJson(res, 400, { error: 'Time is required' });
        return;
      }
      await db.updateHabitItemTime(userId, id, String(body.time));
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/habits/items/')) {
      const id = decodeURIComponent(pathname.slice('/api/habits/items/'.length));
      await db.deleteHabitItem(userId, id);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'PUT' && pathname.startsWith('/api/habits/logs/')) {
      const date = decodeURIComponent(pathname.slice('/api/habits/logs/'.length));
      const body = await readJsonBody(req);
      if (!Array.isArray(body.completed)) {
        sendJson(res, 400, { error: 'completed array is required' });
        return;
      }
      await db.setHabitLogsForDate(userId, date, body.completed);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/meals') {
      const body = await readJsonBody(req);
      if (!body.date || !body.name) {
        sendJson(res, 400, { error: 'date and name are required' });
        return;
      }
      const id = await db.addMeal(userId, String(body.date), body);
      sendJson(res, 201, { id });
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/meals/')) {
      const id = Number(pathname.slice('/api/meals/'.length));
      if (!Number.isFinite(id)) {
        sendJson(res, 400, { error: 'Invalid meal id' });
        return;
      }
      await db.deleteMeal(userId, id);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'PUT' && pathname.startsWith('/api/water/')) {
      const date = decodeURIComponent(pathname.slice('/api/water/'.length));
      const body = await readJsonBody(req);
      await db.setWater(userId, date, body.amount);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/workouts') {
      const body = await readJsonBody(req);
      if (!body.date || !body.type || !body.duration) {
        sendJson(res, 400, { error: 'date, type and duration are required' });
        return;
      }
      const id = await db.addWorkout(userId, String(body.date), body);
      sendJson(res, 201, { id });
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/workouts/')) {
      const id = Number(pathname.slice('/api/workouts/'.length));
      if (!Number.isFinite(id)) {
        sendJson(res, 400, { error: 'Invalid workout id' });
        return;
      }
      await db.deleteWorkout(userId, id);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'PUT' && pathname.startsWith('/api/sleep/')) {
      const date = decodeURIComponent(pathname.slice('/api/sleep/'.length));
      const body = await readJsonBody(req);
      if (!body.bedtime || !body.wakeUp) {
        sendJson(res, 400, { error: 'bedtime and wakeUp are required' });
        return;
      }
      await db.upsertSleep(userId, date, body);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/sleep/')) {
      const date = decodeURIComponent(pathname.slice('/api/sleep/'.length));
      await db.deleteSleep(userId, date);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'PUT' && pathname === '/api/weight') {
      const body = await readJsonBody(req);
      if (!body.date || !Number.isFinite(Number(body.weight))) {
        sendJson(res, 400, { error: 'date and weight are required' });
        return;
      }
      await db.upsertWeight(userId, String(body.date), Number(body.weight));
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/weight/')) {
      const date = decodeURIComponent(pathname.slice('/api/weight/'.length));
      await db.deleteWeight(userId, date);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/measurements') {
      const body = await readJsonBody(req);
      if (!body.date) {
        sendJson(res, 400, { error: 'date is required' });
        return;
      }
      const id = await db.addMeasurement(userId, body);
      sendJson(res, 201, { id });
      return;
    }

    sendJson(res, 404, { error: 'API endpoint not found' });
  } catch (err) {
    const status = err.statusCode || (err.message === 'Invalid JSON' ? 400 : 500);
    sendJson(res, status, { error: err.message || 'Internal Server Error' });
  }
}

function handleStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  if (!ALLOWED_STATIC_FILES.has(relativePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const filePath = path.join(__dirname, relativePath);
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(relativePath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

let dbInitPromise = null;
function ensureDbInitialized() {
  if (!dbInitPromise) {
    dbInitPromise = db.initDb();
  }
  return dbInitPromise;
}

async function startServer() {
  await ensureDbInitialized();

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      handleApi(req, res, url.pathname);
    } else {
      handleStatic(req, res, url.pathname);
    }
  });

  server.listen(PORT, HOST, () => {
    console.log(`ЗОЖ Трекер сервер запущен: http://${HOST}:${PORT}`);
    console.log(`База данных: ${db.isTurso ? 'Turso (libSQL)' : db.dbUrl}`);
  });
}

if (require.main === module) {
  startServer().catch(err => {
    console.error('Ошибка запуска сервера:', err);
    process.exit(1);
  });
}

module.exports = {
  handleApi,
  ensureDbInitialized
};
