import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import bcrypt from 'bcrypt';
import { sanitizeTags } from './src/lib/tags.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(ROOT, 'dist');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const ANSWERS_DIR = path.join(DATA_DIR, 'answers');
const DB_PATH = path.join(DATA_DIR, 'study.db');
const PORT = Number(process.env.PORT) || 4173;
const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const BCRYPT_ROUNDS = 10;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon'
};

const VENDOR_FILES = { 'marked.js': 'marked/lib/marked.esm.js' };
const VENDOR_DIRS = { mermaid: 'mermaid/dist' };

const SLUG = /^[a-z0-9-]+$/;

/* ==================== Database ==================== */

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL COLLATE NOCASE,
    email TEXT UNIQUE NOT NULL COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS answers (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    section_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    updated_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, section_id, question_id)
  );

  CREATE TABLE IF NOT EXISTS progress (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'not-started',
    starred INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, question_id)
  );

  CREATE TABLE IF NOT EXISTS notes (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question_id TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    updated_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, question_id)
  );

  CREATE TABLE IF NOT EXISTS answer_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    section_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    content TEXT NOT NULL,
    saved_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_answer_history_lookup
    ON answer_history(user_id, section_id, question_id, saved_at DESC);

  CREATE TABLE IF NOT EXISTS question_tags (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    section_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    tags TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, section_id, question_id)
  );
`);

const HISTORY_KEEP = 50;

const stmts = {
  insertUser: db.prepare('INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)'),
  findUserByUsername: db.prepare('SELECT * FROM users WHERE username = ?'),
  findUserByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
  insertSession: db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)'),
  findSession: db.prepare('SELECT s.*, u.id as uid, u.username, u.email FROM sessions s JOIN users u ON s.user_id = u.id WHERE s.token = ? AND s.expires_at > datetime(\'now\')'),
  deleteSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
  cleanExpiredSessions: db.prepare('DELETE FROM sessions WHERE expires_at <= datetime(\'now\')'),

  getAnswer: db.prepare('SELECT content FROM answers WHERE user_id = ? AND section_id = ? AND question_id = ?'),
  upsertAnswer: db.prepare(`INSERT INTO answers (user_id, section_id, question_id, content, updated_at)
    VALUES (?, ?, ?, ?, datetime('now'))
    ON CONFLICT(user_id, section_id, question_id) DO UPDATE SET content = excluded.content, updated_at = datetime('now')`),
  getUserAnswers: db.prepare('SELECT section_id, question_id, content FROM answers WHERE user_id = ?'),

  insertAnswerHistory: db.prepare(`INSERT INTO answer_history (user_id, section_id, question_id, content, saved_at)
    VALUES (?, ?, ?, ?, datetime('now'))`),
  getAnswerHistory: db.prepare(`SELECT id, content, saved_at FROM answer_history
    WHERE user_id = ? AND section_id = ? AND question_id = ?
    ORDER BY saved_at DESC LIMIT ?`),
  getAnswerHistoryById: db.prepare(`SELECT id, content, saved_at FROM answer_history
    WHERE id = ? AND user_id = ? AND section_id = ? AND question_id = ?`),
  pruneAnswerHistory: db.prepare(`DELETE FROM answer_history WHERE id IN (
    SELECT id FROM answer_history
    WHERE user_id = ? AND section_id = ? AND question_id = ?
    ORDER BY saved_at DESC LIMIT -1 OFFSET ?
  )`),

  upsertProgress: db.prepare(`INSERT INTO progress (user_id, question_id, status, starred)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, question_id) DO UPDATE SET status = excluded.status, starred = excluded.starred`),
  getUserProgress: db.prepare('SELECT question_id, status, starred FROM progress WHERE user_id = ?'),
  deleteUserProgress: db.prepare('DELETE FROM progress WHERE user_id = ?'),

  upsertNote: db.prepare(`INSERT INTO notes (user_id, question_id, content, updated_at)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(user_id, question_id) DO UPDATE SET content = excluded.content, updated_at = datetime('now')`),
  getUserNotes: db.prepare('SELECT question_id, content FROM notes WHERE user_id = ?'),

  upsertTags: db.prepare(`INSERT INTO question_tags (user_id, section_id, question_id, tags, updated_at)
    VALUES (?, ?, ?, ?, datetime('now'))
    ON CONFLICT(user_id, section_id, question_id) DO UPDATE SET tags = excluded.tags, updated_at = datetime('now')`),
  getUserTags: db.prepare('SELECT section_id, question_id, tags FROM question_tags WHERE user_id = ?'),
};

// Clean expired sessions on startup
stmts.cleanExpiredSessions.run();

function snapshotAnswerBeforeSave(userId, sectionId, questionId, nextContent) {
  const row = stmts.getAnswer.get(userId, sectionId, questionId);
  if (!row) return;
  const prev = row.content.trimEnd();
  const next = nextContent.trimEnd();
  if (!prev || prev === next) return;
  stmts.insertAnswerHistory.run(userId, sectionId, questionId, row.content);
  stmts.pruneAnswerHistory.run(userId, sectionId, questionId, HISTORY_KEEP);
}

/* ==================== Helpers ==================== */

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store'
  });
  res.end(payload);
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw err;
  }
}

async function readSeedIntro(sectionId) {
  try {
    return await fs.readFile(path.join(DATA_DIR, 'intros', `${sectionId}.md`), 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return '';
    throw err;
  }
}

async function readSeedAnswer(sectionId, questionId) {
  try {
    return await fs.readFile(path.join(ANSWERS_DIR, sectionId, `${questionId}.md`), 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return '';
    throw err;
  }
}

function readBody(req, limitBytes = 2_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_MS).toISOString();
  stmts.insertSession.run(token, userId, expiresAt);
  return { token, expiresAt };
}

function setSessionCookie(res, token) {
  const maxAge = SESSION_MAX_AGE_MS / 1000;
  res.setHeader('Set-Cookie', `session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const pair of cookieHeader.split(';')) {
    const [name, ...rest] = pair.trim().split('=');
    if (name) cookies[name.trim()] = rest.join('=').trim();
  }
  return cookies;
}

