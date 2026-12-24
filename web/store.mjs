// Everything the website remembers, in one SQLite file: the houses (only their house.json),
// their scores under each version of the rules, and links to posted videos.
// No names of people, no addresses of visitors, no pictures.

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

// Opens the storage named by the settings: a file by default, or Google Firestore when
// BESTHOUSE_STORE is "firestore". Both offer the same functions; always await the answers.
export async function storeFromSettings(env, defaultFile) {
  if (env.BESTHOUSE_STORE === 'firestore') {
    const { openFirestore } = await import('./store.firestore.mjs');
    return openFirestore({ projectId: env.BESTHOUSE_GCP_PROJECT || undefined, prefix: env.BESTHOUSE_FIRESTORE_PREFIX || '' });
  }
  if (env.BESTHOUSE_STORE && env.BESTHOUSE_STORE !== 'file') throw new Error('BESTHOUSE_STORE must be "file" or "firestore"');
  if (env.K_SERVICE) throw new Error('on Cloud Run set BESTHOUSE_STORE=firestore: files there are lost whenever the website stops');
  return openStore(path.resolve(env.BESTHOUSE_DB || defaultFile));
}

export function openStore(file) {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS houses (
      code TEXT PRIMARY KEY,            -- the short public code in the page address
      created_at TEXT NOT NULL,
      layout_hash TEXT NOT NULL UNIQUE, -- fingerprint of the layout, to spot the same home twice
      house_json TEXT NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,               -- 'flat' or 'house'
      origin TEXT NOT NULL,             -- 'real' or 'concept'
      bedrooms INTEGER NOT NULL,
      area REAL NOT NULL,
      listed INTEGER NOT NULL,          -- 1: shown on the leaderboard (the default for a scored home)
      hidden INTEGER NOT NULL DEFAULT 0,-- 1: taken down by the website's keeper
      edit_key_hash TEXT NOT NULL       -- lets the sender add a video or remove the home
    );
    CREATE TABLE IF NOT EXISTS scores (
      code TEXT NOT NULL REFERENCES houses(code) ON DELETE CASCADE,
      rules_version TEXT NOT NULL,
      total INTEGER NOT NULL,
      max_total INTEGER NOT NULL,
      result_json TEXT NOT NULL,
      scored_at TEXT NOT NULL,
      PRIMARY KEY (code, rules_version)
    );
    CREATE INDEX IF NOT EXISTS scores_by_total ON scores (rules_version, total);
    CREATE TABLE IF NOT EXISTS videos (
      id INTEGER PRIMARY KEY,
      code TEXT NOT NULL REFERENCES houses(code) ON DELETE CASCADE,
      platform TEXT NOT NULL,
      video_id TEXT NOT NULL,
      url TEXT NOT NULL,
      added_at TEXT NOT NULL,
      UNIQUE (code, url)
    );
  `);

  const q = (sql) => db.prepare(sql);
  const now = () => new Date().toISOString();
  const PUBLIC = 'h.listed = 1 AND h.hidden = 0';

  // Filters for the leaderboard, as SQL plus its values.
  const filterSql = ({ bedrooms, kind, origin }) => {
    const where = [], values = [];
    if (bedrooms === '4+') where.push('h.bedrooms >= 4');
    else if (bedrooms !== undefined && bedrooms !== null && bedrooms !== '') { where.push('h.bedrooms = ?'); values.push(Number(bedrooms)); }
    if (kind) { where.push('h.kind = ?'); values.push(kind); }
    if (origin) { where.push('h.origin = ?'); values.push(origin); }
    return { sql: where.length ? ` AND ${where.join(' AND ')}` : '', values };
  };

  return {
    close: () => db.close(),

    // Adds a home with its score, all or nothing. False when the layout is already there.
    addHouse(row, result) {
      db.exec('BEGIN IMMEDIATE');
      try {
        if (this.findByHash(row.layoutHash)) { db.exec('ROLLBACK'); return false; }
        q(`INSERT INTO houses (code, created_at, layout_hash, house_json, name, kind, origin, bedrooms, area, listed, edit_key_hash)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(row.code, now(), row.layoutHash, JSON.stringify(row.house), row.house.name, row.kind, row.origin, row.bedrooms, row.area, row.listed ? 1 : 0, row.editKeyHash);
        this.saveScore(row.code, result);
        db.exec('COMMIT');
        return true;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    saveScore(code, result) {
      q(`INSERT INTO scores (code, rules_version, total, max_total, result_json, scored_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (code, rules_version) DO UPDATE SET total = excluded.total, max_total = excluded.max_total, result_json = excluded.result_json, scored_at = excluded.scored_at`)
        .run(code, result.rulesVersion, result.total, result.maxTotal, JSON.stringify(result), now());
    },
    codeExists: (code) => !!q('SELECT 1 FROM houses WHERE code = ?').get(code),
    findByHash: (hash) => q('SELECT code FROM houses WHERE layout_hash = ?').get(hash)?.code ?? null,

    // One house with its score under the given rules, or null.
    getHouse(code, rulesVersion) {
      const row = q(`SELECT h.*, s.total, s.max_total, s.result_json, s.rules_version FROM houses h
                     LEFT JOIN scores s ON s.code = h.code AND s.rules_version = ? WHERE h.code = ?`).get(rulesVersion, code);
      if (!row) return null;
      return { ...row, house: JSON.parse(row.house_json), result: row.result_json ? JSON.parse(row.result_json) : null };
    },
    // Its place on the public leaderboard: best score first, earlier homes first among equals.
    rankOf(code, rulesVersion) {
      const me = q(`SELECT s.total, h.created_at, h.listed, h.hidden FROM houses h JOIN scores s ON s.code = h.code AND s.rules_version = ? WHERE h.code = ?`).get(rulesVersion, code);
      if (!me || !me.listed || me.hidden) return null;
      const ahead = q(`SELECT COUNT(*) AS n FROM houses h JOIN scores s ON s.code = h.code AND s.rules_version = ?
                       WHERE ${PUBLIC} AND (s.total > ? OR (s.total = ? AND h.created_at < ?))`).get(rulesVersion, me.total, me.total, me.created_at).n;
      const all = q(`SELECT COUNT(*) AS n FROM houses h JOIN scores s ON s.code = h.code AND s.rules_version = ? WHERE ${PUBLIC}`).get(rulesVersion).n;
      return { rank: ahead + 1, of: all };
    },
    leaderboard({ rulesVersion, bedrooms, kind, origin, worstFirst = false, limit = 50, offset = 0 }) {
      const f = filterSql({ bedrooms, kind, origin });
      const total = q(`SELECT COUNT(*) AS n FROM houses h JOIN scores s ON s.code = h.code AND s.rules_version = ? WHERE ${PUBLIC}${f.sql}`).get(rulesVersion, ...f.values).n;
      const order = worstFirst ? 's.total ASC, h.created_at ASC' : 's.total DESC, h.created_at ASC';
      const rows = q(`SELECT h.code, h.name, h.kind, h.origin, h.bedrooms, h.area, h.house_json, h.created_at, s.total, s.max_total, s.result_json,
                        (SELECT COUNT(*) FROM videos v WHERE v.code = h.code) AS videos
                      FROM houses h JOIN scores s ON s.code = h.code AND s.rules_version = ?
                      WHERE ${PUBLIC}${f.sql} ORDER BY ${order} LIMIT ? OFFSET ?`).all(rulesVersion, ...f.values, limit, offset);
      return {
        total,
        rows: rows.map((r, i) => ({ ...r, place: offset + i + 1, house: JSON.parse(r.house_json), result: JSON.parse(r.result_json) })),
      };
    },
    counts(rulesVersion) {
      return q(`SELECT COUNT(*) AS homes, COALESCE(ROUND(AVG(s.total)), 0) AS average FROM houses h JOIN scores s ON s.code = h.code AND s.rules_version = ? WHERE ${PUBLIC}`).get(rulesVersion);
    },

    listVideos: (code) => q('SELECT id, platform, video_id, url FROM videos WHERE code = ? ORDER BY id').all(code),
    addVideo(code, v) {
      q('INSERT OR IGNORE INTO videos (code, platform, video_id, url, added_at) VALUES (?, ?, ?, ?, ?)').run(code, v.platform, v.videoId, v.url, now());
    },
    removeVideo: (code, url) => q('DELETE FROM videos WHERE code = ? AND url = ?').run(code, url).changes,

    setListed: (code, listed) => q('UPDATE houses SET listed = ? WHERE code = ?').run(listed ? 1 : 0, code).changes,
    setHidden: (code, hidden) => q('UPDATE houses SET hidden = ? WHERE code = ?').run(hidden ? 1 : 0, code).changes,
    deleteHouse: (code) => q('DELETE FROM houses WHERE code = ?').run(code).changes,

    // Homes whose score is from one of these older rules, and that have none under the current ones.
    outdated: (rulesVersion, older) => q(`SELECT h.code, h.house_json FROM houses h WHERE NOT EXISTS (SELECT 1 FROM scores s WHERE s.code = h.code AND s.rules_version = ?)
        AND EXISTS (SELECT 1 FROM scores s WHERE s.code = h.code AND s.rules_version IN (${older.map(() => '?').join(', ')})) ORDER BY h.created_at`)
      .all(rulesVersion, ...older).map((r) => ({ code: r.code, house: JSON.parse(r.house_json) })),

    // For the keeper's tools.
    allHouses: () => q('SELECT code, name, created_at, listed, hidden, house_json FROM houses ORDER BY created_at').all().map((r) => ({ ...r, house: JSON.parse(r.house_json) })),
    scoreOf: (code, rulesVersion) => q('SELECT total FROM scores WHERE code = ? AND rules_version = ?').get(code, rulesVersion)?.total ?? null,
  };
}
