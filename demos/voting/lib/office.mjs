// The state identity office. It checks who people are and gives them a digital ID card in the Exiom format.
// With EXIOM_API_KEY set, Exiom issues and checks the cards. Without it, this file does the same job locally.
import { randomBytes } from 'node:crypto'
import { id, now } from './db.mjs'
const API = process.env.EXIOM_API || 'https://api.exiom.network', KEY = process.env.EXIOM_API_KEY || '', DAYS = 90
export const SCHEMA = 'demo.voter-id.v1', AGES = [16, 17, 18, 21], STAYS = [0, 30, 60, 90, 180]
const BANDS = [[25, '18 to 24'], [35, '25 to 34'], [50, '35 to 49'], [65, '50 to 64'], [200, '65 and over']]
export const BAND_NAMES = BANDS.map(b => b[1])

class Refused extends Error { constructor(status, message) { super(message); this.status = status } }
async function exiom(path, body, auth, method = 'POST') {
  let r; try { r = await fetch(API + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth ? { 'X-XEQM-Api-Key': KEY } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000) }) } catch { throw new Refused(502, 'Exiom can’t be reached right now. Try again in a minute.') }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Refused(502, `Exiom answered ${r.status}: ${j.detail || j.title || 'no reason given'}`); return j
}
export function yearsSince(date, on = new Date()) { const d = new Date(date + 'T00:00:00Z'); let y = on.getUTCFullYear() - d.getUTCFullYear(); if (on.getUTCMonth() < d.getUTCMonth() || (on.getUTCMonth() === d.getUTCMonth() && on.getUTCDate() < d.getUTCDate())) y--; return y }