function getSessionUser(req) {
  const cookies = parseCookies(req.headers.cookie);
  if (!cookies.session) return null;
  const row = stmts.findSession.get(cookies.session);
  if (!row) return null;
  return { id: row.uid, username: row.username, email: row.email, sessionToken: cookies.session };
}

/* ==================== Seed answers for new user ==================== */

async function seedAnswersForUser(userId) {
  const sections = await readJson(path.join(DATA_DIR, 'sections.json'), []);
  const rows = [];
  for (const section of sections) {
    const questions = await readJson(path.join(DATA_DIR, 'questions', `${section.id}.json`), []);
    for (const q of questions) {
      const content = await readSeedAnswer(section.id, q.id);
      if (content) rows.push({ sectionId: section.id, questionId: q.id, content });
    }
  }
  const bulkInsert = db.transaction((items) => {
    for (const r of items) {
      stmts.upsertAnswer.run(userId, r.sectionId, r.questionId, r.content);
    }
  });
  bulkInsert(rows);
}

/* ==================== Build bundle for a user ==================== */

async function buildBundle(userId) {
  const sections = await readJson(path.join(DATA_DIR, 'sections.json'), []);

  const answerMap = new Map();
  const tagMap = new Map();
  const progress = {};
  const notes = {};

  if (userId) {
    for (const row of stmts.getUserAnswers.all(userId)) {
      answerMap.set(`${row.section_id}/${row.question_id}`, row.content);
    }
    for (const row of stmts.getUserProgress.all(userId)) {
      progress[row.question_id] = { status: row.status, starred: Boolean(row.starred) };
    }
    for (const row of stmts.getUserNotes.all(userId)) {
      notes[row.question_id] = row.content;
    }
    for (const row of stmts.getUserTags.all(userId)) {
      try {
        tagMap.set(`${row.section_id}/${row.question_id}`, sanitizeTags(JSON.parse(row.tags)));
      } catch {
        // ignore malformed overlay
      }
    }
  }

  const loaded = [];
  for (const section of sections) {
    const questions = await readJson(path.join(DATA_DIR, 'questions', `${section.id}.json`), []);
    const withAnswers = [];
    for (const q of questions) {
      const key = `${section.id}/${q.id}`;
      let answer = answerMap.get(key);
      if (answer === undefined) {
        answer = await readSeedAnswer(section.id, q.id);
      } else if (typeof answer === 'string' && answer.includes('[(("')) {
        answer = answer.replace(/\[\(\("/g, '[("').replace(/"\)\)\]/g, '")]');
      }
      const tags = tagMap.get(key) ?? sanitizeTags(q.tags || q.keywords || []);
      withAnswers.push({ ...q, answer, tags });
    }
    loaded.push({ ...section, intro: await readSeedIntro(section.id), questions: withAnswers });
  }

  return { sections: loaded, progress, notes, generatedAt: new Date().toISOString() };
}

/* ==================== Static files ==================== */

async function serveStatic(req, res, urlPath) {
  // Vendor files from node_modules (used by the old public/ app; Vite bundles these in dist/)
  if (urlPath.startsWith('/vendor/')) {
    const rest = urlPath.slice('/vendor/'.length);
    if (VENDOR_FILES[rest]) {
      return sendFile(res, path.join(ROOT, 'node_modules', VENDOR_FILES[rest]));
    }
    const [dirKey, ...tail] = rest.split('/');
    const dir = VENDOR_DIRS[dirKey];
    if (!dir || tail.length === 0) return json(res, 404, { error: 'Unknown vendor asset' });
    const base = path.join(ROOT, 'node_modules', dir);
    const resolved = path.resolve(base, tail.join('/'));
    if (!resolved.startsWith(base + path.sep)) return json(res, 403, { error: 'Forbidden' });
    return sendFile(res, resolved);
  }

  // Try dist/ first (Vite production build), then public/ (legacy)
  for (const dir of [DIST_DIR, PUBLIC_DIR]) {
    const relative = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath.slice(1));
    const resolved = path.resolve(dir, relative);
    if (!resolved.startsWith(dir + path.sep) && resolved !== dir) continue;
    try {
      await fs.access(resolved);
      return await sendFile(res, resolved);
    } catch { /* try next */ }
  }

  // SPA fallback: serve dist/index.html for client-side routes
  const spaFallback = path.join(DIST_DIR, 'index.html');
  try {
    await fs.access(spaFallback);
    return await sendFile(res, spaFallback);
  } catch { /* no dist build */ }

  return json(res, 404, { error: 'Not found' });
}

async function sendFile(res, file) {
  try {
    const contents = await fs.readFile(file);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Content-Length': contents.length,
      'Cache-Control': 'no-store'
    });
    res.end(contents);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'EISDIR') {
      return json(res, 404, { error: 'Not found' });
    }
    throw err;
  }
}

