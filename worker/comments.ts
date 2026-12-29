// Servidor de comentarios: /api/comments/*.
//
// Capas contra spam y bots:
// 1. Captcha propio (worker/captcha.ts) verificado aquí en el servidor, en cada comentario.
// 2. Campo trampa invisible y tiempo mínimo de escritura.
// 3. Límites por visitante y límite global.
// 4. Filtro de código, groserías, enlaces, correos, cédulas y teléfonos.
// 5. Comentarios repetidos bloqueados.
// 6. Solo nicks predeterminados, uno por persona y numerados para que ninguno se repita.
// 7. Retiro automático al llegar al límite de reportes (REPORT_LIMIT).
//
// Quién es quién:
// - Sesión: cookie firmada por navegador, que JavaScript no puede leer. Decide de quién es cada
//   comentario, y por eso solo su autor puede editarlo o eliminarlo.
// - IP y dispositivo: se detectan, pero se guardan cifrados. Con el comentario no queda la IP real.
import { EDIT_WINDOW_MS, MIN_FILL_MS, REACTIONS, isNick, type CommentDto, type CommentsPage, type Identity } from '../shared/comments';
import { createChallenge, issuePass, readPass, readToken, sameText, sign } from './captcha';
import { DAY, MINUTE, countSince, fail, json, readJson, recentSettings, sameOrigin, type Env, type Settings } from './http';
import { fingerprint, reviewBody } from './moderation';

export interface Visitor {
  session: string;
  cookie: string | null; // cookie por entregar si la sesión es nueva
  device: string;
  ipHash: string;
}

interface CommentRow {
  id: string;
  parent_id: string | null;
  nick: string;
  seq: number;
  body: string;
  created_at: number;
  status: string;
  owner: string | null;
  edited_at: number | null;
}

const PAGE_SIZE = 20;
const SESSION_DAYS = 365;
const COLUMNS = 'id, parent_id, nick, seq, body, created_at, status, owner, edited_at';

const LIMITS = {
  commentsShort: { max: 3, window: 10 * MINUTE },
  commentsDay: { max: 12, window: DAY },
  commentsGlobal: { max: 40, window: 10 * MINUTE },
  reactions: { max: 40, window: 10 * MINUTE },
  reportsDay: { max: 15, window: DAY },
  captchaFailures: { max: 8, window: 10 * MINUTE },
  captchaFailuresIp: { max: 30, window: 10 * MINUTE }, // por red: borrar la cookie no da intentos nuevos
  identityMemory: { window: 7 * DAY },
};

export async function readVisitor(request: Request, key: CryptoKey): Promise<Visitor> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const agent = request.headers.get('User-Agent') ?? '';
  const device = (await sign(key, `${ip}|${agent}`)).slice(0, 32);
  const ipHash = (await sign(key, `ip|${ip}`)).slice(0, 32);

  const saved = /(?:^|;\s*)sesion=([^;]+)/.exec(request.headers.get('Cookie') ?? '')?.[1];
  if (saved) {
    const [id, signature] = saved.split('.');
    if (id && signature && sameText(await sign(key, `sesion|${id}`), signature)) {
      return { session: id, cookie: null, device, ipHash };
    }
  }

  const session = crypto.randomUUID();
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  const value = `${session}.${await sign(key, `sesion|${session}`)}`;
  const cookie = `sesion=${value}; Path=/api; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; SameSite=Strict${secure}`;
  return { session, cookie, device, ipHash };
}

// El nombre queda fijo con el primer comentario. Si alguien borra la cookie o usa modo incógnito,
// el mismo navegador en la misma conexión conserva su nombre.
async function findIdentity(visitor: Visitor, env: Env): Promise<Identity | null> {
  return pickIdentity(await env.DB.batch(identityQueries(visitor, env)));
}

const identityQueries = (visitor: Visitor, env: Env) => [
  env.DB.prepare(`SELECT nick, seq FROM identities WHERE id = ?`).bind(visitor.session),
  env.DB.prepare(`SELECT nick, seq FROM identities WHERE device = ? AND created_at > ? ORDER BY created_at DESC LIMIT 1`).bind(
    visitor.device,
    Date.now() - LIMITS.identityMemory.window,
  ),
];

