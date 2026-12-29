// Starts the voting demonstration.   node server.mjs [--port 4600] [--empty] [--reset] [--no-oracle]
const [major, minor] = process.versions.node.split('.').map(Number)
if (major < 22 || (major === 22 && minor < 13)) { console.error(`This needs Node 22.13 or newer. You have ${process.versions.node}.`); process.exit(1) }
const warn = process.emitWarning; process.emitWarning = (w, ...a) => { if (!/SQLite/.test(String(w))) warn.call(process, w, ...a) }
const { rmSync } = await import('node:fs'), { fileURLToPath } = await import('node:url'), { resolve } = await import('node:path')
const args = process.argv.slice(2), has = f => args.includes(f), value = f => (has(f) ? args[args.indexOf(f) + 1] : undefined)
const dir = value('--data') ? resolve(value('--data')) : fileURLToPath(new URL('./data', import.meta.url)), port = Number(value('--port') || process.env.PORT || 4600), samples = !has('--empty')
if (has('--reset')) for (const f of ['votes.db', 'office.db']) for (const end of ['', '-wal', '-shm']) rmSync(`${dir}/${f}${end}`, { force: true })

const { startApp } = await import('./lib/app.mjs')
try {
  const app = await startApp({ dir, port, demo: samples, samples, oracle: !has('--no-oracle'), say: m => console.log(m) })
  console.log(`\nThe voting demonstration is running.\n\n    http://localhost:${app.port}\n\nOracle: ${Oracle.state.live ? 'live' : 'can’t be reached, so saved numbers are used'}. Cards: ${app.office.live ? 'issued by Exiom' : 'issued by the built-in sample identity office'}.\nPress Ctrl+C to stop.`)
  if (app.first) console.log(`\nSign in as ${app.first.email} with the password ${app.first.password}\nThis is shown once. Change it after you sign in.`)
} catch (e) {
  if (e.code === 'EADDRINUSE') console.error(`Something else is already using port ${port}. Try: node server.mjs --port ${port + 1}`); else console.error(e)
  process.exit(1)
}
