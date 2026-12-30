-- Base de datos de comentarios (Cloudflare D1: cronograma-comentarios).
-- `visitor` es una huella cifrada: con los comentarios no se guarda la IP.
-- Las métricas (worker/metrics.ts) sí guardan la IP de cada visita, 31 días, y solo se ven en el panel.

-- Clave de firmas del servidor. La crea el Worker; nunca sale por la API.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Captchas ya usados: cada uno sirve para un solo intento.
CREATE TABLE IF NOT EXISTS captcha_used (
  nonce TEXT PRIMARY KEY,
  visitor TEXT NOT NULL,
  ok INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_captcha_visitor ON captcha_used(visitor, ok, expires_at);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  parent_id TEXT REFERENCES comments(id),
  nick TEXT NOT NULL,
  tag TEXT NOT NULL,
  seq INTEGER NOT NULL DEFAULT 1,
  body TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  visitor TEXT NOT NULL,
  owner TEXT,
  ip_hash TEXT,
  created_at INTEGER NOT NULL,
  edited_at INTEGER,
  edits INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'visible'
);
CREATE INDEX IF NOT EXISTS idx_comments_list ON comments(status, parent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_page ON comments(parent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_visitor ON comments(visitor, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_fingerprint ON comments(fingerprint, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_owner ON comments(owner);

-- Una reacción por persona.
CREATE TABLE IF NOT EXISTS reactions (
  comment_id TEXT NOT NULL REFERENCES comments(id),
  visitor TEXT NOT NULL,
  emoji TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (comment_id, visitor)
);
CREATE INDEX IF NOT EXISTS idx_reactions_visitor ON reactions(visitor, created_at);

-- Un reporte por comentario y por IP cifrada.
CREATE TABLE IF NOT EXISTS reports (
  comment_id TEXT NOT NULL REFERENCES comments(id),
  visitor TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (comment_id, visitor)
);
CREATE INDEX IF NOT EXISTS idx_reports_visitor ON reports(visitor, created_at);

-- Nombre fijo de cada navegador.
CREATE TABLE IF NOT EXISTS identities (
  id TEXT PRIMARY KEY,
  device TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  nick TEXT NOT NULL,
  tag TEXT NOT NULL,
  seq INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_identities_device ON identities(device, created_at);

-- Último número usado de cada nombre: Búho del TSP, Búho del TSP 2, 3...
CREATE TABLE IF NOT EXISTS nick_counters (
  nick TEXT PRIMARY KEY,
  last INTEGER NOT NULL
);

-- Registro de lo que hizo la moderación automática.
CREATE TABLE IF NOT EXISTS moderation_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_id TEXT NOT NULL,
  action TEXT NOT NULL,
  reports INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- Vista para el administrador: SELECT * FROM reportes;
CREATE VIEW IF NOT EXISTS reportes AS
SELECT
  c.id AS comentario,
  c.nick AS nombre,
  c.seq AS numero,
  c.body AS texto,
  CASE c.status WHEN 'hidden' THEN 'retirado' WHEN 'deleted' THEN 'eliminado por su autor' ELSE 'visible' END AS estado,
  COUNT(r.visitor) AS reportes,
  datetime(MAX(r.created_at) / 1000, 'unixepoch') AS ultimo_reporte
FROM reports r
JOIN comments c ON c.id = r.comment_id
GROUP BY c.id
ORDER BY MAX(r.created_at) DESC;

-- Fotos del carrusel de la portada. El contenido guarda su número.
CREATE TABLE IF NOT EXISTS site_media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mime TEXT NOT NULL,
  w INTEGER NOT NULL,
  h INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  data BLOB NOT NULL,
  created_at INTEGER NOT NULL
);

-- Listas de notas en PDF o foto, partidas en trozos porque una fila de D1 no pasa de 2 MB.
CREATE TABLE IF NOT EXISTS site_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mime TEXT,
  bytes INTEGER NOT NULL,
  parts INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS site_file_parts (
  file_id INTEGER NOT NULL,
  n INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (file_id, n)
) WITHOUT ROWID;

-- Reacciones de las novedades: una por persona y aviso.
CREATE TABLE IF NOT EXISTS news_reactions (
  post_id INTEGER NOT NULL,
  visitor TEXT NOT NULL,
  device TEXT NOT NULL,
  emoji TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, visitor)
);
CREATE INDEX IF NOT EXISTS idx_news_reactions_device ON news_reactions(device, created_at);

-- Total de reacciones por aviso y emoji.
CREATE TABLE IF NOT EXISTS news_reaction_counts (
  post_id INTEGER NOT NULL,
  emoji TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (post_id, emoji)
);
