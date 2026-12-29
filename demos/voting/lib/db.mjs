// Storage. The identity office and the voting system keep separate databases, as separate organisations would.
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

export const id = p => `${p}_${randomBytes(7).toString('hex')}`
export const now = () => Math.floor(Date.now() / 1000)
export const sha = s => createHash('sha256').update(s).digest('hex')

const VOTES = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS states (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, motto TEXT NOT NULL DEFAULT '', color TEXT NOT NULL, rules TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS counties (id TEXT PRIMARY KEY, state_id TEXT NOT NULL REFERENCES states(id), name TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE (state_id, name));
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('platform','state','county','observer','voter')), state_id TEXT REFERENCES states(id), county_id TEXT REFERENCES counties(id), pass TEXT NOT NULL, disabled INTEGER NOT NULL DEFAULT 0, sample INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS nonces (nonce TEXT PRIMARY KEY, user_id TEXT NOT NULL, state_id TEXT NOT NULL, expires INTEGER NOT NULL);
-- What the voting system knows about a voter: which facts were proven, and a number for the person. No name, birthday or address.
CREATE TABLE IF NOT EXISTS registrations (id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, user_id TEXT REFERENCES users(id), state_id TEXT NOT NULL REFERENCES states(id), county_id TEXT NOT NULL REFERENCES counties(id), person TEXT NOT NULL, card_id TEXT NOT NULL, proven TEXT NOT NULL, age_band TEXT, status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','cancelled','moved')), reason TEXT NOT NULL DEFAULT '', expires INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS one_registration ON registrations(person) WHERE status IN ('active','suspended');
CREATE TABLE IF NOT EXISTS refusals (id TEXT PRIMARY KEY, state_id TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS elections (id TEXT PRIMARY KEY, state_id TEXT NOT NULL REFERENCES states(id), county_id TEXT REFERENCES counties(id), title TEXT NOT NULL, opens INTEGER NOT NULL, closes INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','ready','open','closed','counted','certified')), public_key TEXT, seal TEXT, groups TEXT, rolls TEXT, opened_at INTEGER, closed_at INTEGER, counted_at INTEGER, certified_at INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS contests (id TEXT PRIMARY KEY, election_id TEXT NOT NULL REFERENCES elections(id) ON DELETE CASCADE, county_id TEXT REFERENCES counties(id), title TEXT NOT NULL, about TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL CHECK (kind IN ('choose','measure')), max INTEGER NOT NULL, position INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS options (id TEXT PRIMARY KEY, contest_id TEXT NOT NULL REFERENCES contests(id) ON DELETE CASCADE, label TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS holders (election_id TEXT NOT NULL REFERENCES elections(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id), public TEXT NOT NULL, proof TEXT NOT NULL, locked TEXT NOT NULL, halves TEXT, PRIMARY KEY (election_id, user_id));
CREATE TABLE IF NOT EXISTS stamp_keys (election_id TEXT NOT NULL REFERENCES elections(id) ON DELETE CASCADE, county_id TEXT NOT NULL, secret TEXT NOT NULL, public TEXT NOT NULL, PRIMARY KEY (election_id, county_id));
-- Who has collected a stamp. Kept without times, and without anything that could match a ballot.
CREATE TABLE IF NOT EXISTS stamps (election_id TEXT NOT NULL REFERENCES elections(id), person TEXT NOT NULL, county_id TEXT NOT NULL, hidden TEXT NOT NULL, age_band TEXT, PRIMARY KEY (election_id, person)) WITHOUT ROWID;
-- The ballot box. Stored in order of fingerprint, which is random, so not even the order of arrival is kept.
CREATE TABLE IF NOT EXISTS ballots (election_id TEXT NOT NULL REFERENCES elections(id), print TEXT NOT NULL, tracking TEXT NOT NULL, county_id TEXT NOT NULL, serial TEXT NOT NULL, stamp TEXT NOT NULL, votes TEXT NOT NULL, PRIMARY KEY (election_id, print), UNIQUE (election_id, serial)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS hours (election_id TEXT NOT NULL REFERENCES elections(id), county_id TEXT NOT NULL, hour INTEGER NOT NULL, ballots INTEGER NOT NULL, PRIMARY KEY (election_id, county_id, hour)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS results (election_id TEXT NOT NULL REFERENCES elections(id), contest_id TEXT NOT NULL, part TEXT NOT NULL, option_id TEXT NOT NULL, votes INTEGER NOT NULL, PRIMARY KEY (election_id, contest_id, part, option_id));
CREATE TABLE IF NOT EXISTS certifications (election_id TEXT NOT NULL REFERENCES elections(id), county_id TEXT NOT NULL, user_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (election_id, county_id));
-- Every choice made by the Oracle's numbers: ballot order, broken ties and spot checks.
CREATE TABLE IF NOT EXISTS draws (id TEXT PRIMARY KEY, purpose TEXT NOT NULL CHECK (purpose IN ('order','tie','check')), state_id TEXT NOT NULL, county_id TEXT, election_id TEXT, status TEXT NOT NULL CHECK (status IN ('waiting','done','void')), round INTEGER NOT NULL, lists TEXT NOT NULL, receipts TEXT, outcome TEXT, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, done_at INTEGER);
CREATE TABLE IF NOT EXISTS log (n INTEGER PRIMARY KEY, at INTEGER NOT NULL, user_id TEXT, who TEXT NOT NULL, state_id TEXT, county_id TEXT, action TEXT NOT NULL, detail TEXT NOT NULL, prev TEXT NOT NULL, hash TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS by_county ON registrations(state_id, county_id, status);`

const OFFICE = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS people (ref TEXT PRIMARY KEY, full_name TEXT NOT NULL, birth_date TEXT NOT NULL, UNIQUE (full_name, birth_date));
CREATE TABLE IF NOT EXISTS homes (account TEXT PRIMARY KEY, ref TEXT NOT NULL REFERENCES people(ref), shown_name TEXT NOT NULL, street TEXT NOT NULL, state_id TEXT NOT NULL, county_id TEXT NOT NULL, citizen INTEGER NOT NULL, moved_in TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cards (card_id TEXT PRIMARY KEY, account TEXT NOT NULL, ref TEXT NOT NULL, state_id TEXT NOT NULL, issuer TEXT NOT NULL, source TEXT NOT NULL, issued_at INTEGER NOT NULL, expires INTEGER NOT NULL, revoked_at INTEGER);`

function open(path, schema) {
  const db = new DatabaseSync(path); db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000;'); db.exec(schema)
  const cache = new Map(), q = s => { if (!cache.has(s)) cache.set(s, db.prepare(s)); return cache.get(s) }
  return {
    get: (s, ...a) => q(s).get(...a), all: (s, ...a) => q(s).all(...a), run: (s, ...a) => q(s).run(...a),
    /** All or nothing. */
    tx(f) { db.exec('BEGIN IMMEDIATE'); try { const r = f(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e } },
    setting(key, make) { const r = q('SELECT value FROM settings WHERE key = ?').get(key); if (r) return r.value; if (!make) return null; const v = make(); q('INSERT INTO settings VALUES (?, ?)').run(key, v); return v },
    close: () => db.close()
  }
}
export function openAll(dir) {
  if (dir !== ':memory:') mkdirSync(dir, { recursive: true })
  const at = f => (dir === ':memory:' ? dir : `${dir}/${f}`), votes = open(at('votes.db'), VOTES), office = open(at('office.db'), OFFICE)

  // Each entry holds the fingerprint of the one before it, so an entry can't be changed or removed quietly.
  const chain = e => sha(JSON.stringify([e.n, e.at, e.user_id, e.who, e.state_id, e.county_id, e.action, e.detail, e.prev]))
  votes.log = (user, action, detail, scope = {}) => {
    const last = votes.get('SELECT n, hash FROM log ORDER BY n DESC LIMIT 1'), e = { n: (last?.n || 0) + 1, at: scope.at ?? now(), user_id: user?.id ?? null, who: user ? `${user.name}, ${({ platform: 'platform administrator', state: 'state administrator', county: 'county clerk', observer: 'observer', voter: 'voter' })[user.role]}` : 'System', state_id: scope.state_id ?? user?.state_id ?? null, county_id: scope.county_id ?? user?.county_id ?? null, action, detail, prev: last?.hash || '' }
    votes.run('INSERT INTO log VALUES (?,?,?,?,?,?,?,?,?,?)', e.n, e.at, e.user_id, e.who, e.state_id, e.county_id, e.action, e.detail, e.prev, chain(e))
  }
  votes.checkLog = () => { let prev = '', n = 0; for (const e of votes.all('SELECT * FROM log ORDER BY n')) { if (e.n !== n + 1 || e.prev !== prev || chain(e) !== e.hash) return { ok: false, broken: n + 1 }; prev = e.hash; n = e.n } return { ok: true, entries: n, last: prev } }
  return { votes, office }
}

export function hashPassword(p) { const salt = randomBytes(16); return `${salt.toString('hex')}:${scryptSync(p.normalize('NFKC'), salt, 32).toString('hex')}` }
export function rightPassword(p, stored) { const [s, h] = stored.split(':'); return timingSafeEqual(scryptSync(p.normalize('NFKC'), Buffer.from(s, 'hex'), 32), Buffer.from(h, 'hex')) }
