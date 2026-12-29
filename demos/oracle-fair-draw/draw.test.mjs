// node --test
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
await import('./vendor/noble.min.js'); await import('./draw.js'); await import('./recorded.js')

const F = FairDraw, { trusted, rounds } = RECORDED, o = rounds[0]
const list = n => Array.from({ length: n }, (_, i) => `Person ${i + 1}`)
const make = (extra = {}) => F.draw({ title: 'Test', pick: 2, round: F.roundOf(o), locked_at: 1700000000, entries: list(12), ...extra }, structuredClone(o))
const failed = (r, sent = r.lock, t = trusted) => F.check(r, t, sent).filter(c => !c.ok).map(c => c.id)

test('every saved round was really signed by the registered members', () => {
  for (const r of rounds) assert.equal(F.checkRound(r, trusted).ok, true, r.duty_id)
})
test('an honest receipt passes all six checks', () => assert.deepEqual(failed(make()), []))
test('the lock code is plain SHA-256 and the lowest score wins', () => {
  const r = make(), sha = (...p) => createHash('sha256').update(Buffer.concat(p)).digest('hex')
  assert.equal(r.lock, sha(Buffer.from(F.lockText(r))))
  const scores = r.entries.map((name, i) => { const n = Buffer.alloc(32); n.writeUInt32BE(i + 1, 28); return [sha(Buffer.from(r.number.slice(2), 'hex'), Buffer.from(r.lock, 'hex'), n), i + 1, name] }).sort()
  assert.deepEqual(r.winners, scores.slice(0, 2).map(([, ticket, name]) => ({ ticket, name })))
})
test('changing anything on the receipt is caught', () => {
  const change = f => { const r = make(), sent = r.lock; f(r); return failed(r, sent) }
  assert.ok(change(r => r.entries.push('Me')).includes('list'))
  assert.deepEqual(change(r => { r.title = 'Other' }), ['list'])
  assert.deepEqual(change(r => { r.locked_at++ }), ['list'])
  assert.deepEqual(change(r => { r.winners[0] = { ticket: 1, name: 'Person 1' } }), ['winner'])
  assert.deepEqual(change(r => { r.winners.reverse() }), ['winner'])
  assert.deepEqual(change(r => { r.winners.pop() }), ['winner'])
  assert.ok(change(r => { r.number = r.number.slice(0, -1) + (r.number.endsWith('0') ? '1' : '0') }).includes('number'))
  assert.ok(change(r => { r.pick = 3 }).includes('list'))
})
test('a different round is caught, even a real one', () => {
  const r = make(), sent = r.lock, other = structuredClone(rounds[1])
  const fake = { ...F.draw({ ...r }, other) }
  assert.deepEqual(failed(fake, sent), ['round'])
})
test('locking a changed list again only fails against the code that was sent', () => {
  const r = make(), again = F.draw({ ...r, entries: [...r.entries, 'Me'] }, r.oracle)
  assert.deepEqual(failed(again, r.lock), ['sent'])
  assert.equal(F.check(again, trusted).find(c => c.id === 'sent').ok, null)
})
test('signatures that aren’t good enough are refused', () => {
  const bad = f => { const x = structuredClone(o); f(x); return F.checkRound(x, trusted).ok }
  assert.equal(bad(x => { x.signers = x.signers.slice(0, 5) }), false)
  assert.equal(bad(x => { x.signers = [...x.signers.slice(0, 5), x.signers[0]] }), false)
  assert.equal(bad(x => { x.signers = x.signers.slice(0, 8) }), false)
  assert.equal(bad(x => { x.signers[0] = '0x' + '11'.repeat(20) }), false)
  assert.equal(bad(x => { x.timestamp++ }), false)
  assert.equal(bad(x => { x.payload = x.payload.slice(0, -1) + '0' }), false)
  assert.equal(bad(x => { x.type_id = F.typeId('price.reference.v1') }), false)
  assert.equal(bad(x => { x.signature = rounds[1].signature }), false)
  assert.equal(bad(x => { x.signature = '0x' + '00'.repeat(128) }), false)
  assert.equal(bad(x => { x.signature = 'nonsense' }), false)
})
test('keys on a receipt are never trusted', () => {
  assert.equal(F.checkRound(o, { ...trusted, members: Object.fromEntries(Object.entries(trusted.members).slice(1)) }).ok, false)
  assert.equal(F.checkRound(o, { ...trusted, gate_address: '0x' + '22'.repeat(20) }).ok, false)
})
test('damaged files are refused politely', () => {
  const r = make()
  assert.equal(F.parse(JSON.stringify(r)).lock, r.lock)
  for (const bad of ['', 'hello', '[]', 'null', '{}', JSON.stringify({ ...r, entries: [] }), JSON.stringify({ ...r, entries: [1] }), JSON.stringify({ ...r, pick: 99 }), JSON.stringify({ ...r, oracle: null }), JSON.stringify({ ...r, winners: [null] }), JSON.stringify({ ...r, round: 1.5 })]) assert.throws(() => F.parse(bad), /receipt/)
})
test('names are tidied the same way everywhere', () => {
  assert.deepEqual(F.names('  Zoë  Ng \r\n\n Zoe\u0308 Ng\n\tBo\t'), ['Zoë Ng', 'Zoë Ng', 'Bo'])
})
test('every ticket has the same chance', () => {
  // 6,000 made-up numbers over 6 tickets: about 1,000 wins each. The numbers are fixed, so this can't fail by luck.
  const wins = Array(6).fill(0), lock = 'ab'.repeat(32), e = list(6)
  for (let i = 0; i < 6000; i++) wins[F.rank(createHash('sha256').update('n' + i).digest('hex'), lock, e)[0].ticket - 1]++
  for (const w of wins) assert.ok(w > 900 && w < 1100, String(wins))
})