// Primero el nombre de la sesión; si no hay, el del equipo.
const pickIdentity = (rows: D1Result[]) => (rows.flatMap(r => r.results)[0] as Identity | undefined) ?? null;

// Guarda el nombre de quien comenta por primera vez. El contador garantiza que nadie repita número,
// aunque dos personas elijan el mismo nombre a la vez.
async function saveIdentity(visitor: Visitor, nick: string, known: Identity | null, env: Env): Promise<Identity> {
  const seq =
    known?.seq ??
    (
      await env.DB.prepare(
        `INSERT INTO nick_counters (nick, last) VALUES (?, 1)
              ON CONFLICT (nick) DO UPDATE SET last = last + 1 RETURNING last`,
      )
        .bind(nick)
        .first<{ last: number }>()
    )?.last ??
    1;
  await env.DB.prepare(`INSERT OR IGNORE INTO identities (id, device, ip_hash, nick, tag, seq, created_at) VALUES (?, ?, ?, ?, '', ?, ?)`)
    .bind(visitor.session, visitor.device, visitor.ipHash, nick, seq, Date.now())
    .run();
  const saved = await env.DB.prepare(`SELECT nick, seq FROM identities WHERE id = ?`).bind(visitor.session).first<Identity>();
  return saved ?? { nick, seq };
}

const logAction = (env: Env, commentId: string, action: string, reports: number) =>
  env.DB.prepare(`INSERT INTO moderation_log (comment_id, action, reports, created_at) VALUES (?, ?, ?, ?)`)
    .bind(commentId, action, reports, Date.now())
    .run();

const retry = (error: string, status = 403) => json({ error, captcha: true }, status);

// Comprueba la respuesta en cuanto se escribe. Cada captcha sirve para un solo intento:
// si acierta entrega un pase para publicar; si falla, hay que resolver otro.
async function solveCaptcha(request: Request, visitor: Visitor, key: CryptoKey, env: Env) {
  const data = await readJson(request);
  const token = data?.captcha;
  const answer = data?.answer;
  if (typeof token !== 'string' || typeof answer !== 'string' || !answer.trim()) return retry('Completa el captcha.');

  const now = Date.now();
  const failures = await countSince(
    env,
    `SELECT COUNT(*) AS n FROM captcha_used WHERE visitor = ? AND ok = 0 AND expires_at > ?`,
    visitor.device,
    now,
  );
  if (failures >= LIMITS.captchaFailures.max) return retry('Demasiados intentos. Espera unos minutos.', 429);
  const ipFailures = await countSince(
    env,
    `SELECT COUNT(*) AS n FROM captcha_used WHERE visitor = ? AND ok = 0 AND expires_at > ?`,
    `ip:${visitor.ipHash}`,
    now,
  );
  if (ipFailures >= LIMITS.captchaFailuresIp.max) return retry('Demasiados intentos desde esta red. Espera unos minutos.', 429);

  const read = await readToken(key, 'comentario', token, answer);
  if (!read || !read.expiresAt) return retry('El captcha no es válido. Prueba con otro.');
  if (now > read.expiresAt) return retry('El captcha venció. Prueba con otro.');

  const used = await env.DB.prepare(`INSERT OR IGNORE INTO captcha_used (nonce, visitor, ok, expires_at) VALUES (?, ?, ?, ?)`)
    .bind(read.nonce, visitor.device, read.correct ? 1 : 0, read.expiresAt)
    .run();
  if (used.meta.changes === 0) return retry('Ese captcha ya se usó. Prueba con otro.');
  if (!read.correct) {
    await env.DB.prepare(`INSERT OR IGNORE INTO captcha_used (nonce, visitor, ok, expires_at) VALUES (?, ?, 0, ?)`)
      .bind(`${read.nonce}:ip`, `ip:${visitor.ipHash}`, read.expiresAt)
      .run();
    return retry('Incorrecto. Prueba con este otro.');
  }

  await env.DB.prepare(`DELETE FROM captcha_used WHERE expires_at < ?`).bind(now).run();
  return json({ pass: await issuePass(key) });
}

