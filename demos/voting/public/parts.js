// Pieces used on more than one screen: results, charts, draws and labels.
import { html, n, many, percent, short, date, clock, stamp, when, until, join, STATUS, app } from './app.js'
export const oval = on => html`<span class="oval${on ? ' on' : ''}" aria-hidden="true"></span>`
export const chip = status => html`<span class="chip ${status}">${STATUS[status] || { active: 'Active', suspended: 'On hold', cancelled: 'Cancelled', moved: 'Moved away', paused: 'Paused' }[status]}</span>`
export const nameOf = (e, cid) => e.counties.find(c => c.id === cid)?.name

/** One line saying where an election stands. */
export function standing(e) {
  if (e.status === 'open') return `Voting closes ${when(e.closes)}, ${until(e.closes)}`
  if (e.status === 'draft' || e.status === 'ready') return `Voting is planned for ${when(e.opens)}`
  if (e.status === 'closed') return `Voting closed ${stamp(e.closes)}. The two key holders haven’t both counted yet.`
  if (e.status === 'counted') return 'Counted. The counties still have to certify the result.'
  return `Certified ${date(e.certified_at)}`
}
export const electionRow = (e, to) => html`<li><a class="lead" href="${to || `#/election/${e.id}`}">${e.title}</a>${chip(e.status)}<span class="soft">${standing(e)}</span></li>`

// ---------------------------------------------------------- charts
/** Horizontal bars. rows = [{ name, value, of, note }]. Values sit beside the bars, so nothing depends on hovering. */
export function bars(rows, { label, unit = 'people', share = false } = {}) {
  const top = Math.max(1, ...rows.map(r => (share ? r.of || 0 : r.value || 0)))
  return html`<table class="bars"><caption class="hide">${label}</caption><thead class="hide"><tr><th>Name</th><th>${label}</th></tr></thead><tbody>${rows.map(r => { const wide = r.value === null ? 0 : share ? (r.of ? r.value / r.of : 0) : r.value / top; return html`<tr><th scope="row">${r.name}</th><td><span class="track" ${share ? html`data-full` : ''} data-tip="${r.name}: ${r.value === null ? 'too few to show' : share ? `${n(r.value)} of ${n(r.of)} ${unit}` : `${n(r.value)} ${unit}`}"><span class="fill" style="width:${(wide * 100).toFixed(2)}%"></span></span><span class="figure">${r.value === null ? html`<span class="soft">Too few to show</span>` : share ? html`<b>${percent(r.value, r.of)}</b> <span class="soft">${n(r.value)} of ${n(r.of)}</span>` : html`<b>${n(r.value)}</b>`}</span></td></tr>` })}</tbody></table>`
}
const nice = x => { const p = 10 ** Math.floor(Math.log10(x || 1)); return [1, 2, 4, 5, 10].map(m => m * p).find(v => v >= x) || 1 }
/** Upright columns for counts over time. cols = [{ name, value, tip }] */
export function columns(cols, { label, every = 1 }) {
  const top = Math.max(2, nice(Math.max(...cols.map(c => c.value)))), W = 560, H = 190, left = 30, base = 160, slot = (W - left) / cols.length, wide = Math.min(24, slot - 2, slot * .82), y = v => base - (v / top) * 140, steps = top % 4 === 0 ? [0, top / 4, top / 2, (3 * top) / 4, top] : [0, top / 2, top]
  const bar = (x, v) => { const h = base - y(v), r = Math.min(4, h, wide / 2); return `M${x},${base}v${-(h - r)}q0,${-r} ${r},${-r}h${wide - 2 * r}q${r},0 ${r},${r}v${h - r}z` }
  return html`<figure class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">
    ${steps.filter(Number.isInteger).map(s => html`<line x1="${left}" x2="${W}" y1="${y(s)}" y2="${y(s)}" class="grid"/><text x="${left - 7}" y="${y(s) + 4}" text-anchor="end">${n(s)}</text>`)}
    ${cols.map((c, i) => { const x = left + i * slot + (slot - wide) / 2; return html`${c.value ? html`<path class="fill" d="${bar(x, c.value)}"/>` : ''}${i % every === 0 ? html`<text x="${x + wide / 2}" y="${H - 10}" text-anchor="middle">${c.name}</text>` : ''}<rect class="hit" x="${left + i * slot}" y="10" width="${slot}" height="150" data-tip="${c.tip}"/>` })}
  </svg><details class="numbers"><summary>Show the numbers</summary><table><thead><tr><th>${label}</th><th class="num">Count</th></tr></thead><tbody>${cols.filter(c => c.value).map(c => html`<tr><td>${c.long || c.name}</td><td class="num">${n(c.value)}</td></tr>`)}</tbody></table></details></figure>`
}
export function byDay(hours) {
  if (!hours.length) return html`<p class="soft">No ballots yet.</p>`
  const key = t => { const x = new Date(t * 1000); return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime() / 1000 }, got = new Map(); for (const h of hours) got.set(key(h.hour), (got.get(key(h.hour)) || 0) + h.ballots)
  const out = [], end = Math.max(...got.keys()); for (let t = Math.min(...got.keys()); t <= end + 7200; t = key(t + 90000)) out.push({ name: short(t), value: got.get(t) || 0, tip: `${short(t)}: ${many(got.get(t) || 0, 'ballot')}` })
  return columns(out, { label: 'Ballots each day', every: Math.ceil(out.length / 8) })
}
export function byClock(hours) {
  if (!hours.length) return ''
  const got = Array(24).fill(0); for (const h of hours) got[new Date(h.hour * 1000).getHours()] += h.ballots
  const a = Math.min(7, got.findIndex(Boolean)), b = Math.max(20, got.findLastIndex(Boolean)), name = h => (h % 12 || 12) + (h < 12 ? ' am' : ' pm')
  return columns(got.slice(a, b + 1).map((v, i) => ({ name: name(a + i), value: v, long: `${name(a + i)} to ${name((a + i + 1) % 24)}`, tip: `${name(a + i)} to ${name((a + i + 1) % 24)}: ${many(v, 'ballot')}` })), { label: 'Ballots by time of day', every: 3 })
}
export const byWeek = weeks => { if (!weeks.length) return html`<p class="soft">Nobody has registered yet.</p>`; const got = new Map(weeks.map(w => [w.week, w.n])), out = []; for (let t = weeks[0].week; t <= weeks.at(-1).week; t += 604800) out.push({ name: short(t), long: `Week of ${short(t)}`, value: got.get(t) || 0, tip: `Week of ${short(t)}: ${many(got.get(t) || 0, 'registration')}` }); return columns(out, { label: 'New registrations each week', every: Math.ceil(out.length / 7) }) }