/* ==================== Request handler ==================== */

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const segments = url.pathname.split('/').filter(Boolean);

    // Static files: no auth required
    if (segments[0] !== 'api') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return json(res, 405, { error: 'Method not allowed' });
      }
      return await serveStatic(req, res, url.pathname);
    }

    // Auth endpoints: no session required
    if (segments[1] === 'auth') {
      return await handleAuth(req, res, segments);
    }

    const user = getSessionUser(req);

    // Bundle is readable without auth (uses seed answers for guests)
    if (req.method === 'GET' && segments[1] === 'bundle') {
      return json(res, 200, await buildBundle(user?.id || null));
    }

    // All write routes require authentication
    if (!user) {
      return json(res, 401, { error: 'Not authenticated' });
    }

    if (segments[1] === 'answers' && segments.length === 4 && SLUG.test(segments[2]) && SLUG.test(segments[3])) {
      const [, , sectionId, questionId] = segments;

      if (req.method === 'PUT') {
        const { answer = '' } = JSON.parse(await readBody(req));
        if (typeof answer !== 'string') {
          return json(res, 400, { error: 'answer must be a string' });
        }
        const trimmed = answer.trimEnd();
        snapshotAnswerBeforeSave(user.id, sectionId, questionId, trimmed);
        stmts.upsertAnswer.run(user.id, sectionId, questionId, trimmed);
        return json(res, 200, { saved: true, savedAt: new Date().toISOString() });
      }
    }

    if (req.method === 'GET' && segments[1] === 'answers' && segments.length === 5 && segments[4] === 'history') {
      const [, , sectionId, questionId] = segments;
      if (!SLUG.test(sectionId) || !SLUG.test(questionId)) {
        return json(res, 400, { error: 'Invalid section or question id' });
      }
      const history = stmts.getAnswerHistory.all(user.id, sectionId, questionId, HISTORY_KEEP);
      return json(res, 200, {
        history: history.map((row) => ({
          id: row.id,
          savedAt: row.saved_at,
          preview: row.content.slice(0, 140).replace(/\s+/g, ' ').trim(),
          length: row.content.length,
        })),
      });
    }

    if (req.method === 'POST' && segments[1] === 'answers' && segments.length === 5 && segments[4] === 'restore') {
      const [, , sectionId, questionId] = segments;
      if (!SLUG.test(sectionId) || !SLUG.test(questionId)) {
        return json(res, 400, { error: 'Invalid section or question id' });
      }
      const { historyId } = JSON.parse(await readBody(req));
      if (!Number.isInteger(historyId)) {
        return json(res, 400, { error: 'historyId must be an integer' });
      }
      const row = stmts.getAnswerHistoryById.get(historyId, user.id, sectionId, questionId);
      if (!row) return json(res, 404, { error: 'History entry not found' });
      snapshotAnswerBeforeSave(user.id, sectionId, questionId, row.content);
      stmts.upsertAnswer.run(user.id, sectionId, questionId, row.content.trimEnd());
      return json(res, 200, { restored: true, answer: row.content, savedAt: new Date().toISOString() });
    }

    if (req.method === 'PUT' && segments[1] === 'notes' && segments.length === 3) {
      const questionId = segments[2];
      if (!SLUG.test(questionId)) {
        return json(res, 400, { error: 'Invalid question id' });
      }
      const { note = '' } = JSON.parse(await readBody(req));
      if (typeof note !== 'string') {
        return json(res, 400, { error: 'note must be a string' });
      }
      stmts.upsertNote.run(user.id, questionId, note);
      return json(res, 200, { saved: true, savedAt: new Date().toISOString() });
    }

    if (req.method === 'PUT' && segments[1] === 'tags' && segments.length === 4) {
      const [, , sectionId, questionId] = segments;
      if (!SLUG.test(sectionId) || !SLUG.test(questionId)) {
        return json(res, 400, { error: 'Invalid section or question id' });
      }
      const payload = JSON.parse(await readBody(req));
      const tags = sanitizeTags(payload?.tags);
      stmts.upsertTags.run(user.id, sectionId, questionId, JSON.stringify(tags));
      return json(res, 200, { saved: true, tags, savedAt: new Date().toISOString() });
    }

    if (req.method === 'PUT' && segments[1] === 'progress' && segments.length === 2) {
      const progressData = JSON.parse(await readBody(req));
      if (!progressData || typeof progressData !== 'object' || Array.isArray(progressData)) {
        return json(res, 400, { error: 'progress must be an object' });
      }
      const saveAll = db.transaction(() => {
        stmts.deleteUserProgress.run(user.id);
        for (const [qId, val] of Object.entries(progressData)) {
          stmts.upsertProgress.run(user.id, qId, val.status || 'not-started', val.starred ? 1 : 0);
        }
      });
      saveAll();
      return json(res, 200, { saved: true });
    }

    return json(res, 404, { error: 'Unknown endpoint' });
  } catch (err) {
    const status = err.status || 500;
    console.error(`${req.method} ${req.url} -> ${status}:`, err.message);
    if (!res.headersSent) json(res, status, { error: err.message });
    else res.end();
  }
});