// Gasta el pase: un captcha resuelto vale para un solo comentario.
async function usePass(pass: unknown, visitor: Visitor, key: CryptoKey, env: Env) {
  if (typeof pass !== 'string' || !pass) return retry('Resuelve el captcha para publicar.');
  const read = await readPass(key, pass);
  if (!read || !read.expiresAt) return retry('Resuelve el captcha para publicar.');
  if (Date.now() > read.expiresAt) return retry('El captcha venció. Resuelve otro.');
  const used = await env.DB.prepare(`INSERT OR IGNORE INTO captcha_used (nonce, visitor, ok, expires_at) VALUES (?, ?, 1, ?)`)
    .bind(read.nonce, visitor.device, read.expiresAt)
    .run();
  return used.meta.changes === 0 ? retry('Ese captcha ya se usó. Resuelve otro.') : null;
}

const editMsLeft = (createdAt: number) => Math.max(0, createdAt + EDIT_WINDOW_MS - Date.now());

// Con este índice la lista lee solo los comentarios que muestra, aunque haya miles guardados.
let pageIndex = false;
async function ensurePageIndex(env: Env) {
  if (pageIndex) return;
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_comments_page ON comments(parent_id, created_at DESC)`).run();
  pageIndex = true;
}

async function listComments(url: URL, visitor: Visitor, settings: Settings, env: Env): Promise<CommentsPage> {
  const cursor = Number(url.searchParams.get('cursor')) || Number.MAX_SAFE_INTEGER;
  await ensurePageIndex(env);
  // Todo lo que no depende de la lista va junto, en un solo viaje a la base de datos.
  // Un comentario retirado sigue en la lista solo si tiene respuestas visibles.
  const [topRows, counters, ...names] = await env.DB.batch([
    env.DB.prepare(
      `SELECT ${COLUMNS} FROM comments c
              WHERE c.parent_id IS NULL AND c.created_at < ?
                AND (c.status = 'visible' OR EXISTS (SELECT 1 FROM comments r WHERE r.parent_id = c.id AND r.status = 'visible'))
              ORDER BY c.created_at DESC LIMIT ?`,
    ).bind(cursor, PAGE_SIZE + 1),
    env.DB.prepare(`SELECT nick, last FROM nick_counters`),
    ...identityQueries(visitor, env),
  ]);
  const top = topRows.results as CommentRow[];
  const hasMore = top.length > PAGE_SIZE;
  const page = top.slice(0, PAGE_SIZE);

  // Los números van en una sola lista JSON: la base de datos admite 100 valores sueltos por consulta
  // y una conversación larga los pasa.
  const pageIds = JSON.stringify(page.map(c => c.id));
  let replies: CommentRow[] = [];
  let reactions: { comment_id: string; emoji: string; n: number; own: number }[] = [];
  if (page.length > 0) {
    const [replyRows, reactionRows] = await env.DB.batch([
      env.DB.prepare(
        `SELECT ${COLUMNS} FROM comments WHERE status = 'visible' AND parent_id IN (SELECT value FROM json_each(?)) ORDER BY created_at ASC`,
      ).bind(pageIds),
      env.DB.prepare(
        `SELECT comment_id, emoji, COUNT(*) AS n, MAX(visitor = ?1) AS own FROM reactions
              WHERE comment_id IN (
                SELECT value FROM json_each(?2)
                UNION ALL
                SELECT id FROM comments WHERE status = 'visible' AND parent_id IN (SELECT value FROM json_each(?2)))
              GROUP BY comment_id, emoji`,
      ).bind(visitor.session, pageIds),
    ]);
    replies = replyRows.results as typeof replies;
    reactions = reactionRows.results as typeof reactions;
  }

  const toDto = (row: CommentRow): CommentDto => {
    const removed = row.status === 'deleted' ? 'user' : row.status === 'hidden' ? 'reports' : null;
    const own = reactions.filter(r => r.comment_id === row.id);
    return {
      id: row.id,
      parentId: row.parent_id,
      nick: row.nick,
      seq: row.seq,
      body: removed ? '' : row.body,
      createdAt: row.created_at,
      edited: Boolean(row.edited_at),
      removed,
      own: !removed && row.owner === visitor.session,
      editMsLeft: !removed && row.owner === visitor.session ? editMsLeft(row.created_at) : 0,
      reactions: removed ? {} : Object.fromEntries(own.map(r => [r.emoji, r.n])),
      mine: own.find(r => r.own)?.emoji ?? null,
      replies: [],
    };
  };

  return {
    comments: page.map(row => ({
      ...toDto(row),
      replies: replies.filter(r => r.parent_id === row.id).map(toDto),
    })),
    nextCursor: hasMore ? page[page.length - 1].created_at : null,
    canPost: settings.commentsOpen,
    me: pickIdentity(names),
    taken: Object.fromEntries((counters.results as { nick: string; last: number }[]).map(n => [n.nick, n.last])),
  };
}

async function createComment(request: Request, visitor: Visitor, key: CryptoKey, env: Env) {
  const data = await readJson(request);
  if (!data) return fail('No se pudo leer el comentario.');

  // Los bots llenan el campo invisible. Se les responde como si hubiera funcionado.
  if (data.website) return json({ ok: true, ignored: true });

  if (typeof data.startedAt !== 'number' || Date.now() - data.startedAt < MIN_FILL_MS) {
    return fail('Espera unos segundos antes de enviar.', 429);
  }

  // Quien ya comentó conserva su nombre, aunque el navegador pida otro.
  const identity = await findIdentity(visitor, env);
  const nick = identity?.nick ?? data.nick;
  if (!isNick(nick)) return fail('Elige uno de los nombres de la lista.');
  if (typeof data.body !== 'string') return fail('Escribe tu comentario.');

  const body = data.body.normalize('NFC').trim();
  const rejection = reviewBody(body);
  if (rejection) return fail(rejection, 422);

  const now = Date.now();
  const mine = `SELECT COUNT(*) AS n FROM comments WHERE visitor = ? AND created_at > ?`;
  if ((await countSince(env, mine, visitor.device, now - LIMITS.commentsShort.window)) >= LIMITS.commentsShort.max) {
    return fail('Vas muy rápido. Espera unos minutos para comentar otra vez.', 429);
  }
  if ((await countSince(env, mine, visitor.device, now - LIMITS.commentsDay.window)) >= LIMITS.commentsDay.max) {
    return fail('Llegaste al límite de comentarios de hoy.', 429);
  }
  if (
    (await countSince(env, `SELECT COUNT(*) AS n FROM comments WHERE created_at > ?`, now - LIMITS.commentsGlobal.window)) >=
    LIMITS.commentsGlobal.max
  ) {
    return fail('Hay muchos comentarios en este momento. Intenta en unos minutos.', 429);
  }

  const print = fingerprint(body);
  if (
    (await countSince(
      env,
      `SELECT COUNT(*) AS n FROM comments WHERE fingerprint = ? AND status = 'visible' AND created_at > ?`,
      print,
      now - DAY,
    )) > 0
  ) {
    return fail('Ese comentario ya fue publicado.', 409);
  }

  let parentId: string | null = null;
  if (data.parentId !== undefined && data.parentId !== null) {
    if (typeof data.parentId !== 'string') return fail('No se encontró el comentario.', 404);
    const parent = await env.DB.prepare(`SELECT parent_id FROM comments WHERE id = ? AND status = 'visible'`)
      .bind(data.parentId)
      .first<{ parent_id: string | null }>();
    if (!parent) return fail('Ese comentario ya no está disponible.', 404);
    // Las respuestas tienen un solo nivel.
    parentId = parent.parent_id ?? data.parentId;
  }

  // El pase va de último: es de un solo uso y no debe gastarse en un texto rechazado.
  const passError = await usePass(data.pass, visitor, key, env);
  if (passError) return passError;

  const id = crypto.randomUUID();
  const me = await saveIdentity(visitor, nick, identity, env);
  await env.DB.prepare(
    `INSERT INTO comments (id, parent_id, nick, tag, seq, body, fingerprint, visitor, owner, ip_hash, created_at) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, parentId, me.nick, me.seq, body, print, visitor.device, visitor.session, visitor.ipHash, now)
    .run();

  const comment: CommentDto = {
    id,
    parentId,
    nick: me.nick,
    seq: me.seq,
    body,
    createdAt: now,
    edited: false,
    removed: null,
    own: true,
    editMsLeft: EDIT_WINDOW_MS,
    reactions: {},
    mine: null,
    replies: [],
  };
  return json({ comment, me }, 201);
}