// ---------------------------------------------------------- results
export function turnout(e) {
  const t = e.turnout, cast = t.counties.reduce((a, c) => a + c.ballots, 0), all = t.counties.reduce((a, c) => a + c.registered, 0), gap = t.counties.reduce((a, c) => a + c.collected - c.ballots, 0), told = t.bands.some(b => b.ballots !== 0)
  return html`<p class="big">${percent(cast, all)} of registered voters ${e.status === 'open' ? 'have voted so far' : 'voted'}</p><p class="soft">${n(cast)} ballots from ${many(all, 'registered voter')}.${gap > 0 ? ` ${many(gap, 'person', 'people')} collected a ballot and ${gap === 1 ? 'hasn’t' : 'haven’t'} cast it.` : ''}</p>
    ${bars(t.counties.map(c => ({ name: c.name, value: c.ballots, of: c.registered })), { label: 'Turnout by county', unit: 'registered voters', share: true })}
    <div class="pair"><section><h3>Ballots each day</h3>${byDay(t.hours)}</section><section><h3>Time of day</h3>${byClock(t.hours)}</section></div>
    ${told ? html`<section><h3>Age groups</h3><p class="soft">Only from voters who chose to share theirs. ${t.unshared ? `${many(t.unshared, 'voter')} didn’t.` : ''}</p>${bars(t.bands.map(b => ({ name: b.name, value: b.ballots })), { label: 'Ballots by age group', unit: 'voters' })}</section>` : ''}`
}
const Q = e => c => (c.county_id && !e.county_id ? html`<span class="only">Only in ${nameOf(e, c.county_id)}</span>` : '')
export function results(e) {
  const where = Q(e)
  return e.results.map(c => {
    if (c.withheld) return html`<section class="question"><h3>${c.title} ${where(c)}</h3>${c.about ? html`<p class="soft">${c.about}</p>` : ''}<p class="verdict"><b>Totals withheld.</b> ${many(c.ballots, 'ballot')} had this question — fewer than ${app.choices.fewest}, so publishing a total could reveal how individuals voted. Its total was never decrypted.</p></section>`
    const total = c.options.reduce((a, o) => a + o.votes, 0), order = c.kind === 'measure' ? c.options : [...c.options].sort((a, b) => b.votes - a.votes)
    return html`<section class="question"><h3>${c.title} ${where(c)}</h3>${c.about ? html`<p class="soft">${c.about}</p>` : ''}
      <table class="result"><thead class="hide"><tr><th>Choice</th><th>Votes</th><th>Share</th></tr></thead><tbody>${order.map(o => html`<tr class="${c.won.includes(o.id) ? 'won' : ''}"><th scope="row">${oval(c.won.includes(o.id))}<span>${o.label}${o.note ? html`<small>${o.note}</small>` : ''}</span></th><td class="bar"><span class="track" data-tip="${o.label}: ${many(o.votes, 'vote')}, ${percent(o.votes, total)}"><span class="fill" style="width:${total ? ((o.votes / total) * 100).toFixed(2) : 0}%"></span></span></td><td class="num"><b>${n(o.votes)}</b></td><td class="num soft">${percent(o.votes, total)}</td></tr>`)}</tbody></table>
      <p class="verdict">${c.tie ? (c.tie.waiting ? html`<b>Tied.</b> The Oracle’s next number will break it.` : html`<b>Tied.</b> The Oracle’s number has to break it.`) : c.kind === 'measure' ? (c.won[0] === c.options[0].id ? html`<b>Passed.</b>` : html`<b>Didn’t pass.</b>`) : c.won.length ? html`<b>${join(c.won.map(w => c.options.find(o => o.id === w).label))}</b> ${c.won.length > 1 ? 'win' : 'wins'}${c.by_lot ? html` after a tie, by <a href="#/draw/${c.by_lot}">the Oracle’s number</a>` : ''}.` : 'No votes were cast.'} ${c.kind === 'choose' && c.max > 1 ? `Voters could choose up to ${c.max}.` : ''} ${many(c.ballots, 'ballot')} had this question.</p>
      ${c.parts.length > 1 ? html`<details id="parts-${c.id}"><summary>By county</summary><div class="scroll" tabindex="0" role="region" aria-label="Table"><table><thead><tr><th>County</th>${order.map(o => html`<th class="num">${o.label}</th>`)}</tr></thead><tbody>${c.parts.map(p => html`<tr><th scope="row">${join(p.counties.map(x => nameOf(e, x)))}</th>${order.map(o => html`<td class="num">${n(p.votes[o.id])}</td>`)}</tr>`)}</tbody></table></div>${c.parts.some(p => p.counties.length > 1) ? html`<p class="soft">Counties with fewer than ${app.choices.fewest} ballots are counted together with another, so their totals can’t give away anyone’s vote.</p>` : ''}</details>` : ''}</section>` })
}
export const questions = e => { const where = Q(e); return e.contests.map(c => html`<section class="question"><h3>${c.title} ${where(c)}</h3>${c.about ? html`<p class="soft">${c.about}</p>` : ''}<ul class="choices">${c.options.map(o => html`<li>${oval(false)}<span>${o.label}${o.note ? html`<small>${o.note}</small>` : ''}</span></li>`)}</ul>${c.max > 1 ? html`<p class="soft">Voters can choose up to ${c.max}.</p>` : ''}</section>`) }

