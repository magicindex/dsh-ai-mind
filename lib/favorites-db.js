import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

export const MAX_FAVORITE_TEXT = 50_000
export const MAX_FAVORITE_FIELD = 500

export function resolveDshHome(env = process.env) {
  const configured = env.DSH_HOME
  if (typeof configured === 'string' && configured.trim()) return resolve(configured)
  return join(homedir(), '.dsh')
}

export function favoritesDbPath(env = process.env) {
  return join(resolveDshHome(env), 'dsh-ai-mind', 'favorites.sqlite')
}

function cleanField(value, max = MAX_FAVORITE_FIELD) {
  const text = String(value ?? '')
    .replace(/\u0000/g, '')
    .trim()
  return text.length > max ? text.slice(0, max) : text
}

function cleanFavoriteText(value) {
  const text = typeof value === 'string' ? value : value == null ? '' : String(value)
  if (!text.trim()) throw new Error('favorite text is empty')
  if (text.length > MAX_FAVORITE_TEXT) throw new Error('favorite text is too long')
  return text
}

function rowToFavorite(row) {
  return {
    id: Number(row.id),
    text: String(row.text ?? ''),
    sessionId: String(row.session_id ?? ''),
    sessionTitle: String(row.session_title ?? ''),
    sourceKind: String(row.source_kind ?? ''),
    sourceLabel: String(row.source_label ?? ''),
    turn: row.turn === null || row.turn === undefined ? null : Number(row.turn),
    createdAt: String(row.created_at ?? ''),
  }
}

const COLUMNS = 'id, text, session_id, session_title, source_kind, source_label, turn, created_at'

export function createFavoritesStore(options = {}) {
  const path = options.path || favoritesDbPath(options.env || process.env)
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA busy_timeout = 5000')
    if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL')
    db.exec(`
      CREATE TABLE IF NOT EXISTS favorites (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        text TEXT NOT NULL,
        session_id TEXT NOT NULL DEFAULT '',
        session_title TEXT NOT NULL DEFAULT '',
        source_kind TEXT NOT NULL DEFAULT '',
        source_label TEXT NOT NULL DEFAULT '',
        turn INTEGER,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_favorites_created
        ON favorites (created_at DESC, id DESC);
    `)
  } catch (error) {
    try {
      db.close()
    } catch {
      // ignore close failure after a failed setup
    }
    throw error
  }

  const insert = db.prepare(`
    INSERT INTO favorites (text, session_id, session_title, source_kind, source_label, turn, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)
  const byId = db.prepare(`SELECT ${COLUMNS} FROM favorites WHERE id = ?`)
  const listStmt = db.prepare(`SELECT ${COLUMNS} FROM favorites ORDER BY created_at DESC, id DESC LIMIT ?`)
  const countStmt = db.prepare('SELECT COUNT(*) AS total FROM favorites')
  const deleteStmt = db.prepare('DELETE FROM favorites WHERE id = ?')
  let closed = false

  const ensureOpen = () => {
    if (closed) throw new Error('favorites store is closed')
  }

  return {
    path,
    create(input = {}) {
      ensureOpen()
      const text = cleanFavoriteText(input.text)
      const turn = Number.isInteger(input.turn) && input.turn > 0 ? input.turn : null
      const createdAt = new Date().toISOString()
      const result = insert.run(
        text,
        cleanField(input.sessionId),
        cleanField(input.sessionTitle),
        cleanField(input.sourceKind, 100),
        cleanField(input.sourceLabel, 100),
        turn,
        createdAt,
      )
      const row = byId.get(Number(result.lastInsertRowid))
      return rowToFavorite(row)
    },
    list(options = {}) {
      ensureOpen()
      const limit = Number.isInteger(options.limit) && options.limit > 0 ? Math.min(options.limit, 1000) : 500
      const items = listStmt.all(limit).map(rowToFavorite)
      const total = Number(countStmt.get().total)
      return { items, total }
    },
    remove(id) {
      ensureOpen()
      const numeric = Number(id)
      if (!Number.isInteger(numeric) || numeric <= 0) return false
      return Number(deleteStmt.run(numeric).changes) > 0
    },
    close() {
      if (closed) return
      closed = true
      try {
        db.close()
      } catch {
        // ignore close errors during unload
      }
    },
  }
}
