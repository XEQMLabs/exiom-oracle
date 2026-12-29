// Counts an election again from its public ballots, without the page:   node check.mjs http://localhost:4600 [election id]
const [root = 'http://localhost:4600', want] = process.argv.slice(2)
await import('./vendor/noble.min.js'); await import('./lib/ballot.js'); await import('./lib/recount.js')
const get = async p => { const r = await fetch(root.replace(/\/$/, '') + '/api/public' + p); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j }
try {
  if (!want) { for (const s of (await get('/home')).states) for (const e of s.elections) console.log(`${e.id}  ${e.title} (${e.status}, ${e.ballots} ballots)`); console.log('\nRun it again with one of these ids.'); process.exit(0) }
  const board = await get(`/elections/${encodeURIComponent(want)}/board`), answers = Recount.check(board)
  console.log(`${board.title}: ${board.ballots.length} ballots\n`); for (const a of answers) console.log(`${a.ok ? 'OK    ' : 'FAILED'}  ${a.title}. ${a.detail}`)
  if (board.results) { console.log(''); for (const c of board.contests) console.log(`${c.title}: ${c.options.map(o => `${o.label} ${board.results.find(r => r.id === c.id).options.find(x => x.id === o.id).votes}`).join(', ')}`) }
  process.exit(answers.every(a => a.ok) ? 0 : 1)
} catch (e) { console.error(e.cause ? `Can’t reach ${root}. Is it running?` : e.message); process.exit(2) }