export function makeOffice(db) {
  const secret = db.setting('signing_key', () => randomBytes(32).toString('hex')), issuer = Card.issuerAddress(secret), live = !!KEY
  const realDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(+new Date(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s)

  function record(account, d) {
    const name = String(d.full_name || '').normalize('NFC').replace(/\s+/g, ' ').trim(), street = String(d.street || '').trim(), today = new Date().toISOString().slice(0, 10)
    if (name.length < 2 || name.length > 80) throw new Refused(422, 'Enter your full name.')
    if (!realDate(d.birth_date) || d.birth_date > today || yearsSince(d.birth_date) > 120) throw new Refused(422, 'Enter a real birth date.')
    if (street.length < 3 || street.length > 120) throw new Refused(422, 'Enter your street address.')
    if (!realDate(d.moved_in) || d.moved_in > today || d.moved_in < d.birth_date) throw new Refused(422, 'Enter the date you moved in. It can’t be in the future or before you were born.')
    // The same person gets the same number whichever account they use.
    db.run('INSERT INTO people VALUES (?,?,?) ON CONFLICT DO NOTHING', randomBytes(16).toString('hex'), name.toLowerCase(), d.birth_date)
    const { ref } = db.get('SELECT ref FROM people WHERE full_name = ? AND birth_date = ?', name.toLowerCase(), d.birth_date)
    db.run('INSERT INTO homes VALUES (?,?,?,?,?,?,?,?) ON CONFLICT (account) DO UPDATE SET ref = excluded.ref, shown_name = excluded.shown_name, street = excluded.street, state_id = excluded.state_id, county_id = excluded.county_id, citizen = excluded.citizen, moved_in = excluded.moved_in', account, ref, name, street, d.state_id, d.county_id, d.citizen ? 1 : 0, d.moved_in)
    return { ref, name, street }
  }
  /** Works out the yes-or-no facts, so nobody ever needs the birthday or the moving date. */
  function claims(d, who, place) {
    const age = yearsSince(d.birth_date), stayed = Math.floor((Date.now() - new Date(d.moved_in + 'T00:00:00Z')) / 864e5)
    return { full_name: who.name, birth_date: d.birth_date, street_address: who.street, moved_in: d.moved_in, state: place.state, county: place.county, citizen: !!d.citizen, person: who.ref, ...Object.fromEntries(AGES.map(n => [`age_over_${n}`, age >= n])), ...Object.fromEntries(STAYS.filter(Boolean).map(n => [`resident_${n}_days`, stayed >= n])), age_band: age < 18 ? 'Under 18' : BANDS.find(b => age < b[0])[1] }
  }
  async function issue(account, subject, d, place) {
    if (!/^voter:[0-9a-f]{64}$/.test(subject)) throw new Refused(422, 'The wallet’s key is missing.')
    const who = record(account, d), c = claims(d, who, place)
    let card
    if (live) { const r = await exiom('/v1/credentials', { subject, claims: c, ttl: `P${DAYS}D`, schema_id: SCHEMA }, true); card = { envelope: r.envelope, signature: r.signature, disclosures: r.disclosures } }
    else card = Card.issue(secret, { id: id('card'), subject, schema: SCHEMA, claims: c, days: DAYS })
    const e = card.envelope, before = db.get('SELECT card_id, source FROM cards WHERE account = ? AND revoked_at IS NULL', account)
    db.tx(() => {
      db.run('UPDATE cards SET revoked_at = ? WHERE account = ? AND revoked_at IS NULL', now(), account)
      db.run('INSERT INTO cards VALUES (?,?,?,?,?,?,?,?,NULL)', e.credential_id, account, who.ref, d.state_id, e.issuer, live ? 'exiom' : 'demo', now(), Math.floor(new Date(e.expires_at) / 1000))
    })
    // The register above already refuses the old card. Telling Exiom too means nobody else accepts it either.
    if (before?.source === 'exiom') await exiom(`/v1/credentials/${encodeURIComponent(before.card_id)}`, undefined, true, 'DELETE').catch(() => {})
    return card
  }
  /**
   * Is this card genuine, still good, and one of ours? A valid signature isn't enough on its own, because Exiom signs
   * cards for all its customers. So the office also looks the card up in its own register.
   */
  async function check(presentation) {
    const row = db.get('SELECT * FROM cards WHERE card_id = ?', presentation.credential.envelope.credential_id)
    if (!row) return { ok: false, code: 'unknown', reason: 'This card wasn’t issued by a state identity office.' }
    const r = row.source === 'exiom' ? await exiom('/v1/credential-presentations/verify', { presentation }) : Card.verify(presentation, issuer)
    if (row.revoked_at || r.reason === 'revoked') return { ok: false, code: 'revoked', reason: 'This card has been replaced or cancelled.' }
    if (r.reason === 'expired') return { ok: false, code: 'expired', reason: 'This card has expired. Get a new one from the identity office.' }
    if (r.reason === 'presentation nonce already used') return { ok: false, code: 'reused', reason: 'This showing of the card was already used. Show the card again.' }
    if (!r.valid) return { ok: false, code: 'altered', reason: /^disclosed field/.test(r.reason) ? 'A fact on this card was changed after it was signed.' : /signature|signer/.test(r.reason) ? 'The signature on this card isn’t genuine.' : `The card didn’t pass its check: ${r.reason}.` }
    return { ok: true, facts: r.disclosed, expires: row.expires }
  }
  const standing = cardId => { const r = db.get('SELECT * FROM cards WHERE card_id = ?', cardId); return !r ? 'not in the office’s register' : r.revoked_at ? 'cancelled by the office' : r.expires < now() ? 'expired' : 'good' }
  const home = account => { const h = db.get('SELECT p.birth_date, h.shown_name AS full_name, h.* FROM homes h JOIN people p ON p.ref = h.ref WHERE account = ?', account); const c = db.get('SELECT card_id, issued_at, expires, source FROM cards WHERE account = ? AND revoked_at IS NULL', account); return h && { ...h, citizen: !!h.citizen, card: c || null } }
  const revoke = account => db.run('UPDATE cards SET revoked_at = ? WHERE account = ? AND revoked_at IS NULL', now(), account).changes
  return { live, issue, check, standing, home, revoke, record, claims, db }
}
export { Refused }