/* ==================== Auth handler ==================== */

async function handleAuth(req, res, segments) {
  const action = segments[2];

  if (req.method === 'GET' && action === 'me') {
    const user = getSessionUser(req);
    if (!user) return json(res, 401, { error: 'Not authenticated' });
    return json(res, 200, { username: user.username, email: user.email });
  }

  if (req.method === 'POST' && action === 'register') {
    const { username, email, password } = JSON.parse(await readBody(req));
    if (!username || !email || !password) {
      return json(res, 400, { error: 'username, email and password are required' });
    }
    if (username.length < 2 || username.length > 30) {
      return json(res, 400, { error: 'Username must be 2-30 characters' });
    }
    if (password.length < 6) {
      return json(res, 400, { error: 'Password must be at least 6 characters' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json(res, 400, { error: 'Invalid email address' });
    }
    if (stmts.findUserByUsername.get(username)) {
      return json(res, 409, { error: 'Username already taken' });
    }
    if (stmts.findUserByEmail.get(email)) {
      return json(res, 409, { error: 'Email already registered' });
    }

    const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const result = stmts.insertUser.run(username, email, hash);
    const userId = result.lastInsertRowid;

    // Seed the new user's answers from file-based defaults
    await seedAnswersForUser(userId);

    const { token } = createSession(userId);
    setSessionCookie(res, token);
    return json(res, 201, { username, email });
  }

  if (req.method === 'POST' && action === 'login') {
    const { username, password } = JSON.parse(await readBody(req));
    if (!username || !password) {
      return json(res, 400, { error: 'username and password are required' });
    }
    const user = stmts.findUserByUsername.get(username);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return json(res, 401, { error: 'Invalid username or password' });
    }
    const { token } = createSession(user.id);
    setSessionCookie(res, token);
    return json(res, 200, { username: user.username, email: user.email });
  }

  if (req.method === 'POST' && action === 'logout') {
    const user = getSessionUser(req);
    if (user) stmts.deleteSession.run(user.sessionToken);
    clearSessionCookie(res);
    return json(res, 200, { ok: true });
  }

  return json(res, 404, { error: 'Unknown auth endpoint' });
}

/* ==================== Start ==================== */

server.listen(PORT, () => {
  console.log(`Study plan running at http://localhost:${PORT}`);
  console.log(`Database: ${path.relative(process.cwd(), DB_PATH)}`);
});
