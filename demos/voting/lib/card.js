// Digital ID cards in the Exiom credential format: each fact is hashed on its own with a random salt, and the
// issuer signs the list of hashes. Showing a fact means handing over its salt. Everything else stays hidden.
{
  const { ed25519, secp256k1, keccak_256: keccak, sha256 } = globalThis.Noble
  const utf8 = s => new TextEncoder().encode(s), hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
  const bytes = h => { const s = String(h).replace(/^0x/, ''); if (!/^([0-9a-f]{2})*$/i.test(s)) throw new Error('bad hex'); return Uint8Array.from(s.match(/../g) || [], x => parseInt(x, 16)) }
  /** RFC 8785 JSON, the same as the Exiom server uses. */
  function jcs(v) {
    if (v === null || typeof v === 'boolean' || typeof v === 'number' || typeof v === 'string') return JSON.stringify(v)
    if (Array.isArray(v)) return '[' + v.map(jcs).join(',') + ']'
    return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + jcs(v[k])).join(',') + '}'
  }
  const digest = v => sha256(utf8(jcs(v))), hashOf = d => hex(digest([d.salt, d.key, d.value]))
  const addressOf = pub => '0x' + hex(keccak(pub.slice(1)).slice(12))
  const issuerAddress = secret => addressOf(secp256k1.getPublicKey(bytes(secret), false))

  /** Used by the built-in identity office. With an API key, Exiom's own POST /v1/credentials does this instead. */
  function issue(secret, { id, subject, schema, claims, days }) {
    const now = new Date(), disclosures = Object.keys(claims).map(key => ({ key, value: claims[key], salt: hex(crypto.getRandomValues(new Uint8Array(16))) }))
    const envelope = { credential_id: id, issuer: issuerAddress(secret), subject, schema_id: schema, disclosure_hashes: disclosures.map(hashOf).sort(), issued_at: now.toISOString(), expires_at: new Date(+now + days * 864e5).toISOString() }
    const s = secp256k1.sign(digest(envelope), bytes(secret))
    return { envelope, signature: '0x' + hex(s.toCompactRawBytes()) + (27 + s.recovery).toString(16), disclosures }
  }
  const signerOf = c => { const b = bytes(c.signature); if (b.length !== 65) throw new Error('bad signature'); return addressOf(secp256k1.Signature.fromCompact(b.slice(0, 64)).addRecoveryBit(b[64] - 27).recoverPublicKey(digest(c.envelope)).toRawBytes(false)) }

  // The wallet's own key. The card names its public half, so a copied card is no use without the device it was made for.
  const newHolder = () => { const secret = ed25519.utils.randomPrivateKey(); return { secret: hex(secret), subject: 'voter:' + hex(ed25519.getPublicKey(secret)) } }
  const bound = p => digest({ credential_id: p.credential.envelope.credential_id, disclosed: p.disclosed, binding: p.binding })
  /** Shows only the named facts, for one verifier and one use. This runs on the holder's device. */
  function present(card, holderSecret, keys, verifier, purpose, nonce) {
    const p = { credential: { envelope: card.envelope, signature: card.signature }, disclosed: keys.map(k => { const d = card.disclosures.find(x => x.key === k); if (!d) throw new Error(`The card has no “${k}”`); return d }), binding: { verifier, purpose, nonce, presented_at: new Date().toISOString() } }
    return { presentation: p, holder_signature: hex(ed25519.sign(bound(p), bytes(holderSecret))) }
  }
  const text = (v, n) => typeof v === 'string' && v.length > 0 && v.length <= n
  function wellFormed(p) {
    const e = p?.credential?.envelope, b = p?.binding
    return !!e && text(e.credential_id, 80) && text(e.issuer, 80) && text(e.subject, 256) && (e.schema_id === null || typeof e.schema_id === 'string') && Array.isArray(e.disclosure_hashes) && e.disclosure_hashes.length <= 100 && e.disclosure_hashes.every(h => text(h, 64)) && text(e.issued_at, 40) && text(e.expires_at, 40)
      && text(p.credential.signature, 200) && Array.isArray(p.disclosed) && p.disclosed.length <= 100 && p.disclosed.every(d => d && text(d.key, 80) && text(d.salt, 80) && ['string', 'boolean', 'number'].includes(typeof d.value)) && !!b && text(b.verifier, 256) && text(b.nonce, 256) && text(b.presented_at, 40)
  }
  /** Is this presentation from the person the card was made for? */
  function heldBy(p, signature) { try { const m = /^voter:([0-9a-f]{64})$/.exec(p.credential.envelope.subject); return !!m && ed25519.verify(bytes(signature), bound(p), bytes(m[1])) } catch { return false } }
  /** The issuer's signature, the facts and the date. Mirrors Exiom's POST /v1/credential-presentations/verify. */
  function verify(p, issuer) {
    const e = p.credential.envelope, no = reason => ({ valid: false, reason, disclosed: {} })
    try { if (signerOf(p.credential) !== e.issuer.toLowerCase()) return no('signature does not match issuer') } catch { return no('malformed signature') }
    if (e.issuer.toLowerCase() !== issuer.toLowerCase()) return no('issuer is not a recognised platform signer')
    const disclosed = {}
    for (const d of p.disclosed) { if (!e.disclosure_hashes.includes(hashOf(d))) return no(`disclosed field '${d.key}' does not match the credential`); disclosed[d.key] = d.value }
    return new Date(e.expires_at) < new Date() ? { ...no('expired'), disclosed } : { valid: true, disclosed }
  }
  globalThis.Card = { jcs, issue, issuerAddress, newHolder, present, wellFormed, heldBy, verify, hashOf }
}
