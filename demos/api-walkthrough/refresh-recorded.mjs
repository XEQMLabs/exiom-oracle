// Re-records the answers the page falls back to when it cannot reach the API.
// Reads public endpoints only; no key. Run: node refresh-recorded.mjs
import { writeFile } from 'node:fs/promises'

const BASE = 'https://api.exiom.network'
const paths = [
  '/v1/oracle/mask/onchain', '/v1/jurisdictions', '/v1/verification/policies', '/v1/verification/capability',
  '/v1/oracle/config', '/v1/contracts', '/v1/compliance/signer',
]
const get = async path => {
  const r = await fetch(BASE + path)
  if (!r.ok) throw new Error(`${path} answered ${r.status}`)
  return r.json()
}

const answers = {}
for (const p of paths) answers[p] = await get(p)
const duty = `/v1/oracle/duties/${answers['/v1/oracle/mask/onchain'].duty_id}`
answers[duty] = await get(duty)

const lines = Object.entries(answers).map(([p, a]) => `  ${JSON.stringify(p)}: ${JSON.stringify(a)}`)
await writeFile(new URL('recorded.js', import.meta.url),
  `// Written by refresh-recorded.mjs. Real answers from ${BASE}, public endpoints only.\n` +
  `globalThis.RECORDED = { at: ${JSON.stringify(new Date().toISOString())}, answers: {\n${lines.join(',\n')}\n} }\n`)
console.log(`Recorded ${lines.length} answers`)
