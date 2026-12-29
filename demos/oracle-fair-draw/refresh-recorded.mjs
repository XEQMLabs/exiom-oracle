// Saves a few real Oracle rounds in recorded.js, for when the API can't be reached: node refresh-recorded.mjs
import { writeFile } from 'node:fs/promises'
await import('./vendor/noble.min.js'); await import('./draw.js')
const API = 'https://api.exiom.network/v1/oracle', KEEP = 8
const get = async p => { const r = await fetch(API + p); if (!r.ok) throw new Error(`${p} answered ${r.status}`); return r.json() }

const [config, gate, concentration, { duties }] = await Promise.all([get('/config'), get('/gate/members'), get('/concentration'), get('/duties?limit=40')])
const members = Object.fromEntries(gate.members.filter(m => m.gate_member_index !== null).sort((a, b) => a.gate_member_index - b.gate_member_index).map(m => [m.oracle_address.toLowerCase(), m.bls_pubkey]))
const trusted = { chain_id: config.chain_id, gate_address: config.gate_address, threshold: config.threshold, members }

const rounds = []
for (const d of duties) {
  if (rounds.length === KEEP) break
  if (d.status !== 'posted' || d.mask) continue
  const a = await get('/attestations/duty/' + d.duty_id)
  if (a.type_name !== FairDraw.BEACON) continue
  const o = FairDraw.roundFromApi(a), ok = FairDraw.checkRound(o, trusted)
  if (!ok.ok) throw new Error(`Round ${d.duty_id} doesn't check out: ${ok.detail}`)
  rounds.push(o)
}
const out = { saved_at: new Date().toISOString(), trusted, largest_operator: concentration.forge.max, rounds }
await writeFile(new URL('./recorded.js', import.meta.url), `// Real answers from ${API}, saved by refresh-recorded.mjs. Used only when the API can't be reached.\nglobalThis.RECORDED = ${JSON.stringify(out, null, 1)}\n`)
console.log(`Saved ${rounds.length} rounds and ${Object.keys(members).length} members.`)