async function editComment(id: string, request: Request, visitor: Visitor, env: Env) {
  const data = await readJson(request);
  if (typeof data?.body !== 'string') return fail('Escribe tu comentario.');

  const row = await env.DB.prepare(`SELECT owner, status, created_at FROM comments WHERE id = ?`)
    .bind(id)
    .first<{ owner: string | null; status: string; created_at: number }>();
  if (!row || row.status !== 'visible') return fail('Ese comentario ya no está disponible.', 404);
  if (row.owner !== visitor.session) return fail('Solo puedes editar tus propios comentarios.', 403);
  if (editMsLeft(row.created_at) === 0) return fail('Ya pasaron los 15 minutos para editar este comentario.', 403);

  const body = data.body.normalize('NFC').trim();
  const rejection = reviewBody(body);
  if (rejection) return fail(rejection, 422);

  await env.DB.prepare(`UPDATE comments SET body = ?, fingerprint = ?, edited_at = ?, edits = edits + 1 WHERE id = ? AND owner = ?`)
    .bind(body, fingerprint(body), Date.now(), id, visitor.session)
    .run();
  return json({ body, edited: true });
}

// Al eliminar se borra el texto de verdad. La fila queda para no romper sus respuestas.
async function deleteComment(id: string, visitor: Visitor, env: Env) {
  const row = await env.DB.prepare(`SELECT owner, status FROM comments WHERE id = ?`)
    .bind(id)
    .first<{ owner: string | null; status: string }>();
  if (!row || row.status !== 'visible') return fail('Ese comentario ya no está disponible.', 404);
  if (row.owner !== visitor.session) return fail('Solo puedes eliminar tus propios comentarios.', 403);

  await env.DB.prepare(`UPDATE comments SET status = 'deleted', body = '', fingerprint = id WHERE id = ? AND owner = ?`)
    .bind(id, visitor.session)
    .run();
  const replies = await countSince(env, `SELECT COUNT(*) AS n FROM comments WHERE parent_id = ? AND status = 'visible'`, id);
  await logAction(env, id, 'eliminado por su autor', 0);
  return json({ ok: true, keepPlaceholder: replies > 0 });
}

