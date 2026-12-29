// The draw itself, and the checks on its receipt. No page code and no network, so the
// page, the command-line checker and the tests all run exactly this file.
{
  const { bls12_381: bls, keccak_256: keccak, sha256 } = globalThis.Noble

  const BEACON = 'random.beacon.v1'
  const DST = 'EXIOM_ORACLE_DUTY_V1_BLS12381G1_XMD:SHA-256_SSWU_RO_'
  const MAX = { entries: 1000, name: 80, title: 80 }

  // ---------------------------------------------------------- bytes
  const utf8 = s => new TextEncoder().encode(s)
  const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
  function bytes(h, length) {
    const s = String(h).replace(/^0x/, '')
    if (!/^([0-9a-f]{2})*$/i.test(s) || (length && s.length !== length * 2)) throw new Error('That isn’t valid hex')
    return Uint8Array.from(s.match(/../g) || [], x => parseInt(x, 16))
  }
  const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length } return out }
  const word = v => bytes(BigInt(v).toString(16).padStart(64, '0'), 32)

  // ---------------------------------------------------------- the list and its lock code
  const tidy = s => String(s).normalize('NFC').replace(/\s+/g, ' ').trim()
  /** One entry per line. A name on two lines gets two tickets. */
  const names = text => text.split(/\r?\n/).map(tidy).filter(Boolean)

  /**
   * Everything that decides the draw, in one fixed order. Changing any of it changes the lock code.
   * round is the Oracle round whose number will be used.
   */
  const lockText = d => JSON.stringify(['exiom-fair-draw-1', d.title, d.pick, d.round, d.locked_at, d.entries])
  const lockCode = d => hex(sha256(utf8(lockText(d))))

  // ---------------------------------------------------------- choosing
  /** A ticket's score. Nobody can know it before the Oracle's number exists. */
  const score = (number, lock, ticket) => hex(sha256(join(bytes(number, 32), bytes(lock, 32), word(ticket))))
  /** Every ticket with its score, lowest first. The first `pick` of them win. */
  const rank = (number, lock, entries) => entries
    .map((name, i) => ({ ticket: i + 1, name, score: score(number, lock, i + 1) }))
    .sort((a, b) => (a.score < b.score ? -1 : a.score > b.score ? 1 : 0))

  // ---------------------------------------------------------- the Oracle's signature
  const typeId = name => '0x' + hex(keccak(utf8(name)))
  const field = (b, i) => BigInt('0x' + hex(b.subarray(i * 64 + 16, i * 64 + 64)))
  const points = new Map()
  function memberKey(h) {
    if (!points.has(h)) {
      const b = bytes(h, 256), f2 = i => bls.fields.Fp2.create({ c0: field(b, i), c1: field(b, i + 1) })
      const p = bls.G2.ProjectivePoint.fromAffine({ x: f2(0), y: f2(2) }); p.assertValidity(); points.set(h, p)
    }
    return points.get(h)
  }
  /** The exact 32 bytes the members sign, rebuilt from the round's own fields. */
  function digest(o, chainId, gate) {
    const domain = keccak(join(
      keccak(utf8('EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)')),
      keccak(utf8('EXIOM Oracle')), keccak(utf8('1')), word(chainId), word(gate)))
    const round = keccak(join(
      keccak(utf8('Attestation(bytes32 typeId,bytes32 payloadHash,uint256 dutyId,uint64 timestamp,bytes32 nonce)')),
      bytes(o.type_id, 32), keccak(bytes(o.payload)), word(o.duty_id), word(o.timestamp), bytes(o.nonce, 32)))
    return keccak(join(Uint8Array.of(0x19, 0x01), domain, round))
  }
  function signedBy(keys, message, signature) {
    const b = bytes(signature, 128), sig = bls.G1.ProjectivePoint.fromAffine({ x: field(b, 0), y: field(b, 1) }); sig.assertValidity()
    const all = keys.map(memberKey).reduce((a, c) => a.add(c))
    return bls.shortSignatures.verify(sig, bls.shortSignatures.hash(message, utf8(DST)), all)
  }
  const randomNumber = signature => '0x' + hex(keccak(bytes(signature, 128)))
  const roundOf = o => Number(BigInt('0x' + hex(bytes(o.payload, 32))))

  /**
   * Did enough of the Oracle's registered members really sign this round?
   * trusted = { chain_id, gate_address, threshold, members: { address: public key } }, never taken from the receipt.
   */
  function checkRound(o, trusted) {
    const no = detail => ({ ok: false, detail })
    try {
      if (o.type_id.toLowerCase() !== typeId(BEACON)) return no('This isn’t one of the Oracle’s random-number rounds.')
      const signers = o.signers.map(s => s.toLowerCase())
      if (new Set(signers).size !== signers.length) return no('The same member is listed twice.')
      if (signers.length < trusted.threshold) return no(`Only ${signers.length} signed, and ${trusted.threshold} are needed.`)
      const strangers = signers.filter(s => !trusted.members[s])
      if (strangers.length) return no(`${strangers.length === 1 ? 'One signer isn’t' : strangers.length + ' signers aren’t'} on the Oracle’s list of members.`)
      if (!signedBy(signers.map(s => trusted.members[s]), digest(o, trusted.chain_id, trusted.gate_address), o.signature)) return no('The members’ signature doesn’t match this round.')
      return { ok: true, detail: `${signers.length} members signed it, and ${trusted.threshold} are needed.` }
    } catch { return no('The signature is damaged or made up.') }
  }

  // ---------------------------------------------------------- receipts
  /** From an API answer, keep only what a receipt needs. */
  const roundFromApi = a => ({ duty_id: a.duty_id, type_id: a.type_id, payload: a.payload, timestamp: a.timestamp, nonce: a.nonce, signature: a.aggregate_signature, signers: a.signers })

  function draw(d, o) {
    const lock = lockCode(d), number = randomNumber(o.signature)
    return { kind: 'exiom-fair-draw', version: 1, title: d.title, pick: d.pick, round: d.round, locked_at: d.locked_at, entries: d.entries, lock, oracle: o, number, winners: rank(number, lock, d.entries).slice(0, d.pick).map(({ ticket, name }) => ({ ticket, name })) }
  }

  /** A receipt from a file can hold anything, so its shape is checked before anything reads it. */
  function parse(text) {
    let r; try { r = typeof text === 'string' ? JSON.parse(text) : text } catch { throw new Error('This file isn’t a receipt. It can’t be read.') }
    const str = (v, n) => typeof v === 'string' && v.length <= n, int = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi, o = r?.oracle
    if (r?.kind !== 'exiom-fair-draw' || r.version !== 1) throw new Error('This file isn’t a fair draw receipt.')
    if (!str(r.title, 200) || !int(r.round, 0, 1e12) || !int(r.locked_at, 0, 1e12) || !str(r.lock, 200) || !str(r.number, 200)
      || !Array.isArray(r.entries) || !r.entries.length || r.entries.length > 5000 || !r.entries.every(e => str(e, 400)) || !int(r.pick, 1, r.entries.length)
      || !Array.isArray(r.winners) || r.winners.length > 5000 || !r.winners.every(w => w && int(w.ticket, 0, 1e6) && str(w.name, 400))
      || !o || !/^\d{1,18}$/.test(o.duty_id) || !str(o.type_id, 200) || !str(o.payload, 2000) || !int(o.timestamp, 0, 1e12) || !str(o.nonce, 200) || !str(o.signature, 2000)
      || !Array.isArray(o.signers) || o.signers.length > 200 || !o.signers.every(s => str(s, 100))) throw new Error('This receipt has a part missing or damaged.')
    return r
  }

  /**
   * Six questions, answered from the receipt and the Oracle's own list of members.
   * sent = the lock code people were given before the draw. Without it, the last question stays open (ok: null).
   */
  function check(r, trusted, sent) {
    const lock = lockCode(r), n = x => x.toLowerCase().replace(/^0x/, ''), many = r.pick > 1
    const listOk = lock === n(r.lock)
    let round = null, number = null
    try { round = roundOf(r.oracle) } catch { }
    try { number = randomNumber(r.oracle.signature) } catch { }
    const oracle = checkRound(r.oracle, trusted), numberOk = !!number && n(number) === n(r.number)
    let should = null
    try { should = rank(r.number, r.lock, r.entries).slice(0, r.pick) } catch { }
    const winnersOk = !!should && should.length === r.winners.length && should.every((w, i) => w.ticket === r.winners[i].ticket && w.name === r.winners[i].name)
    const want = sent === undefined || sent === null || !String(sent).trim() ? null : n(String(sent).replace(/\s+/g, ''))
    return [
      { id: 'list', ok: listOk, title: 'The list matches its lock code', detail: listOk ? `All ${r.entries.length} tickets are as they were when the list was locked.` : 'Something on the list changed after it was locked.' },
      { id: 'round', ok: round === r.round, title: 'It used the round it promised', detail: round === r.round ? `Round ${r.round} was chosen before the draw.` : `It promised round ${r.round}, but this number comes from ${round === null ? 'somewhere else' : 'round ' + round}.` },
      { id: 'oracle', ok: oracle.ok, title: 'The Oracle signed that round', detail: oracle.detail },
      { id: 'number', ok: numberOk, title: 'The number comes from that signature', detail: numberOk ? 'Nobody typed it in or changed it.' : 'The number on the receipt isn’t the one the signature gives.' },
      { id: 'winner', ok: winnersOk, title: many ? 'The number picks these names' : 'The number picks this name', detail: winnersOk ? 'Working out every score again gives the same result.' : should ? `The number really picks ${should.slice(0, 3).map(w => w.name).join(', ')}${should.length > 3 ? ' and others' : ''}.` : 'The scores can’t be worked out from this receipt.' },
      { id: 'sent', ok: want === null ? null : want === n(r.lock), title: 'The lock code is the one everyone was sent', detail: want === null ? 'Paste the code you were sent before the draw to check this.' : want === n(r.lock) ? 'So the list was fixed before the number existed.' : 'This isn’t the code people were sent. The list was swapped and locked again.' }
    ]
  }
  /** The number already existed when the list was locked, so the draw shows the method and proves nothing. */
  const isRehearsal = r => r.oracle.timestamp <= r.locked_at

  globalThis.FairDraw = { BEACON, MAX, typeId, tidy, names, lockText, lockCode, score, rank, digest, checkRound, randomNumber, roundOf, roundFromApi, draw, parse, check, isRehearsal, hex, bytes }
}
