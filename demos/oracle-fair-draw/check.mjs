// Checks a receipt without the page:  node check.mjs receipt.json [the lock code you were sent]
import { readFile } from 'node:fs/promises'
await import('./vendor/noble.min.js'); await import('./draw.js'); await import('./recorded.js'); await import('./chain.js')
const API = 'https://api.exiom.network/v1/oracle', RPC = 'https://rpc.mainnet.chain.robinhood.com', [file, sent] = process.argv.slice(2)
if (!file) { console.error('Use: node check.mjs receipt.json [lock code]'); process.exit(2) }

let r; try { r = FairDraw.parse(await readFile(file, 'utf8')) } catch (e) { console.error(e.code === 'ENOENT' ? `There’s no file called ${file}.` : e.message); process.exit(2) }
// Today's members, plus the saved ones, so a receipt still checks after a member leaves.
// The threshold and the valid member keys come from the gate on-chain; the Oracle's
// API only supplies the address→key mapping, and only for a key the chain shows — so
// a compromised API can't lower the threshold or add a key the committee never held.
// basisChain records whether the threshold + valid keys came from the gate on-chain.
// Saved-only is a convenience, NOT an independent check, so it never counts as complete.
let trusted = RECORDED.trusted, from = `the list saved on ${RECORDED.saved_at.slice(0, 10)}`, basisChain = false
try {
  const get = async p => { const x = await fetch(API + p, { signal: AbortSignal.timeout(10000) }); if (!x.ok) throw new Error(); return x.json() }
  const [c, g] = await Promise.all([get('/config'), get('/gate/members')])
  if (c.gate_address.toLowerCase() === trusted.gate_address.toLowerCase()) {
    const { threshold, keys } = await OracleChain.committeeFromChain(trusted.rpc_url || RPC, trusted.gate_address)
    const onchain = new Set(keys)
    const now = Object.fromEntries(g.members
      .filter(m => m.gate_member_index !== null && m.bls_pubkey && onchain.has(m.bls_pubkey.toLowerCase()))
      .map(m => [m.oracle_address.toLowerCase(), m.bls_pubkey]))
    // Keep the saved snapshot too, so a receipt from before a member left still resolves
    // (a historical receipt must stay reproducible), but the threshold + current keys are
    // the chain's, and basisChain marks this as an independent check.
    trusted = { ...trusted, threshold, members: { ...trusted.members, ...now } }
    from = 'the gate on-chain (threshold + keys), with names from the Oracle'
    basisChain = true
  }
} catch { }

const answers = FairDraw.check(r, trusted, sent)
console.log(`${r.title}\nPicked: ${r.winners.map(w => `${w.name} (ticket ${w.ticket})`).join(', ')}\nMembers checked against ${from}.\n`)
for (const a of answers) console.log(`${a.ok === null ? '?     ' : a.ok ? 'OK    ' : 'FAILED'}  ${a.title}. ${a.detail}`)
if (FairDraw.isRehearsal(r)) console.log('\nThis was a rehearsal. The number was public before the list was locked, so it doesn’t prove the draw was fair.')

// Verdict. A clean pass needs: no failed check, the committee read from the chain, and the
// original lock code supplied and matched. Anything less is reported as INCOMPLETE with the
// reason, and exits non-zero so a script can't mistake it for a verified result.
const failed = answers.some(a => a.ok === false)
const sentMatched = answers.find(a => a.id === 'sent')?.ok === true
const reasons = []
if (!basisChain) reasons.push('the committee was read from the saved list, not the gate on-chain')
if (!sentMatched) reasons.push('your original lock code was not supplied, so "the list was fixed before the number existed" is unproven')
if (failed) { console.log('\nFAILED. This receipt does not check out.'); process.exit(1) }
if (basisChain && sentMatched) { console.log('\nVERIFIED. The result matches your original commitment, against the committee read from the gate on-chain.'); process.exit(0) }
console.log(`\nINCOMPLETE. Signature checked, but ${reasons.join('; and ')}.`); process.exit(3)