// ---------------------------------------------------------- draws
export const PURPOSE = { order: 'Order of the names on the ballot', tie: 'Tie-break', check: 'Spot check of the voter list' }
export function drawRow(w) { return html`<li><a class="lead" href="#/draw/${w.id}">${w.purpose === 'order' ? PURPOSE.order : w.locks[0].title}</a><span class="soft">${w.status === 'waiting' ? `Waiting for round ${w.round}, due about ${clock(w.due)}` : w.status === 'void' ? 'Called off, because the round was missed' : `Decided by round ${w.round}${w.rehearsal ? ', as a rehearsal' : ''}`}</span></li>` }
/** The two ways of using the Oracle: the next number, or one that's already public, to practise. */
export const drawButtons = (act, more = {}) => { const o = app.oracle, extra = Object.entries(more).map(([k, v]) => html` data-${k}="${v}"`); return html`<div class="row"><button data-do="${act}"${extra} ${o.live ? '' : 'disabled'}>Use the Oracle’s next number</button><button class="plain" data-do="${act}" data-rehearse="1"${extra}>Rehearse now</button></div><p class="soft">${o.live ? `The next number that can be used is round ${o.next.round}, due about ${clock(o.next.due)}. The list is locked before that number exists, so nobody can steer the result.` : 'The Oracle can’t be reached right now.'} A rehearsal uses a number that’s already public. It shows how it works but doesn’t prove anything.</p>` }
export const pager = (d, act) => (d.pages > 1 ? html`<p class="row pager"><button class="plain" data-do="${act}" data-page="${d.page - 1}" ${d.page ? '' : 'disabled'}>Back</button><span>Page ${d.page + 1} of ${d.pages}</span><button class="plain" data-do="${act}" data-page="${d.page + 1}" ${d.page + 1 < d.pages ? '' : 'disabled'}>Next</button></p>` : '')
