// The six places. Each one owns its state, its picture, its controls and the
// API calls behind it. calls() returns exactly what the page shows as code.
(function (root) {
  const { rand, uuid, iso, b64, b64url, jcs, base58, P, data, duty, src, SIM, HOUR } = Core
  const box = (id, label, on, note = '') => `<label class="tick" for="${id}"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span>${label}${note ? ` <small>${note}</small>` : ''}</span></label>`
  const radios = (name, legend, list, value) => `<fieldset><legend>${legend}</legend><div class="pills">${list.map(([v, t]) => `<label class="pill" for="${name}-${v}"><input type="radio" name="${name}" id="${name}-${v}" value="${v}" ${v === value ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>`
  const did = seed => 'did:xeqm:' + base58(nacl.sign.keyPair.fromSeed(Hash.unhex(Hash.sha256(Hash.utf8(seed)))).publicKey)
  const APP = did('demo app'), FRIEND = did('demo friend'), CLERK = did('demo clerk')
  const WALLET = i => '0xDe3' + '0'.repeat(35) + ['A1', 'B2', 'C3', 'D4'][i]
  const problem = (status, title, detail, extra = {}) => ({ type: `${Core.API}/errors/${status}`, title, status, detail, ...extra })
  const now = Date.now()
  const signer = () => data[P.signer].signer_address

  // ============================================================ concert hall
  const FIELDS = [['name', 'Name', 'Mara Fontana'], ['birth_date', 'Birth date', '17 April 1988'], ['home_address', 'Home address', '12 Quay Street'], ['seat', 'Seat', 'Row 12'], ['over_18', 'Over 18', true]].map(([key, label, value]) => ({ key, label, value, salt: rand(16) }))
  const card = { id: uuid(), sig: '0x' + rand(64) + '1b', nonce: uuid(), friendSalt: rand(16) }
  const concert = {
    id: 'concert', place: 'Concert hall', icon: 'fact', title: 'Get in without showing your birthday',
    text: 'Mara’s ticket is a signed card with five facts on it. The door needs one of them. She chooses what to reveal, and the rest stays covered, even from the person checking.',
    more: ['A flat viewing where you prove your income is high enough, with no payslips handed over', 'A student discount on the night bus, without the driver seeing a name', 'A gym that checks you’re a member, and never learns which one'],
    state: { show: ['over_18'], copied: false },
    controls: s => `<fieldset><legend>What does Mara reveal?</legend><div class="ticks">${FIELDS.map(f => box('c-' + f.key, f.label, s.show.includes(f.key))).join('')}</div></fieldset>${box('c-copied', 'A younger friend copies the “Over 18” line from someone else’s card', s.copied)}`,
    read(s, t) { if (t.id === 'c-copied') { s.copied = t.checked; if (t.checked && !s.show.includes('over_18')) s.show.push('over_18') } else { const k = t.id.slice(2); s.show = t.checked ? [...s.show, k] : s.show.filter(x => x !== k); if (k === 'over_18' && !t.checked) s.copied = false } },
    result(s) {
      if (this.real) return this.real[2].body
      const prints = new Set(FIELDS.map(f => Hash.fingerprint(f.salt, f.key, f.value))), out = { valid: true, issuer: signer(), subject: 'ticket-holder-0417', disclosed: {}, expired: false, revoked: false }
      for (const f of FIELDS.filter(f => s.show.includes(f.key))) {
        const salt = s.copied && f.key === 'over_18' ? card.friendSalt : f.salt
        if (!prints.has(Hash.fingerprint(salt, f.key, f.value))) { out.valid = false; out.reason = `disclosed field '${f.key}' does not match the credential`; break }
        out.disclosed[f.key] = f.value
      }
      return out
    },
    art(s) { const r = this.result(s), open = r.valid && r.disclosed.over_18 === true; return Art.concert({ fields: FIELDS.map(f => ({ label: f.label, value: f.value === true ? 'Yes' : f.value, show: s.show.includes(f.key) })), open, forged: !r.valid }) },
    outcome(s) {
      const r = this.result(s), n = s.show.length
      if (!r.valid) return { ok: false, text: 'The doors stay shut. The copied line doesn’t match the fingerprints on this card, so nothing on it is trusted.' }
      if (!r.disclosed.over_18) return { ok: false, text: 'The doors stay shut. The card is genuine, but it doesn’t show that Mara is over 18.' }
      return { ok: true, text: `The doors open. The hall learned ${n} thing${n > 1 ? 's' : ''} about Mara${n < 5 ? ` and never saw the other ${5 - n}` : ', which is more than it needed'}.` }
    },
    calls(s) {
      const envelope = { credential_id: card.id, issuer: signer(), subject: 'ticket-holder-0417', schema_id: 'event-ticket.v1', disclosure_hashes: FIELDS.map(f => Hash.fingerprint(f.salt, f.key, f.value)).sort(), issued_at: iso(now), expires_at: iso(now + 30 * 24 * HOUR) }
      const disclosed = FIELDS.filter(f => s.show.includes(f.key)).map(f => ({ key: f.key, value: f.value, salt: s.copied && f.key === 'over_18' ? card.friendSalt : f.salt }))
      const binding = { verifier: 'concert-hall-door', purpose: 'entry', nonce: card.nonce, presented_at: iso(now) }
      const presentation = { credential: { envelope, signature: card.sig }, disclosed, binding }
      const claims = Object.fromEntries(FIELDS.map(f => [f.key, f.value]))
      const list = [{ name: 'Issue the card', say: 'The ticket seller sends the facts once. The API signs a card that holds a fingerprint of each fact, not the fact itself.', method: 'POST', path: '/v1/credentials', key: true, body: { subject: 'ticket-holder-0417', schema_id: 'event-ticket.v1', claims, ttl: 'P30D' }, status: 201,
        res: { credential_id: card.id, subject: envelope.subject, schema_id: 'event-ticket.v1', issuer: signer(), issued_at: envelope.issued_at, expires_at: envelope.expires_at, envelope, signature: card.sig, disclosures: FIELDS.map(({ key, value, salt }) => ({ key, value, salt })) }, hot: ['disclosure_hashes'], src: ['simulated', 'Simulated. The real call needs a key. The fingerprints are really computed; the ids and signature are made up.'] }]
      if (!disclosed.length) return list
      list.push({ name: 'Reveal some', say: 'Mara picks the fields to show. Everything else stays as a fingerprint.', method: 'POST', path: `/v1/credentials/${card.id}/present`, key: true, body: { disclose: s.show.filter(Boolean), verifier: binding.verifier, nonce: binding.nonce, purpose: 'entry' }, status: 200, res: presentation, hot: ['disclosed'], src: SIM },
        { name: 'Check at the door', say: 'Anyone can run this check, with no key. The answer holds only what Mara revealed. A “no” still comes back as HTTP 200, so read valid.', method: 'POST', path: '/v1/credential-presentations/verify', body: { presentation }, status: 200, res: this.result(s), hot: ['valid', 'reason', 'disclosed'], src: ['simulated', 'Simulated, because this card was never really issued.'], ask: 'The real API turns this card down, which is right: its signature is made up.' })
      if (this.real) this.real.slice(0, 3).forEach((r, i) => Object.assign(list[i], { res: r.body, status: r.status, src: ['live', 'Live answer, made with your own key.'], ask: null }, i === 2 && { body: { presentation: this.real[3] } }))
      return list
    },
  }

  // ============================================================ post office
  const seed = x => nacl.box.keyPair.fromSecretKey(nacl.randomBytes(32))
  const keys = { friend: seed(), clerk: seed() }
  const env = { id: uuid(), sealed: null, text: null }
  const post = {
    id: 'post', place: 'Post office', icon: 'letter', title: 'Send a letter the post office can’t read',
    text: 'Write something. Your browser locks it with the receiver’s public key before it goes anywhere. The post office carries the envelope and can’t open it. This is real encryption, running on this page.',
    more: ['A clinic that sends results only the patient can open', 'Sealed bids for a building contract, unreadable to the service that carries them', 'A board game that holds each player’s next move until it’s collected'],
    state: { text: 'The test came back clear. Call me when you land!', reader: 'friend', bent: false },
    controls: s => `<label for="p-text">Your letter</label><textarea id="p-text" rows="2" maxlength="96">${Core.esc(s.text)}</textarea>${radios('p-reader', 'Who tries to open it?', [['friend', 'Your friend'], ['clerk', 'The post office']], s.reader)}${box('p-bent', 'Change one letter of the sealed text on the way', s.bent)}`,
    read(s, t) { if (t.id === 'p-text') s.text = t.value; else if (t.name === 'p-reader') s.reader = t.value; else s.bent = t.checked },
    sealed(s) { if (env.text !== s.text) { env.text = s.text; env.sealed = sealedBox.seal(Hash.utf8(s.text || ' '), keys.friend.publicKey) } const c = env.sealed.slice(); if (s.bent) c[c.length - 3] ^= 1; return c },
    open(s) { const k = keys[s.reader], m = sealedBox.open(this.sealed(s), k.publicKey, k.secretKey); return m ? new TextDecoder().decode(m) : null },
    art(s) { const c = b64(this.sealed(s)); return Art.post({ reader: s.reader, opened: this.open(s), cipher: c.slice(0, 80).match(/.{1,19}/g).join(' ') }) },
    outcome(s) {
      if (this.open(s) !== null) return { ok: true, text: 'Your friend’s private key opens it. Nobody else ever had that key, including the API.' }
      return s.reader === 'clerk' ? { ok: false, text: 'The post office gets nothing. It holds the envelope but not the key.' } : { ok: false, text: 'It won’t open. One changed letter breaks the seal, so your friend knows it was tampered with.' }
    },
    calls(s) {
      const c = b64(this.sealed(s)), expires = iso(now + 24 * HOUR), meta = { envelope_id: env.id, sender_did: APP, recipient_did: FRIEND, algorithm: 'libsodium-sealedbox-x25519', content_type: 'text/plain', expires_at: expires, consumed_at: null, created_at: iso(now) }
      return [
        { name: 'Find the lock', say: 'Your friend published a public key earlier. It locks letters but can’t open them.', method: 'GET', path: `/v1/recipient-keys/${FRIEND}`, key: true, status: 200, res: { algorithm: 'x25519', public_key: b64(keys.friend.publicKey), updated_at: iso(now - 72 * HOUR) }, hot: ['public_key'], src: SIM },
        { name: 'Seal the letter', say: 'This runs on your side. The API never sees the words.', code: `import sealedbox from 'tweetnacl-sealedbox-js'\n\nconst key = Buffer.from(answer.public_key, 'base64')\nconst letter = new TextEncoder().encode(${JSON.stringify(s.text)})\nconst ciphertext = Buffer.from(sealedbox.seal(letter, key)).toString('base64')`, answer: { ciphertext: c }, src: ['live', 'Really done, in your browser, with the same library.'] },
        { name: 'Post it', say: 'Only scrambled text goes to the API, with a time limit of up to 30 days.', method: 'POST', path: '/v1/envelopes', key: true, body: { recipient_did: FRIEND, ciphertext: c, ttl: 'P1D', content_type: 'text/plain' }, status: 201, res: meta, hot: ['ciphertext'], src: SIM },
        s.reader === 'friend'
          ? { name: 'Collect and open', say: 'Your friend fetches the envelope and opens it with a private key that never leaves their device.', method: 'GET', path: `/v1/envelopes/${env.id}`, key: true, status: 200, res: { envelope_id: env.id, sender_did: APP, recipient_did: FRIEND, algorithm: meta.algorithm, ciphertext: c, content_type: 'text/plain', expires_at: expires, consumed_at: null, created_at: iso(now) }, hot: ['ciphertext'], src: SIM }
          : { name: 'Somebody else asks', say: 'The API only hands an envelope to its sender or its receiver. The scrambled text would be useless to anyone else anyway.', method: 'GET', path: `/v1/envelopes/${env.id}`, key: true, status: 403, res: problem(403, 'Forbidden', 'Only the sender or recipient may read this envelope'), hot: ['detail'], src: SIM },
      ]
    },
  }

  // ============================================================ workshop
  const TASKS = { lookup: { label: 'Look up a ticket', icon: 'fact', method: 'GET', path: '/v1/credentials', scope: 'credentials:read' }, issue: { label: 'Issue a ticket', icon: 'label', method: 'POST', path: '/v1/credentials', scope: 'credentials:write' }, mail: { label: 'Collect the mail', icon: 'letter', method: 'GET', path: '/v1/envelopes', scope: 'envelopes:read' }, key: { label: 'Make a new key', icon: 'badge', method: 'POST', path: '/v1/keys', scope: 'keys:write' } }
  const badge = { kid: uuid(), jti: uuid(), sig: b64url(crypto.getRandomValues(new Uint8Array(32))) }
  const robot = {
    id: 'robot', place: 'Workshop', icon: 'badge', title: 'Give an AI agent a badge that runs out',
    text: 'You’d like an AI agent to help, but not to hold your master key. So you hand it a badge: a few permissions, and fifteen minutes. Then ask it to try things.',
    more: ['A holiday stand-in who can read your inbox for an hour, and nothing after that', 'A support bot that looks up tickets but can never issue one', 'A nightly script whose key is worthless by morning'],
    state: { scopes: ['credentials:read'], task: 'lookup', late: false, cancelled: false },
    controls: s => `<fieldset><legend>What’s on the badge?</legend><div class="ticks">${[['credentials:read', 'See tickets'], ['credentials:write', 'Issue tickets'], ['envelopes:read', 'Read the mailbox']].map(([v, t]) => box('r-' + v.replace(':', '-'), t, s.scopes.includes(v), v)).join('')}</div></fieldset>${radios('r-task', 'Ask the robot to…', Object.entries(TASKS).map(([k, t]) => [k, t.label]), s.task)}<div class="ticks">${box('r-late', 'It’s 16 minutes later', s.late)}${box('r-cancelled', 'You cancel the badge', s.cancelled)}</div>`,
    read(s, t) { if (t.name === 'r-task') s.task = t.value; else if (t.id === 'r-late') s.late = t.checked; else if (t.id === 'r-cancelled') s.cancelled = t.checked; else { const v = t.id.slice(2).replace('-', ':'); s.scopes = t.checked ? [...s.scopes, v] : s.scopes.filter(x => x !== v) } },
    live: s => !s.late && !s.cancelled,
    may: s => s.scopes.includes(TASKS[s.task].scope) || (TASKS[s.task].scope.endsWith(':read') && s.scopes.includes(TASKS[s.task].scope.replace('read', 'write'))),
    art(s) { return Art.robot({ scopes: s.scopes, task: TASKS[s.task], result: this.live(s) && this.may(s) ? 'ok' : 'no', minutes: s.late ? 16 : 3, live: this.live(s), cancelled: s.cancelled }) },
    outcome(s) {
      if (s.cancelled) return { ok: false, text: 'Refused. You cancelled the badge, so it stopped working at once.' }
      if (s.late) return { ok: false, text: 'Refused. The fifteen minutes are over. Even a stolen badge would be useless now.' }
      if (this.may(s)) return { ok: true, text: 'Done. The badge covers this job, so the API let the robot through.' }
      return { ok: false, text: s.task === 'key' ? 'Refused. A robot that could make its own keys could outlive its badge, so you never gave it that.' : `Refused. This job needs “${TASKS[s.task].scope}”, and that isn’t on the badge.` }
    },
    calls(s) {
      const t = TASKS[s.task], iat = Math.floor(now / 1000) - (s.late ? 960 : 180), exp = iat + 900
      const token = `${b64url(Hash.utf8('{"alg":"HS256","typ":"XEQM-CAP"}'))}.${b64url(Hash.utf8(JSON.stringify({ jti: badge.jti, kid: badge.kid, sub: APP, scopes: s.scopes, tier: 'builder', iat, exp })))}.${badge.sig}`
      const ok = this.live(s) && this.may(s)
      const done = { lookup: { credentials: [{ credential_id: card.id, subject: 'ticket-holder-0417', schema_id: 'event-ticket.v1', issued_at: iso(now), expires_at: iso(now + 30 * 24 * HOUR), revoked_at: null }] }, issue: { credential_id: uuid(), subject: 'ticket-holder-0418', schema_id: 'event-ticket.v1', issuer: signer(), issued_at: iso(now), expires_at: iso(now + 30 * 24 * HOUR), envelope: '…', signature: '…', disclosures: '…' }, mail: { envelopes: [{ envelope_id: env.id, sender_did: FRIEND, recipient_did: APP, algorithm: 'libsodium-sealedbox-x25519', content_type: 'text/plain', expires_at: iso(now + 24 * HOUR), consumed_at: null, created_at: iso(now) }] } }[s.task]
      return [
        { name: 'Make the badge', say: 'Your server makes it with your real key, which the agent never sees. An hour is the longest a badge can last.', method: 'POST', path: `/v1/keys/${badge.kid}/cap-tokens`, key: true, body: { scopes: s.scopes, ttl: 'PT15M' }, status: 201, res: { token, jti: badge.jti, expiresAt: iso(exp * 1000), scopes: s.scopes }, hot: ['scopes', 'expiresAt'], src: SIM },
        { name: 'The robot tries', say: ok ? 'The agent sends the badge in place of a key. The API checks the badge on every call.' : 'The agent sends the badge in place of a key. The API says no, and says why.', method: t.method, path: t.path, cap: true, ...(t.method === 'POST' && { body: s.task === 'key' ? { label: 'my own key' } : { subject: 'ticket-holder-0418', schema_id: 'event-ticket.v1', claims: { seat: 'Row 13' }, ttl: 'P30D' } }), status: ok ? (t.method === 'POST' ? 201 : 200) : this.live(s) ? 403 : 401,
          res: ok ? done : this.live(s) ? problem(403, 'Forbidden', `Capability token is missing the required scope '${t.scope}'`, { required_scope: t.scope }) : problem(401, 'Unauthorized', 'Invalid or expired capability token'), hot: ['detail', 'required_scope'], src: SIM },
        { name: 'Check a badge', say: 'Anyone who is shown a badge can ask whether it’s still good. No key needed.', method: 'POST', path: '/v1/cap-tokens/verify', body: { token }, status: 200, res: this.live(s) ? { valid: true, payload: { jti: badge.jti, sub: APP, scopes: s.scopes, tier: 'builder', iat, exp } } : { valid: false, reason: s.late ? 'Invalid or expired capability token' : 'Token has been revoked' }, hot: ['valid', 'reason', 'scopes'], src: ['simulated', 'Simulated, because this badge was never really issued.'], ask: 'The real API refuses this badge, which is right: it’s made up.' },
        { name: 'Cancel it', say: 'Changed your mind? One call ends the badge early.', method: 'DELETE', path: `/v1/keys/${badge.kid}/cap-tokens/${badge.jti}`, key: true, status: 204, res: null, src: SIM },
      ]
    },
  }

  // ============================================================ coffee shop
  const farmKeys = nacl.sign.keyPair(), FARM = 'did:xeqm:' + base58(farmKeys.publicKey), label = { id: uuid(), at: iso(now - 40 * 24 * HOUR) }
  const TRUE = { grown_in: 'Huila, Colombia', picked: 'October 2026', paid_to_grower: '$3.10 a pound' }, LIES = { origin: { grown_in: 'Jamaica' }, price: { paid_to_grower: '$9.00 a pound' } }
  const digest = v => Hash.unhex(Hash.sha256(Hash.utf8(jcs({ claim: { subject: 'coffee-lot-0417', predicate: 'coffee.origin', value: v, schema_version: 1 }, issued_at: label.at, ttl: 'P365D' }))))
  const farmSig = nacl.sign.detached(digest(TRUE), farmKeys.secretKey)
  const cafe = {
    id: 'cafe', place: 'Coffee shop', icon: 'label', title: 'A coffee bag that can prove where it’s from',
    text: 'The farm signs a short statement about each lot. The label travels with the bag, and anyone can check it. Try changing what it says after the farm signed it. The signature is real and is checked on this page.',
    more: ['A second-hand bike with its service history signed by each shop', 'A photo that carries a label from the crew who took it', 'A lift inspection certificate the building’s tenants can check themselves'],
    state: { lie: 'none' },
    controls: s => radios('k-lie', 'Somebody relabels the bag', [['none', 'Leave it alone'], ['origin', 'Say it’s from Jamaica'], ['price', 'Say the grower got $9.00']], s.lie),
    read(s, t) { s.lie = t.value },
    value: s => ({ ...TRUE, ...(LIES[s.lie] || {}) }),
    ok(s) { return nacl.sign.detached.verify(digest(this.value(s)), farmSig, farmKeys.publicKey) },
    art(s) { const v = this.value(s), bad = LIES[s.lie] || {}; return Art.cafe({ ok: this.ok(s), lines: [['grown_in', 'Grown in'], ['picked', 'Picked'], ['paid_to_grower', 'Paid to the grower']].map(([k, t]) => ({ k: t, v: v[k], bad: k in bad })) }) },
    outcome(s) { return this.ok(s) ? { ok: true, text: 'The label holds. The farm’s signature matches every word on it.' } : { ok: false, text: 'The label fails. One line changed after the farm signed, so the signature no longer matches.' } },
    calls(s) {
      const claim = { subject: 'coffee-lot-0417', predicate: 'coffee.origin', value: TRUE, schema_version: 1 }, sig = b64url(farmSig), exp = iso(Date.parse(label.at) + 365 * 24 * HOUR)
      const rec = { attestation_id: label.id, attester_type: 'did', attester_identifier: FARM, attester_pubkey_hex: Hash.hex(farmKeys.publicKey), attester_verification_method: null, claim, ttl: 'P365D', issued_at: label.at, expires_at: exp, signature: sig, expired: false, revoked: false, created_at: label.at }
      const shown = { ...rec, claim: { ...claim, value: this.value(s) } }, ok = this.ok(s)
      return [
        { name: 'Sign the label', say: 'The farm signs with its own private key, on its own machine. Nobody else can make this signature.', code: `import { ed25519 } from '@noble/curves/ed25519'\nimport { sha256 } from '@noble/hashes/sha256'\n\nconst claim = {\n  subject: 'coffee-lot-0417',\n  predicate: 'coffee.origin',\n  value: { grown_in: 'Huila, Colombia', picked: 'October 2026', paid_to_grower: '$3.10 a pound' },\n  schema_version: 1,\n}\nconst signed = { claim, issued_at: '${label.at}', ttl: 'P365D' }\n// canonical: JSON with the keys sorted at every level\nconst digest = sha256(new TextEncoder().encode(canonical(signed)))\nconst signature = Buffer.from(ed25519.sign(digest, farmPrivateKey)).toString('base64url')`, answer: { signature: sig }, src: ['live', 'Really signed, in your browser, with a key made for this visit.'] },
        { name: 'Record it', say: 'The API checks the signature and keeps a copy. A label can last up to a year.', method: 'POST', path: '/v1/attestations', key: true, body: { claim, ttl: 'P365D', issued_at: label.at, signature: sig }, status: 201, res: rec, hot: ['attestation_id', 'signature'], src: SIM },
        { name: 'Check it', say: 'A shopper’s phone sends the whole label. No key needed.', method: 'POST', path: '/v1/attestations/verify', body: { attestation: shown }, status: 200, res: ok ? { valid: true, expired: false, revoked: false } : { valid: false, reason: 'Signature verification failed', expired: false, revoked: false }, hot: ['valid', 'reason'], src: ['simulated', 'Simulated, because this farm isn’t registered. The signature is really checked here.'], ask: 'The real API doesn’t know this farm, so it won’t vouch for the label.' },
      ]
    },
  }

  // ============================================================ share office
  const BUYERS = [
    { name: 'Mara Fontana', cc: 'CH', kyc: 'verified', sanctions: 'clear', age: 2, look: { top: '#ff8a6b', style: 1, skin: '#e3a982', hair: '#3a1f14' } },
    { name: 'Daniel Roy', cc: 'CA', kyc: 'verified', sanctions: 'clear', age: 2, look: { top: '#65d5ff', style: 0, skin: '#f2c6a5' } },
    { name: 'Lin Tan', cc: 'SG', kyc: 'pending', sanctions: 'clear', age: 2, look: { top: '#8fe0c0', style: 2, skin: '#e3a982', hair: '#120d10' } },
    { name: 'Jonas Becker', cc: 'DE', kyc: 'verified', sanctions: 'clear', age: 72, look: { top: '#ffd08a', style: 3, skin: '#f2c6a5' } },
  ]
  const list = () => data[P.jur].jurisdictions.filter(j => !j.reserved && j.alpha2)
  const place = cc => list().find(j => j.alpha2 === cc) || list()[0]
  const mask = { edited: null }
  const current = () => mask.edited ?? BigInt(data[P.mask].mask)
  const isOpen = bit => ((current() >> BigInt(bit)) & 1n) === 1n
  const policy = () => data[P.policies].policies.find(p => p.policy_id === 'kyc_jurisdiction_v1') || RECORDED.answers[P.policies].policies[0]
  const deal = { ch: uuid(), nonce: rand(16), sigW: '0x' + rand(64) + '1b', ver: uuid(), req: 'nonce-' + uuid(), sigE: '0x' + rand(64) + '1c', claim: uuid(), salt: '0x' + rand(32), cn: '0x' + rand(32), sigC: '0x' + rand(64) + '1b' }
  function check(cond, claims) {
    if (cond.type === 'all_of') { for (const c of cond.conditions) { const r = check(c, claims); if (r) return r } return null }
    const v = claims[cond.field]
    if (v === undefined) return `claim '${cond.field}' is absent`
    return cond.type === 'membership' && !cond.any_of.includes(v) ? `claim '${cond.field}' is not among the permitted values` : null
  }
  const shares = {
    id: 'shares', place: 'Share office', icon: 'wallet', title: 'Sell shares only to people allowed to buy',
    text: 'A sample fund sells shares through a smart contract, a program on a blockchain. Five gates stand between “I’d like some” and “sold”. Pick a buyer, change their papers, and see which gate stops them.',
    more: ['A wind farm that sells shares to its neighbours first', 'A film that pays back its backers wherever that’s allowed', 'An art fund where every resale checks the new owner too'],
    state: { who: 0, ...BUYERS[0], tamper: false },
    controls: s => `${radios('s-who', 'Who’s buying?', BUYERS.map((b, i) => [String(i), b.name]), String(s.who))}
      <div class="grid2"><div><label for="s-cc">Lives in</label><select id="s-cc">${[['Open now', true], ['Closed now', false]].map(([t, o]) => `<optgroup label="${t}">${list().filter(c => isOpen(c.bit) === o).sort((a, b) => a.name.localeCompare(b.name)).map(c => `<option value="${Core.esc(c.alpha2)}" ${c.alpha2 === s.cc ? 'selected' : ''}>${Core.esc(c.name)}</option>`).join('')}</optgroup>`).join('')}</select></div>
      <div><label for="s-kyc">Identity check</label><select id="s-kyc">${[['verified', 'Passed'], ['pending', 'Still pending'], ['failed', 'Failed']].map(([v, t]) => `<option value="${v}" ${v === s.kyc ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div><label for="s-sanctions">Sanctions list</label><select id="s-sanctions">${[['clear', 'Not on it'], ['match', 'Match found']].map(([v, t]) => `<option value="${v}" ${v === s.sanctions ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div><label for="s-age">Checked</label><select id="s-age">${[[2, '2 hours ago'], [20, '20 hours ago'], [72, '3 days ago']].map(([v, t]) => `<option value="${v}" ${v === s.age ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>${box('s-tamper', 'Someone edited the papers after they were signed', s.tamper)}`,
    read(s, t) { if (t.name === 's-who') { s.who = +t.value; Object.assign(s, BUYERS[s.who], { tamper: false }); return true } if (t.id === 's-cc') s.cc = t.value; if (t.id === 's-kyc') s.kyc = t.value; if (t.id === 's-sanctions') s.sanctions = t.value; if (t.id === 's-age') s.age = +t.value; if (t.id === 's-tamper') s.tamper = t.checked },
    claims: s => ({ kyc_status: s.kyc, sanctions_result: s.sanctions, jurisdiction_id: place(s.cc).bit }),
    verdict(s) {
      const p = policy(), c = this.claims(s), show = Object.fromEntries(p.disclosure.filter(k => k in c).map(k => [k, c[k]]))
      if (s.tamper) return { outcome: 'invalid', reason: `signature does not verify under the key registered for source '${p.source_ids[0]}'`, disclosed: {} }
      if (s.age * 3600 > p.max_source_age_s) return { outcome: 'expired', reason: `source observation is older than ${p.max_source_age_s}s`, disclosed: {} }
      const why = check(p.conditions, c)
      return why ? { outcome: 'not_verified', reason: why, disclosed: show } : { outcome: 'verified', disclosed: show }
    },
    at(s) { return this.verdict(s).outcome !== 'verified' ? 1 : !isOpen(place(s.cc).bit) ? 2 : 5 },
    art(s) { return Art.shares({ gates: ['Wallet', 'Policy', 'Country', 'Claim', 'Contract'], at: this.at(s), name: s.name, look: s.look }) },
    outcome(s) {
      const a = this.at(s), v = this.verdict(s).outcome
      if (a === 5) return { ok: true, text: `Sold. ${s.name} got through all five gates, and the contract never learned their name or country.` }
      if (a === 2) return { ok: false, text: `Stopped at gate 3. ${place(s.cc).name} isn’t on the list of open countries${mask.edited !== null ? ' you edited' : ' today'}.` }
      return { ok: false, text: 'Stopped at gate 2. ' + { invalid: 'The signature no longer matches the papers, so none of it is trusted.', expired: 'The papers are genuine but too old. A fresh check would fix it.', not_verified: 'The papers are genuine, but they don’t meet the fund’s rules.' }[v] }
    },
    calls(s) {
      const w = WALLET(s.who), p = policy(), v = this.verdict(s), a = this.at(s), j = place(s.cc), c = data[P.contracts]
      const message = `EXIOM wallet-ownership challenge\nDID: ${APP}\nChain: eth\nAddress: ${w}\nNonce: ${deal.nonce}\nIssued: ${iso(now)}`
      const out = [
        { name: 'Wallet', say: 'The API gives the buyer a one-time message to sign with their wallet. Signing costs nothing and proves the wallet is theirs.', method: 'POST', path: '/v1/challenges', key: true, body: { chain: 'eth', address: w, purpose: 'buy-shares' }, status: 201, res: { challenge_id: deal.ch, chain: 'eth', address: w, message, purpose: 'buy-shares', expires_at: iso(now + 10 * 60e3) }, hot: ['message'], src: SIM },
        { name: 'Signature', say: 'The signature comes back, and the wallet is tied to this buyer.', method: 'POST', path: `/v1/challenges/${deal.ch}/verify`, key: true, body: { signature: deal.sigW }, status: 200, res: { verified: true, challenge_id: deal.ch, did: APP, chain: 'eth', address: w, verified_at: iso(now + 4000) }, hot: ['verified'], src: SIM },
        { name: 'Policy', say: 'The fund’s identity provider signs its findings. The API checks them against a named policy and gives one of six outcomes, plus only the fields the policy lets out.', method: 'POST', path: '/v1/verifications', key: true, body: { policy_id: p.policy_id, subject: w, mechanism: 'signed-claims', request_nonce: deal.req, evidence: { source_id: p.source_ids[0], claims: this.claims(s), observed_at: iso(now - s.age * HOUR), signature: deal.sigE } }, status: 200,
          res: { verification_id: deal.ver, interface_version: data[P.cap].interface_version, outcome: v.outcome, ...(v.reason && { reason: v.reason }), policy_id: p.policy_id, policy_version: p.version, subject: w, mechanism: 'signed-claims', disclosed: v.disclosed, ...(v.outcome !== 'invalid' && { source_id: p.source_ids[0] }), issued_at: iso(now), expires_at: iso(now + p.ttl_s * 1000) }, hot: ['outcome', 'reason', 'disclosed'], src: SIM },
      ]
      if (a === 1) return out
      out.push(maskCall(`${j.name} is position ${j.bit} in this number. That digit is ${isOpen(j.bit) ? '1, so the country is open' : '0, so the country is closed'}.`))
      const ask = { method: 'POST', path: '/v1/compliance/claims', key: true, body: { user_address: w, jurisdiction_id: j.bit, ttl: 'P30D' } }
      if (a === 2) return [...out, { ...ask, name: 'If you skip it', say: 'An app that forgets to check the list still can’t get a claim. The API refuses.', status: 422, res: problem(422, 'Unprocessable Entity', 'jurisdiction_id is not permitted by the current mask'), hot: ['detail'], src: SIM }]
      const com = Hash.commitment(j.bit, deal.salt), o = c.contracts.ExiomComplianceOracle
      return [...out,
        { ...ask, name: 'Claim', say: 'The API signs a claim about the wallet. It carries a fingerprint of the country mixed with a random salt, so the country itself never goes on the blockchain.', status: 201, res: { claim_id: deal.claim, user_address: w, jurisdiction_id: j.bit, commitment: com, salt: deal.salt, mask_version: Number(data[P.mask].mask_version), expires_at: iso(now + 30 * 24 * HOUR), nonce: deal.cn, signature: deal.sigC, oracle_address: o.address, chain_id: c.chain_id, domain_separator: o.domainSeparator, issued_at: iso(now) }, hot: ['commitment', 'salt'], src: ['simulated', 'Simulated. The real call needs a key and approval as an integrator. The fingerprint is really computed.'] },
        { name: 'Contract', say: 'The buyer registers the claim once. From then on the fund’s contract asks one yes or no question before each sale.', code: 'function buy(uint256 shares) external {\n    require(oracle.isCompliant(msg.sender), "Not eligible");\n    // sell the shares\n}', answer: { isCompliant: true }, src: ['simulated', 'Simulated. Nothing is sent to the blockchain.'] }]
    },
  }
  function maskCall(say) {
    return { name: 'Country list', say, method: 'GET', path: P.mask, status: 200, hot: ['mask'], ...(mask.edited === null ? { res: data[P.mask], src: src(P.mask), refresh: P.mask }
      : { res: { ...data[P.mask], mask: '0x' + mask.edited.toString(16).padStart(64, '0'), countries: list().filter(c => isOpen(c.bit)).map(({ bit, alpha2, alpha3, name }) => ({ bit, alpha2, alpha3, name })) }, src: ['simulated', 'Simulated. This is the list as you edited it, not the one on the blockchain.'] }) }
  }

  // ============================================================ lighthouse
  const light = {
    id: 'light', place: 'Lighthouse', icon: 'country', title: 'A rule no single signer can change',
    get text() { const d = data[duty()]; return `Which countries are open? One publisher signs the list, and a blockchain holds it. ${d.committee_size} registered signers compare each version with the published original, and at least ${d.threshold} must sign before the contract accepts it. Every boat is one real signer.` },
    more: ['A fund that closes to a country the day its rules change', 'A price that only counts when enough signers agree on it', 'A lender that stops when the proof of its reserves goes stale'],
    state: { off: [], bit: null },
    controls(s) {
      const d = data[duty()], bit = s.bit ?? 72, j = list().find(c => c.bit === bit) || list()[0], hex = current().toString(16).padStart(64, '0'), at = 63 - Math.floor(j.bit / 4)
      return `<fieldset><legend>Switch signers off and on</legend><div class="signers">${d.committee.map((a, i) => `<button type="button" data-op="${i}" id="l-op${i}" aria-pressed="${!s.off.includes(i)}">${Core.esc(a.slice(0, 6))}</button>`).join('')}</div></fieldset>
        <fieldset><legend>Open and close countries</legend><div class="cells">${list().map(c => `<button type="button" id="l-b${+c.bit}" data-bit="${+c.bit}" aria-pressed="${isOpen(c.bit)}" aria-label="${Core.esc(c.name)}" title="${Core.esc(c.name)}">${Core.esc(c.alpha2)}</button>`).join('')}</div></fieldset>
        <p class="maskline"><b>${Core.esc(j.name)}</b> is position ${j.bit}, and it’s ${isOpen(j.bit) ? 'open' : 'closed'}. The whole list is one number: <code>0x${hex.slice(0, at)}<mark>${hex[at]}</mark>${hex.slice(at + 1)}</code></p>
        ${mask.edited !== null ? '<button type="button" id="l-reset">Go back to the real list</button> <small>Your version. Nothing on the blockchain has changed. The share office uses it too.</small>' : ''}`
    },
    press(s, t) {
      if (t.dataset.op) { const i = +t.dataset.op; s.off = s.off.includes(i) ? s.off.filter(x => x !== i) : [...s.off, i] }
      else if (t.dataset.bit) { s.bit = +t.dataset.bit; mask.edited = current() ^ (1n << BigInt(s.bit)); if (mask.edited === BigInt(data[P.mask].mask)) mask.edited = null }
      else if (t.id === 'l-reset') { mask.edited = null; s.bit = null }
      else return false
      return true
    },
    count(s) { const d = data[duty()]; return { on: d.committee.map((_, i) => !s.off.includes(i)), need: d.threshold } },
    art(s) { return Art.light(this.count(s)) },
    outcome(s) { const { on, need } = this.count(s), n = on.filter(Boolean).length; return n >= need ? { ok: true, text: `The light is on. ${n} of ${on.length} signed, and ${need} is enough.` } : { ok: false, text: `The light goes out. ${n} signatures aren’t enough, so the contract refuses the new list and keeps the one it has.` } },
    calls(s) {
      const bit = s.bit ?? 72, d = duty()
      return [maskCall('The list exactly as the blockchain holds it. No key needed, so this is live.'),
        { name: 'Who signed', say: 'The signing round behind that list: who was asked, who signed, and the transaction that put it on the blockchain.', method: 'GET', path: d, status: 200, res: data[d], hot: ['threshold', 'signatures', 'signers', 'tx_hash'], src: src(d), refresh: d },
        { name: 'Test a country', say: 'One shift and one comparison. A smart contract can do the same thing for almost nothing.', code: `const { mask } = await (await fetch('${Core.API}${P.mask}')).json()\n\nconst bit = ${bit} // ${place(list().find(c => c.bit === bit)?.alpha2 || 'CH').name}\nconst open = ((BigInt(mask) >> BigInt(bit)) & 1n) === 1n`, answer: { open: isOpen(bit) }, src: ['live', 'Really computed, from the list above.'] },
        { name: 'The rules', say: 'How many signers there are, how many are needed, and how often the list is renewed.', method: 'GET', path: P.config, status: 200, res: data[P.config], hot: ['member_count', 'threshold', 'threshold_rule'], src: src(P.config), refresh: P.config }]
    },
  }

  root.Scenes = { all: [concert, post, robot, cafe, shares, light], isOpen, list, mask }
})(globalThis)