// Una sola reacción por persona: otra emoción la reemplaza y la misma la quita.
async function setReaction(id: string, request: Request, visitor: Visitor, env: Env) {
  const data = await readJson(request);
  const emoji = data?.emoji;
  if (typeof emoji !== 'string' || !(REACTIONS as readonly string[]).includes(emoji)) return fail('Reacción no válida.');
  const exists = await env.DB.prepare(`SELECT id FROM comments WHERE id = ? AND status = 'visible'`).bind(id).first();
  if (!exists) return fail('Ese comentario ya no está disponible.', 404);

  const now = Date.now();
  if (
    (await countSince(
      env,
      `SELECT COUNT(*) AS n FROM reactions WHERE visitor = ? AND created_at > ?`,
      visitor.session,
      now - LIMITS.reactions.window,
    )) >= LIMITS.reactions.max
  ) {
    return fail('Espera un momento antes de reaccionar otra vez.', 429);
  }

  const current = await env.DB.prepare(`SELECT emoji FROM reactions WHERE comment_id = ? AND visitor = ?`)
    .bind(id, visitor.session)
    .first<{ emoji: string }>();
  if (current?.emoji === emoji) {
    await env.DB.prepare(`DELETE FROM reactions WHERE comment_id = ? AND visitor = ?`).bind(id, visitor.session).run();
  } else {
    await env.DB.prepare(
      `INSERT INTO reactions (comment_id, visitor, emoji, created_at) VALUES (?, ?, ?, ?)
                ON CONFLICT (comment_id, visitor) DO UPDATE SET emoji = excluded.emoji, created_at = excluded.created_at`,
    )
      .bind(id, visitor.session, emoji, now)
      .run();
  }

  const { results } = await env.DB.prepare(
    `SELECT emoji, COUNT(*) AS n, MAX(visitor = ?) AS own FROM reactions WHERE comment_id = ? GROUP BY emoji`,
  )
    .bind(visitor.session, id)
    .all<{ emoji: string; n: number; own: number }>();
  return json({
    reactions: Object.fromEntries(results.map(r => [r.emoji, r.n])),
    mine: results.find(r => r.own)?.emoji ?? null,
  });
}

