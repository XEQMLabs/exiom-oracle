// The draw machine: a glass drum of tickets with one lock for each Oracle member. All of it is SVG.
globalThis.Stage = (() => {
  const INK = '#0f2a3d', TICKETS = ['#ff7f9c', '#ffcf33', '#58c48d', '#4a9fe8'], DARK = ['#d95a78', '#dba916', '#379f6b', '#2c7cc2']
  const CX = 450, CY = 352, R = 176, RIM = 224, SHOWN = 72
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  // Scenery only. The draw never uses this.
  const seeded = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const polar = (a, r) => { const t = (a - 90) * Math.PI / 180; return [CX + r * Math.cos(t), CY + r * Math.sin(t)] }

  let root, bits = [], running = false, spin = 0, last = 0, lit = 0, total = 9

  // Drawn three spans wide, so the hall fills any shape of screen.
  const bunting = (...a) => [-900, 0, 900].map(x => `<g transform="translate(${x})">${span(...a)}</g>`).join('')
  function span(y, sag, n, from) {
    let flags = ''; const at = t => [t * 900, y + sag * 4 * t * (1 - t)]
    for (let i = 0; i < n; i++) {
      const [x1, y1] = at((i + .12) / n), [x2, y2] = at((i + .88) / n), c = (i + from) % 4, mx = (x1 + x2) / 2, my = (y1 + y2) / 2
      flags += `<path d="M${x1} ${y1}L${x2} ${y2}L${mx} ${my + 52}z" fill="${TICKETS[c]}"/><path d="M${mx} ${my}L${x2} ${y2}L${mx} ${my + 52}z" fill="${DARK[c]}" opacity=".45"/>`
    }
    return `<path d="M0 ${y}Q450 ${y + sag * 2} 900 ${y}" fill="none" stroke="${INK}" stroke-width="3"/>${flags}`
  }
  const board = (id, x, y, w) => `<g transform="translate(${x} ${y})"><path d="M26 -1000V4M${w - 26} -1000V4" stroke="${INK}" stroke-width="3"/><rect width="${w}" height="112" rx="8" fill="${INK}"/><rect x="6" y="6" width="${w - 12}" height="100" rx="4" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="2"/>
    <text id="${id}-a" x="${w / 2}" y="36" text-anchor="middle" class="b-small"></text><text id="${id}-b" x="${w / 2}" y="83" text-anchor="middle" class="b-big"></text></g>`

  function lock(i) {
    const a = 180 + (i + .5) * 360 / total, [x, y] = polar(a, RIM)
    return `<g class="lock" id="lock-${i}" transform="translate(${x} ${y}) rotate(${a})">
      <circle r="27" fill="${INK}"/><circle class="glow" r="27" fill="none" stroke-width="7"/><circle r="17" class="plate"/>
      <path d="M0-7a5.5 5.5 0 0 1 3 10l2 8h-10l2-8a5.5 5.5 0 0 1 3-10z" fill="${INK}"/>
      <g class="key"><path d="M-4-4h8v-34h-8z" fill="#ffd86b"/><path d="M0-4h4v-34h-4z" fill="#c99a1d"/><circle cy="-52" r="17" fill="#ffd86b"/><path d="M0-69a17 17 0 0 1 0 34z" fill="#c99a1d"/><circle cy="-52" r="10.5" fill="${INK}"/><text y="-47.4" text-anchor="middle" class="k-no" transform="rotate(${-a} 0 -52)">${i + 1}</text></g></g>`
  }
  function crowd() {
    const skin = ['#f0c39c', '#8d5a3b', '#d99a6c', '#5f3a26', '#f6d3b3', '#b97a50'], hair = ['#2a1c18', '#6b3d22', '#d8a54a', '#111c26', '#9aa7b0', '#a5482a'], top = ['#1f7fa8', '#d95a78', '#2f8f63', '#e2a51f', '#5a4fa0', '#c2553a'], r = seeded(11)
    return Array.from({ length: 27 }, (_, i) => {
      const x = -664 + i * 86 + r() * 22, y = 742 + r() * 16, k = i % 6, h = (i * 5 + 2) % 6, j = (i * 7 + 3) % 6, long = i % 3 === 0
      return `<g class="head" style="--d:${(i * .13).toFixed(2)}s"><path d="M${x - 50} 830q4-58 50-58t50 58z" fill="${top[j]}"/><path d="M${x} 772q46 0 50 58h-50z" fill="#000" opacity=".12"/><rect x="${x - 9}" y="${y - 2}" width="18" height="40" rx="8" fill="${skin[k]}"/><circle cx="${x}" cy="${y - 18}" r="27" fill="${skin[k]}"/><path d="M${x - 29} ${y - 14}a29 30 0 0 1 58 0q0 ${long ? 44 : 18} -29 ${long ? 44 : 18}t-29-${long ? 44 : 18}z" fill="${hair[h]}"/><circle cx="${x - 28}" cy="${y - 10}" r="5.5" fill="${skin[k]}"/><circle cx="${x + 28}" cy="${y - 10}" r="5.5" fill="${skin[k]}"/></g>`
    }).join('')
  }

  function mount(el, members = 9) {
    total = members; root = el; lit = 0
    el.innerHTML = `<svg viewBox="62 0 776 800" preserveAspectRatio="xMidYMax meet" role="img" aria-labelledby="stage-label"><title id="stage-label">A draw machine: a glass drum of tickets with ${total} locks around it</title>
      <defs><clipPath id="glass"><circle cx="${CX}" cy="${CY}" r="${R}"/></clipPath><linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#bfe5f5"/><stop offset="1" stop-color="#e2f4fb"/></linearGradient></defs>
      <rect x="-900" y="-1200" width="2700" height="2000" fill="#bfe5f5"/><rect x="-900" width="2700" height="800" fill="url(#wall)"/><path d="M-900 520h2700v170h-2700z" fill="#9fd3e8"/><path d="M-900 516h2700v10h-2700z" fill="#7dbfd9"/>${Array.from({ length: 45 }, (_, i) => `<path d="M${-870 + i * 60} 526v160" stroke="#7dbfd9" stroke-width="3"/>`).join('')}
      ${bunting(-6, 34, 12, 0)}${bunting(-44, 60, 13, 2)}
      ${board('left', 72, 116, 162)}${board('right', 666, 116, 162)}
      <path d="M${CX - 26} ${CY}h52l150 340h-66z" fill="#1c4660"/><path d="M${CX + 26} ${CY}h-52l-150 340h66z" fill="#25597a"/>
      <circle cx="${CX}" cy="${CY}" r="${RIM + 14}" fill="none" stroke="#0a1d2b" stroke-opacity=".14" stroke-width="54" transform="translate(6 10)"/>
      <circle cx="${CX}" cy="${CY}" r="${R + 24}" fill="#f7fbfd"/><circle cx="${CX}" cy="${CY}" r="${RIM}" fill="none" stroke="#1c4660" stroke-width="58"/><path d="M${CX} ${CY - RIM}a${RIM} ${RIM} 0 0 1 0 ${RIM * 2}" fill="none" stroke="#0a1d2b" stroke-opacity=".2" stroke-width="58"/><circle cx="${CX}" cy="${CY}" r="${RIM + 29}" fill="none" stroke="${INK}" stroke-width="5"/>
      <circle cx="${CX}" cy="${CY}" r="${R + 8}" fill="${INK}"/><circle cx="${CX}" cy="${CY}" r="${R}" fill="#dff3fb"/>
      <g clip-path="url(#glass)"><g id="paddles" stroke="#8fc4da" stroke-width="7" stroke-linecap="round">${[0, 60, 120, 180, 240, 300].map(a => { const [x, y] = polar(a, R), [u, v] = polar(a, R - 34); return `<path d="M${x} ${y}L${u} ${v}"/>` }).join('')}</g><g id="tickets"></g></g>
      <path d="M${CX - 128} ${CY - 84}q34-62 96-78" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="13" stroke-linecap="round"/><path d="M${CX - 144} ${CY - 44}l4-14" stroke="#fff" stroke-opacity=".85" stroke-width="13" stroke-linecap="round"/>
      <g id="hatch"><path d="M${CX - 34} ${CY + RIM - 32}h68l-12 86h-44z" fill="#0a1d2b"/><path d="M${CX - 34} ${CY + RIM - 32}h34v86h-22z" fill="#25597a"/><path id="flap" d="M${CX - 24} ${CY + RIM + 48}h48v12h-48z" fill="#ffcf33"/></g>
      <g id="locks">${Array.from({ length: total }, (_, i) => lock(i)).join('')}</g>
      <path d="M-900 690h2700v110h-2700z" fill="#f7fbfd"/>${Array.from({ length: 68 }, (_, i) => `<path d="M${-900 + i * 40} 690h20v110h-20z" fill="#ff7f9c"/>`).join('')}<path d="M-900 684h2700v14h-2700z" fill="${INK}"/>
      <g id="crowd">${crowd()}</g></svg>`
    tickets(0)
  }

  // ---------------------------------------------------------- tickets in the drum
  function tickets(count) {
    running = false
    const n = Math.min(count, SHOWN), r = seeded(7), size = n > 40 ? 26 : n > 20 ? 31 : 38
    bits = Array.from({ length: n }, (_, i) => {
      // Fill the drum from the bottom, row by row.
      let x = 0, y = 0
      const row = Math.max(3, Math.floor(260 / size)), line = Math.floor(i / row)
      y = R - 24 - line * size * .72 - r() * 8; const half = Math.sqrt(Math.max(0, (R - 20) ** 2 - y * y)); x = (((i % row) + .5) / row * 2 - 1) * half + (r() - .5) * 8
      return { x, y, a: r() * 90 - 45, vx: 0, vy: 0, va: 0, s: size, c: i % 4, k: r() * 3 }
    })
    root.querySelector('#tickets').innerHTML = bits.map(b => `<g><rect x="${-b.s * .72}" y="${-b.s * .4}" width="${b.s * 1.44}" height="${b.s * .8}" rx="3" fill="${TICKETS[b.c]}"/><path d="M0 ${-b.s * .4}h${b.s * .72 - 3}q3 0 3 3v${b.s * .8 - 6}q0 3 -3 3H0z" fill="${DARK[b.c]}" opacity=".55"/><path d="M${-b.s * .5} 0h${b.s * .34}" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>`).join('')
    place()
  }
  function place() {
    const els = root.querySelector('#tickets').children
    bits.forEach((b, i) => els[i].setAttribute('transform', `translate(${(CX + b.x).toFixed(1)} ${(CY + b.y).toFixed(1)}) rotate(${b.a.toFixed(1)})`))
    root.querySelector('#paddles').setAttribute('transform', `rotate(${spin.toFixed(1)} ${CX} ${CY})`)
  }
  function step(dt, speed) {
    spin += speed * dt * 57.3
    for (const b of bits) {
      b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt
      const d = Math.hypot(b.x, b.y), max = R - 18
      if (d > max) {
        const nx = b.x / d, ny = b.y / d, out = b.vx * nx + b.vy * ny; b.x = nx * max; b.y = ny * max
        if (out > 0) { b.vx -= out * 1.25 * nx; b.vy -= out * 1.25 * ny }
        // The turning drum carries each ticket up the side until it falls.
        const tx = -ny, ty = nx, grip = Math.min(1, dt * 9), along = b.vx * tx + b.vy * ty, want = speed * R * (1 + (b.k - 1.5) * .12)
        b.vx += (want - along) * grip * tx; b.vy += (want - along) * grip * ty; b.va = speed * 80 + (b.k - 1.5) * 40
      }
      b.vx *= 1 - dt * .3; b.vy *= 1 - dt * .3
    }
  }
  function tumble(seconds) {
    if (still.matches || !bits.length) return Promise.resolve()
    return new Promise(done => {
      running = true; last = 0; let t = 0, told = false
      const frame = now => {
        const dt = last ? Math.min(.033, (now - last) / 1000) : 0; last = now; t += dt
        const speed = t < seconds ? 5.2 * Math.min(1, t * 2) : Math.max(0, 5.2 - (t - seconds) * 6)
        step(dt / 2, speed); step(dt / 2, speed); place()
        if (t > seconds + .5 && !told) { told = true; done() }
        if (t < seconds + 3.2 && running) requestAnimationFrame(frame); else { running = false; done() }
      }
      requestAnimationFrame(frame)
    })
  }

  // ---------------------------------------------------------- locks, boards and the winning ticket
  function turn(i, on) { root.querySelector('#lock-' + i)?.classList.toggle('on', on) }
  function locks(flags) { for (let i = 0; i < total; i++) turn(i, !!flags[i]); lit = flags.filter(Boolean).length }
  function boards(left, right) {
    for (const [id, [a, b]] of [['left', left], ['right', right]]) { root.querySelector(`#${id}-a`).textContent = a; const t = root.querySelector(`#${id}-b`); t.textContent = b; t.style.fontSize = b.length > 7 ? '32px' : '' }
  }
  const hatch = open => root.classList.toggle('open', open)
  const cheer = on => root.classList.toggle('cheer', on)

  return { mount, tickets, tumble, turn, locks, boards, hatch, cheer, TICKETS, DARK, esc, get lit() { return lit }, get members() { return total } }
})()
