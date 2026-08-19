import { DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES, handleImageOptimization } from 'vinext/server/image-optimization';
import handler from 'vinext/server/app-router-entry';
import seedBundle from '../src/generated-bundle.json';
import { sanitizeTags } from '../src/lib/tags.js';

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

type User = { id: string; username: string; email: string };

const SLUG = /^[a-z0-9-]+$/;
const HISTORY_KEEP = 50;
const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60;
const PBKDF2_ITERATIONS = 100_000;
const encoder = new TextEncoder();
let schemaReady: Promise<void> | null = null;

function json(body: unknown, status = 200, extraHeaders?: HeadersInit) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...extraHeaders } });
}

function cookieValue(request: Request, name: string): string | null {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const [rawKey, ...rest] = part.trim().split('=');
    if (rawKey === name) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return rest.join('=');
      }
    }
  }
  return null;
}

function toHex(bytes: Uint8Array) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  );
  return `pbkdf2:${PBKDF2_ITERATIONS}:${toHex(salt)}:${toHex(new Uint8Array(bits))}`;
}

async function verifyPassword(password: string, stored: string) {
  const [scheme, iter, saltHex, hashHex] = stored.split(':');
  if (scheme !== 'pbkdf2' || !iter || !saltHex || !hashHex) return false;
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromHex(saltHex), iterations: Number(iter), hash: 'SHA-256' },
    key,
    256,
  );
  return timingSafeEqual(new Uint8Array(bits), fromHex(hashHex));
}

function sessionCookie(token: string, maxAge: number, secure: boolean) {
  return `session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

async function getSessionUser(db: D1Database, request: Request): Promise<User | null> {
  const token = cookieValue(request, 'session');
  if (!token) return null;
  const row = await db.prepare(`
    SELECT u.id, u.username, u.email
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > datetime('now')
  `).bind(token).first<{ id: number; username: string; email: string }>();
  return row ? { id: String(row.id), username: row.username, email: row.email } : null;
}

function initializeSchema(db: D1Database) {
  if (!schemaReady) {
    schemaReady = db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS answers (
        user_id TEXT NOT NULL,
        section_id TEXT NOT NULL,
        question_id TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, section_id, question_id)
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS progress (
        user_id TEXT NOT NULL,
        question_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'not-started',
        starred INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, question_id)
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS notes (
        user_id TEXT NOT NULL,
        question_id TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, question_id)
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS answer_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        section_id TEXT NOT NULL,
        question_id TEXT NOT NULL,
        content TEXT NOT NULL,
        saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`),
      db.prepare(`CREATE INDEX IF NOT EXISTS idx_answer_history_lookup
        ON answer_history(user_id, section_id, question_id, saved_at DESC)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS question_tags (
        user_id TEXT NOT NULL,
        section_id TEXT NOT NULL,
        question_id TEXT NOT NULL,
        tags TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, section_id, question_id)
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        expires_at TEXT NOT NULL
      )`),
    ]).then(() => undefined).catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

async function readPayload(request: Request) {
  const size = Number(request.headers.get('content-length') || 0);
  if (size > 2_000_000) throw Object.assign(new Error('Payload too large'), { status: 413 });
  return request.json();
}