// Retiro automático: al llegar al límite, el comentario se oculta solo y queda en el registro.
// Se cuenta una vez por IP para que una persona con varios navegadores no pueda bajar nada sola.
async function reportComment(id: string, visitor: Visitor, settings: Settings, env: Env) {
  const row = await env.DB.prepare(`SELECT owner, status FROM comments WHERE id = ?`)
    .bind(id)
    .first<{ owner: string | null; status: string }>();
  if (!row || row.status !== 'visible') return json({ ok: true });
  if (row.owner === visitor.session) return fail('No puedes reportar tu propio comentario.', 403);

  const now = Date.now();
  if (
    (await countSince(
      env,
      `SELECT COUNT(*) AS n FROM reports WHERE visitor = ? AND created_at > ?`,
      visitor.ipHash,
      now - LIMITS.reportsDay.window,
    )) >= LIMITS.reportsDay.max
  ) {
    return fail('Llegaste al límite de reportes de hoy.', 429);
  }

  await env.DB.prepare(`INSERT OR IGNORE INTO reports (comment_id, visitor, created_at) VALUES (?, ?, ?)`)
    .bind(id, visitor.ipHash, now)
    .run();
  const reports = await countSince(env, `SELECT COUNT(*) AS n FROM reports WHERE comment_id = ?`, id);
  const hidden = reports >= settings.reportLimit;
  if (hidden) {
    await env.DB.prepare(`UPDATE comments SET status = 'hidden' WHERE id = ? AND status = 'visible'`).bind(id).run();
    await logAction(env, id, 'retirado por reportes', reports);
  }
  const replies = hidden ? await countSince(env, `SELECT COUNT(*) AS n FROM comments WHERE parent_id = ? AND status = 'visible'`, id) : 0;
  return json({ ok: true, hidden, keepPlaceholder: replies > 0 });
}

async function route(request: Request, url: URL, visitor: Visitor, key: CryptoKey, env: Env) {
  const parts = url.pathname.split('/').filter(Boolean); // api, comments, id, acción
  const { method } = request;
  const settings = await recentSettings(env);

  if (method === 'GET' && parts.length === 2) return json(await listComments(url, visitor, settings, env));
  if (method === 'GET' && parts[2] === 'captcha' && parts.length === 3) return json(await createChallenge(key, 'comentario'));
  if (method !== 'POST' && method !== 'PATCH' && method !== 'DELETE') return fail('Método no permitido.', 405);

  if (!sameOrigin(request)) return fail('Origen no permitido.', 403);
  if (!settings.commentsOpen) return fail('Los comentarios están cerrados por ahora.', 503);

  if (method === 'POST') {
    if (parts.length === 2) return createComment(request, visitor, key, env);
    if (parts[2] === 'captcha' && parts[3] === 'check') return solveCaptcha(request, visitor, key, env);
    if (parts[3] === 'reaction') return setReaction(parts[2], request, visitor, env);
    if (parts[3] === 'report') return reportComment(parts[2], visitor, settings, env);
  }
  if (method === 'PATCH' && parts.length === 3) return editComment(parts[2], request, visitor, env);
  if (method === 'DELETE' && parts.length === 3) return deleteComment(parts[2], visitor, env);
  return fail('No encontrado.', 404);
}

// Atiende /api/comments/*. La clave de firmas la entrega el enrutador (worker/index.ts).
export async function handleComments(request: Request, env: Env, key: CryptoKey) {
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length > 4) return fail('No encontrado.', 404);

  const visitor = await readVisitor(request, key);
  const response = await route(request, url, visitor, key, env);
  if (visitor.cookie) response.headers.append('Set-Cookie', visitor.cookie);
  return response;
}
