import { DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES, handleImageOptimization } from 'vinext/server/image-optimization';
import handler from 'vinext/server/app-router-entry';
import seedBundle from '../src/generated-bundle.json';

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
let schemaReady: Promise<void> | null = null;

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function getUser(request: Request): User | null {
  const id = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email');
  if (id) {
    const safeEmail = email || 'signed-in-user';
    return { id, email: safeEmail, username: safeEmail.split('@')[0] || 'student' };
  }

  const host = new URL(request.url).hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return { id: 'local-preview-user', email: 'local@preview', username: 'local-preview' };
  }
  return null;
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

async function buildBundle(db: D1Database, userId: string | null) {
  const sections = structuredClone(seedBundle.sections);
  const progress: Record<string, { status: string; starred: boolean }> = {};
  const notes: Record<string, string> = {};
  if (!userId) return { sections, progress, notes, generatedAt: new Date().toISOString() };

  const [answersResult, progressResult, notesResult] = await Promise.all([
    db.prepare('SELECT section_id, question_id, content FROM answers WHERE user_id = ?').bind(userId).all(),
    db.prepare('SELECT question_id, status, starred FROM progress WHERE user_id = ?').bind(userId).all(),
    db.prepare('SELECT question_id, content FROM notes WHERE user_id = ?').bind(userId).all(),
  ]);

  const answers = new Map(
    (answersResult.results as Array<{ section_id: string; question_id: string; content: string }>).map((row) => [
      `${row.section_id}/${row.question_id}`,
      row.content,
    ]),
  );

  for (const section of sections) {
    for (const question of section.questions) {
      const answer = answers.get(`${section.id}/${question.id}`);
      if (answer !== undefined) question.answer = answer;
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

async function handleAuth(request: Request, action: string) {
  const user = getUser(request);
  if (action === 'logout' && request.method === 'POST') return json({ ok: true });
  if (!user) return json({ error: 'Not authenticated' }, 401);
  if (action === 'me' && request.method === 'GET') return json({ username: user.username, email: user.email });
  if ((action === 'login' || action === 'register') && request.method === 'POST') {
    return json({ username: user.username, email: user.email }, action === 'register' ? 201 : 200);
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
  statements.push(env.DB.prepare(`DELETE FROM answer_history WHERE id IN (
    SELECT id FROM answer_history WHERE user_id = ? AND section_id = ? AND question_id = ?
    ORDER BY saved_at DESC, id DESC LIMIT -1 OFFSET ?
  )`).bind(user.id, sectionId, questionId, HISTORY_KEEP));
  await env.DB.batch(statements);
  return json({ saved: true, savedAt: new Date().toISOString() });
}

async function getHistory(env: Env, user: User, sectionId: string, questionId: string) {
  const result = await env.DB.prepare(`SELECT id, content, saved_at FROM answer_history
    WHERE user_id = ? AND section_id = ? AND question_id = ?
    ORDER BY saved_at DESC, id DESC LIMIT ?`).bind(user.id, sectionId, questionId, HISTORY_KEEP).all();
  return json({
    history: (result.results as Array<{ id: number; content: string; saved_at: string }>).map((row) => ({
      id: row.id,
      savedAt: row.saved_at,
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

async function handleApi(request: Request, env: Env) {
  await initializeSchema(env.DB);
  const url = new URL(request.url);
  const segments = url.pathname.split('/').filter(Boolean);

  if (segments[1] === 'auth') return handleAuth(request, segments[2] || '');

  const user = getUser(request);
  if (request.method === 'GET' && segments[1] === 'bundle') {
    return json(await buildBundle(env.DB, user?.id || null));
  }
  if (!user) return json({ error: 'Not authenticated' }, 401);

  if (segments[1] === 'answers' && segments.length >= 4) {
    const sectionId = segments[2];
    const questionId = segments[3];
    if (!SLUG.test(sectionId) || !SLUG.test(questionId)) return json({ error: 'Invalid section or question id' }, 400);
    if (segments.length === 4 && request.method === 'PUT') return saveAnswer(request, env, user, sectionId, questionId);
    if (segments[4] === 'history' && request.method === 'GET') return getHistory(env, user, sectionId, questionId);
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