function healBrokenMermaid(content: string) {
  if (!content.includes('[(("')) return content;
  return content.replace(/\[\(\("/g, '[("').replace(/"\)\)\]/g, '")]');
}

async function buildBundle(db: D1Database, userId: string | null) {
  const sections = structuredClone(seedBundle.sections);
  const progress: Record<string, { status: string; starred: boolean }> = {};
  const notes: Record<string, string> = {};
  if (!userId) {
    for (const section of sections) {
      for (const question of section.questions) {
        question.tags = sanitizeTags(question.tags || question.keywords || []);
      }
    }
    return { sections, progress, notes, generatedAt: new Date().toISOString() };
  }

  const [answersResult, progressResult, notesResult, tagsResult] = await Promise.all([
    db.prepare('SELECT section_id, question_id, content FROM answers WHERE user_id = ?').bind(userId).all(),
    db.prepare('SELECT question_id, status, starred FROM progress WHERE user_id = ?').bind(userId).all(),
    db.prepare('SELECT question_id, content FROM notes WHERE user_id = ?').bind(userId).all(),
    db.prepare('SELECT section_id, question_id, tags FROM question_tags WHERE user_id = ?').bind(userId).all(),
  ]);

  const answers = new Map(
    (answersResult.results as Array<{ section_id: string; question_id: string; content: string }>).map((row) => [
      `${row.section_id}/${row.question_id}`,
      row.content,
    ]),
  );

  const tagOverrides = new Map<string, string[]>();
  for (const row of (tagsResult.results as Array<{ section_id: string; question_id: string; tags: string }>) || []) {
    try {
      tagOverrides.set(`${row.section_id}/${row.question_id}`, sanitizeTags(JSON.parse(row.tags)));
    } catch {
      // ignore malformed overlay
    }
  }

  for (const section of sections) {
    for (const question of section.questions) {
      const answer = answers.get(`${section.id}/${question.id}`);
      if (answer !== undefined) question.answer = healBrokenMermaid(answer);
      const overlay = tagOverrides.get(`${section.id}/${question.id}`);
      question.tags = overlay ?? sanitizeTags(question.tags || question.keywords || []);
    }
  }
  for (const row of progressResult.results as Array<{ question_id: string; status: string; starred: number }>) {
    progress[row.question_id] = { status: row.status, starred: Boolean(row.starred) };
  }
  for (const row of notesResult.results as Array<{ question_id: string; content: string }>) {
    notes[row.question_id] = row.content;
  }

  return { sections, progress, notes, generatedAt: new Date().toISOString() };
}

function publicUser(user: User) {
  return { username: user.username, email: user.email };
}

async function createSession(db: D1Database, userId: string) {
  const token = `${crypto.randomUUID().replaceAll('-', '')}${crypto.randomUUID().replaceAll('-', '')}`;
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SEC * 1000).toISOString();
  await db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').bind(token, Number(userId), expiresAt).run();
  return token;
}

async function seedAnswersForUser(db: D1Database, userId: string) {
  const statements = [];
  for (const section of seedBundle.sections) {
    for (const question of section.questions) {
      if (!question.answer) continue;
      statements.push(db.prepare(`
        INSERT INTO answers (user_id, section_id, question_id, content, updated_at)
        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(user_id, section_id, question_id) DO NOTHING
      `).bind(userId, section.id, question.id, question.answer));
    }
  }
  if (statements.length) await db.batch(statements);
}

async function handleAuth(request: Request, env: Env, action: string) {
  const secure = new URL(request.url).protocol === 'https:';
  if (action === 'logout' && request.method === 'POST') {
    const token = cookieValue(request, 'session');
    if (token) await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0, secure) });
  }
  if (action === 'me' && request.method === 'GET') {
    const user = await getSessionUser(env.DB, request);
    if (!user) return json({ error: 'Not authenticated' }, 401);
    return json(publicUser(user));
  }
  if (action === 'register' && request.method === 'POST') {
    const { username, email, password } = await readPayload(request) as {
      username?: unknown; email?: unknown; password?: unknown;
    };
    if (typeof username !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
      return json({ error: 'username, email and password are required' }, 400);
    }
    if (username.length < 2 || username.length > 30) return json({ error: 'Username must be 2-30 characters' }, 400);
    if (password.length < 6) return json({ error: 'Password must be at least 6 characters' }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Invalid email address' }, 400);
    const takenName = await env.DB.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE').bind(username).first();
    if (takenName) return json({ error: 'Username already taken' }, 409);
    const takenEmail = await env.DB.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE').bind(email).first();
    if (takenEmail) return json({ error: 'Email already registered' }, 409);
    const passwordHash = await hashPassword(password);
    const inserted = await env.DB.prepare('INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)')
      .bind(username, email, passwordHash).run();
    const userId = String(inserted.meta.last_row_id);
    await seedAnswersForUser(env.DB, userId);
    const token = await createSession(env.DB, userId);
    return json({ username, email }, 201, { 'Set-Cookie': sessionCookie(token, SESSION_MAX_AGE_SEC, secure) });
  }
  if (action === 'login' && request.method === 'POST') {
    const { username, password } = await readPayload(request) as { username?: unknown; password?: unknown };
    if (typeof username !== 'string' || typeof password !== 'string') {
      return json({ error: 'username and password are required' }, 400);
    }
    const row = await env.DB.prepare('SELECT id, username, email, password_hash FROM users WHERE username = ? COLLATE NOCASE')
      .bind(username).first<{ id: number; username: string; email: string; password_hash: string }>();
    if (!row || !(await verifyPassword(password, row.password_hash))) {
      return json({ error: 'Invalid username or password' }, 401);
    }
    const token = await createSession(env.DB, String(row.id));
    return json({ username: row.username, email: row.email }, 200, {
      'Set-Cookie': sessionCookie(token, SESSION_MAX_AGE_SEC, secure),
    });
  }
  return json({ error: 'Unknown auth endpoint' }, 404);
}

async function saveAnswer(request: Request, env: Env, user: User, sectionId: string, questionId: string) {
  const payload = await readPayload(request) as { answer?: unknown };
  if (typeof payload.answer !== 'string') return json({ error: 'answer must be a string' }, 400);
  const next = payload.answer.trimEnd();
  const current = await env.DB.prepare(
    'SELECT content FROM answers WHERE user_id = ? AND section_id = ? AND question_id = ?',
  ).bind(user.id, sectionId, questionId).first<{ content: string }>();

  const statements = [];
  if (current?.content.trimEnd() && current.content.trimEnd() !== next) {
    statements.push(env.DB.prepare(
      'INSERT INTO answer_history (user_id, section_id, question_id, content, saved_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)',
    ).bind(user.id, sectionId, questionId, current.content));
  }
  statements.push(env.DB.prepare(`INSERT INTO answers (user_id, section_id, question_id, content, updated_at)
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id, section_id, question_id)
    DO UPDATE SET content = excluded.content, updated_at = CURRENT_TIMESTAMP`).bind(user.id, sectionId, questionId, next));
  await env.DB.batch(statements);
  await pruneHistory(env.DB, user.id, sectionId, questionId);
  return json({ saved: true, savedAt: new Date().toISOString() });
}

function toIso(value: unknown) {
  if (!value) return new Date().toISOString();
  const raw = String(value);
  const parsed = new Date(raw.includes('T') ? raw : raw.replace(' ', 'T') + 'Z');
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

async function pruneHistory(db: D1Database, userId: string, sectionId: string, questionId: string) {
  try {
    await db.prepare(`DELETE FROM answer_history WHERE id IN (
      SELECT id FROM (
        SELECT id FROM answer_history
        WHERE user_id = ? AND section_id = ? AND question_id = ?
        ORDER BY saved_at DESC, id DESC
        LIMIT 1000 OFFSET ?
      )
    )`).bind(userId, sectionId, questionId, HISTORY_KEEP).run();
  } catch (error) {
    console.error('Failed to prune answer history', error);
  }
}

async function getHistory(env: Env, user: User, sectionId: string, questionId: string) {
  const result = await env.DB.prepare(`SELECT id, content, saved_at FROM answer_history
    WHERE user_id = ? AND section_id = ? AND question_id = ?
    ORDER BY saved_at DESC, id DESC LIMIT ?`).bind(user.id, sectionId, questionId, HISTORY_KEEP).all();
  return json({
    history: (result.results as Array<{ id: number; content: string; saved_at: string }>).map((row) => ({
      id: row.id,
      savedAt: toIso(row.saved_at),
      preview: row.content.slice(0, 140).replace(/\s+/g, ' ').trim(),
      length: row.content.length,
    })),
  });
}

async function restoreAnswer(request: Request, env: Env, user: User, sectionId: string, questionId: string) {
  const payload = await readPayload(request) as { historyId?: unknown };
  if (!Number.isInteger(payload.historyId)) return json({ error: 'historyId must be an integer' }, 400);
  const restored = await env.DB.prepare(`SELECT content FROM answer_history
    WHERE id = ? AND user_id = ? AND section_id = ? AND question_id = ?`).bind(
    payload.historyId,
    user.id,
    sectionId,
    questionId,
  ).first<{ content: string }>();
  if (!restored) return json({ error: 'History entry not found' }, 404);

  const current = await env.DB.prepare(
    'SELECT content FROM answers WHERE user_id = ? AND section_id = ? AND question_id = ?',
  ).bind(user.id, sectionId, questionId).first<{ content: string }>();
  const statements = [];
  if (current?.content.trimEnd() && current.content.trimEnd() !== restored.content.trimEnd()) {
    statements.push(env.DB.prepare(
      'INSERT INTO answer_history (user_id, section_id, question_id, content, saved_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)',
    ).bind(user.id, sectionId, questionId, current.content));
  }
  statements.push(env.DB.prepare(`INSERT INTO answers (user_id, section_id, question_id, content, updated_at)
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id, section_id, question_id)
    DO UPDATE SET content = excluded.content, updated_at = CURRENT_TIMESTAMP`).bind(
    user.id,
    sectionId,
    questionId,
    restored.content.trimEnd(),
  ));
  await env.DB.batch(statements);
  return json({ restored: true, answer: restored.content, savedAt: new Date().toISOString() });
}

async function deleteHistoryEntry(env: Env, user: User, sectionId: string, questionId: string, historyId: number) {
  const result = await env.DB.prepare(`
    DELETE FROM answer_history
    WHERE id = ? AND user_id = ? AND section_id = ? AND question_id = ?
  `).bind(historyId, user.id, sectionId, questionId).run();
  if (!result.meta.changes) return json({ error: 'History entry not found' }, 404);
  return json({ deleted: true });
}

async function clearHistory(env: Env, user: User, sectionId: string, questionId: string) {
  await env.DB.prepare(`
    DELETE FROM answer_history WHERE user_id = ? AND section_id = ? AND question_id = ?
  `).bind(user.id, sectionId, questionId).run();
  return json({ deleted: true });
}

async function handleApi(request: Request, env: Env) {
  await initializeSchema(env.DB);
  const url = new URL(request.url);
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments[1] === 'auth') return handleAuth(request, env, segments[2] || '');

  const user = await getSessionUser(env.DB, request);
  if (request.method === 'GET' && segments[1] === 'bundle') {
    return json(await buildBundle(env.DB, user?.id || null));
  }
  if (!user) return json({ error: 'Not authenticated' }, 401);
  return handleAuthedApi(request, env, user, segments);
}

async function handleAuthedApi(request: Request, env: Env, user: User, segments: string[]) {

  if (segments[1] === 'answers' && segments.length >= 4) {
    const sectionId = segments[2];
    const questionId = segments[3];
    if (!SLUG.test(sectionId) || !SLUG.test(questionId)) return json({ error: 'Invalid section or question id' }, 400);
    if (segments.length === 4 && request.method === 'PUT') return saveAnswer(request, env, user, sectionId, questionId);
    if (segments[4] === 'history' && request.method === 'GET') return getHistory(env, user, sectionId, questionId);
    if (segments[4] === 'history' && request.method === 'DELETE' && segments.length === 5) {
      return clearHistory(env, user, sectionId, questionId);
    }
    if (segments[4] === 'history' && request.method === 'DELETE' && segments.length === 6) {
      const historyId = Number(segments[5]);
      if (!Number.isInteger(historyId)) return json({ error: 'Invalid history id' }, 400);
      return deleteHistoryEntry(env, user, sectionId, questionId, historyId);
    }
    if (segments[4] === 'restore' && request.method === 'POST') return restoreAnswer(request, env, user, sectionId, questionId);
  }

  if (segments[1] === 'notes' && segments.length === 3 && request.method === 'PUT') {
    const questionId = segments[2];
    if (!SLUG.test(questionId)) return json({ error: 'Invalid question id' }, 400);
    const payload = await readPayload(request) as { note?: unknown };
    if (typeof payload.note !== 'string') return json({ error: 'note must be a string' }, 400);
    await env.DB.prepare(`INSERT INTO notes (user_id, question_id, content, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, question_id)
      DO UPDATE SET content = excluded.content, updated_at = CURRENT_TIMESTAMP`).bind(user.id, questionId, payload.note).run();
    return json({ saved: true, savedAt: new Date().toISOString() });
  }

  if (segments[1] === 'tags' && segments.length === 4 && request.method === 'PUT') {
    const sectionId = segments[2];
    const questionId = segments[3];
    if (!SLUG.test(sectionId) || !SLUG.test(questionId)) return json({ error: 'Invalid section or question id' }, 400);
    const payload = await readPayload(request) as { tags?: unknown };
    const tags = sanitizeTags(payload?.tags);
    await env.DB.prepare(`INSERT INTO question_tags (user_id, section_id, question_id, tags, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, section_id, question_id)
      DO UPDATE SET tags = excluded.tags, updated_at = CURRENT_TIMESTAMP`).bind(user.id, sectionId, questionId, JSON.stringify(tags)).run();
    return json({ saved: true, tags, savedAt: new Date().toISOString() });
  }

  if (segments[1] === 'progress' && segments.length === 2 && request.method === 'PUT') {
    const payload = await readPayload(request);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return json({ error: 'progress must be an object' }, 400);
    const statements = [env.DB.prepare('DELETE FROM progress WHERE user_id = ?').bind(user.id)];
    for (const [questionId, value] of Object.entries(payload as Record<string, { status?: string; starred?: boolean }>)) {
      if (!SLUG.test(questionId)) continue;
      const status = ['not-started', 'learning', 'confident'].includes(value?.status || '') ? value.status : 'not-started';
      statements.push(env.DB.prepare(`INSERT INTO progress (user_id, question_id, status, starred)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id, question_id)
        DO UPDATE SET status = excluded.status, starred = excluded.starred`).bind(user.id, questionId, status, value?.starred ? 1 : 0));
    }
    await env.DB.batch(statements);
    return json({ saved: true });
  }

  return json({ error: 'Unknown endpoint' }, 404);
}

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/')) return await handleApi(request, env);
      if (url.pathname === '/_vinext/image') {
        const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
        return handleImageOptimization(request, {
          fetchAsset: (assetPath) => env.ASSETS.fetch(new Request(new URL(assetPath, request.url))),
          transformImage: async (body, { width, format, quality }) => {
            const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
            return result.response();
          },
        }, allowedWidths);
      }
      return handler.fetch(request, env, ctx);
    } catch (error) {
      const status = typeof error === 'object' && error && 'status' in error ? Number(error.status) : 500;
      console.error(`${request.method} ${url.pathname}`, error);
      return json({ error: error instanceof Error ? error.message : 'Unexpected error' }, status);
    }
  },
};

export default worker;
