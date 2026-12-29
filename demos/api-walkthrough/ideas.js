// The idea mixer: six building blocks, fifteen pairs, and starter code for each.
(function (root) {
  const BLOCKS = {
    fact: { name: 'Prove one fact', does: 'Show “over 18” without showing a birthday', scene: 'concert', code: `// Prove one fact
const card = await exiom('POST', '/v1/credentials', {
  subject: personId, schema_id: 'member-card.v1', ttl: 'P30D',
  claims: { name, member_since, over_18: true },
})
const shown = await exiom('POST', \`/v1/credentials/\${card.credential_id}/present\`, {
  disclose: ['over_18'], verifier: 'front-door', nonce: crypto.randomUUID(),
})
const check = await exiom('POST', '/v1/credential-presentations/verify', { presentation: shown })
if (!check.valid || !check.disclosed.over_18) throw new Error('Not proven')` },
    country: { name: 'Follow the country list', does: 'Know which countries are open right now', scene: 'light', code: `// Follow the country list
const { mask } = await exiom('GET', '/v1/oracle/mask/onchain')
const { jurisdictions } = await exiom('GET', '/v1/jurisdictions')
const bit = jurisdictions.find((j) => j.alpha2 === country)?.bit
const open = bit !== undefined && ((BigInt(mask) >> BigInt(bit)) & 1n) === 1n` },
    letter: { name: 'Seal a letter', does: 'Send something only one person can open', scene: 'post', code: `// Seal a letter
const { public_key } = await exiom('GET', \`/v1/recipient-keys/\${recipientDid}\`)
const sealed = sealedbox.seal(new TextEncoder().encode(message), Buffer.from(public_key, 'base64'))
await exiom('POST', '/v1/envelopes', {
  recipient_did: recipientDid, ciphertext: Buffer.from(sealed).toString('base64'), ttl: 'P7D',
})` },
    badge: { name: 'Lend a badge', does: 'Give an app or AI agent limited access that runs out', scene: 'robot', code: `// Lend a badge
const badge = await exiom('POST', \`/v1/keys/\${keyId}/cap-tokens\`, {
  scopes: ['credentials:read'], ttl: 'PT15M',
})
// The helper sends badge.token as X-XEQM-Cap-Token, and never sees your key` },
    label: { name: 'Sign a label', does: 'Attach a statement nobody can quietly change', scene: 'cafe', code: `// Sign a label
const claim = { subject: itemId, predicate: 'item.origin', value: 'Made in Leeds', schema_version: 1 }
const issued_at = new Date().toISOString()
const signature = signWithYourKey({ claim, issued_at, ttl: 'P365D' })
await exiom('POST', '/v1/attestations', { claim, issued_at, ttl: 'P365D', signature })` },
    wallet: { name: 'Prove a wallet', does: 'Show that a crypto wallet is really yours', scene: 'shares', code: `// Prove a wallet
const ask = await exiom('POST', '/v1/challenges', { chain: 'eth', address })
const signature = await wallet.signMessage(ask.message)
await exiom('POST', \`/v1/challenges/\${ask.challenge_id}/verify\`, { signature })` },
  }
  const IDEAS = {
    'country+fact': ['A members’ club with doors in every country', 'Visitors prove they’re members without giving a name, and the club’s contract checks that their country is open. No guest list to leak.'],
    'fact+letter': ['A clinic that can’t leak what it can’t read', 'Results are sealed to the patient, so the messenger never sees them. Later the patient proves a single line, such as a blood type, and shows nothing else.'],
    'badge+fact': ['A front desk run by an AI agent', 'The agent checks guests in with a badge that can look up passes and can’t issue any. The badge dies within the hour, so there’s nothing worth stealing.'],
    'fact+label': ['A CV with receipts', 'Each past employer signs a line. The applicant reveals only the lines this job asks for, and the recruiter checks them without phoning anyone.'],
    'fact+wallet': ['A ticket a screenshot can’t steal', 'The seat belongs to a wallet. At the door the fan signs a fresh message and shows one line: “Row 12”.'],
    'country+letter': ['A share offer that reaches only the right inboxes', 'Offer papers are sealed to each investor, and only sent where the offer is open today. If a country closes, tomorrow’s batch skips it.'],
    'badge+country': ['A compliance assistant that never sleeps', 'An agent watches the country list and, with a read-only badge, finds the customers a change affects. It drafts the emails. You press send.'],
    'country+label': ['Art that knows where it can be sold', 'The gallery signs a label for each work. The sale contract checks the buyer’s country before the hammer falls.'],
    'country+wallet': ['A wind farm owned by its neighbours', 'People prove a wallet is theirs, and the contract sells shares only where the offer is open. No forms, no office.'],
    'badge+letter': ['A mailroom for your AI agent', 'The agent collects your sealed letters with a fifteen-minute badge. It can carry them and count them. It can’t read them, because you hold the key.'],
    'label+letter': ['Sealed bids nobody can peek at', 'Builders seal their bids to the client. The service in the middle can’t read one early. The winner gets a signed label with the result.'],
    'letter+wallet': ['Payslips delivered to a wallet', 'A worker proves a wallet is theirs, and each payslip arrives sealed for them alone. No shared inbox, no portal password.'],
    'badge+label': ['A warehouse robot that signs for deliveries', 'It files a label for every pallet, using a badge that can do that one job. When the shift ends, so does the badge.'],
    'badge+wallet': ['A trading helper on a short leash', 'You prove your wallet once. The helper gets a badge that can look but not touch, and it’s gone before lunch.'],
    'label+wallet': ['A second-hand bike with a past', 'Every service shop signs a label. The seller proves they hold the owner’s wallet, and the buyer sees a history nobody could tidy up.'],
  }
  const HELPER = `// One small helper, on your server. The key never reaches a browser.
const exiom = async (method: string, path: string, body?: unknown) => {
  const r = await fetch('https://api.exiom.network' + path, {
    method,
    headers: {
      'X-XEQM-Api-Key': process.env.EXIOM_API_KEY!,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const answer = r.status === 204 ? null : await r.json()
  if (!r.ok) throw new Error(answer?.detail ?? \`Exiom answered \${r.status}\`)
  return answer
}`
  root.Ideas = { BLOCKS, IDEAS, HELPER, get: (a, b) => IDEAS[[a, b].sort().join('+')] }
})(globalThis)
