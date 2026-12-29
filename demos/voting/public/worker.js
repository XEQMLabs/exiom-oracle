// Runs the ballot mathematics away from the page, so nothing freezes while it works.
importScripts('/vendor/noble.min.js', '/lib/ballot.js', '/lib/recount.js')
const tasks = {
  seal: d => Ballot.seal(d.key, d.election, d.serial, d.shape, d.picks),
  check: (d, tell) => Recount.check(d.board, tell),
  /** Looks at the box before using the key, then does this holder's half. */
  halves: d => { const wrong = Recount.boxProblem(d.board, Recount.FEWEST); if (wrong) throw new Error(`Stopped, and your key wasn’t used. ${wrong}`); return Recount.halves(d.board, Recount.sums(d.board), d.secret) },
  key: d => Ballot.makeKey(d.election)
}
onmessage = ({ data: { id, task, data } }) => { try { postMessage({ id, result: tasks[task](data, (...p) => postMessage({ id, progress: p })) }) } catch (e) { postMessage({ id, error: e.message }) } }
