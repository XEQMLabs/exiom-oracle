// The drawings. Every function returns SVG markup. Scenes are redrawn from
// their state, so what you see is always what the code decided.
(function (root) {
  const C = { night: '#0b1624', wall: '#1b3650', wall2: '#234866', wall3: '#12273b', edge: '#3a6b8f', warm: '#ffd08a', warm2: '#ff9f6e', cyan: '#00d4ff', blue: '#1f8fe0', pale: '#dbe9f7', ink: '#08111b', no: '#ff7a6b', skin: ['#f2c6a5', '#b97b55', '#e3a982', '#7d4e36'] }
  const T = (x, y, s, size = 22, o = {}) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="${o.w || 600}" fill="${o.f || C.pale}" text-anchor="${o.a || 'middle'}" ${o.x || ''}>${s}</text>`
  const grad = (id, stops, o = '') => `<linearGradient id="${id}" ${o || 'x1="0" y1="0" x2="0" y2="1"'}>${stops.map(([p, c, a = 1]) => `<stop offset="${p}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</linearGradient>`
  const pick = (n, m) => (n * 7919 + 13) % 101 % m
  const stars = (w, h, n) => Array.from({ length: n }, (_, i) => `<circle cx="${(i * 379 + 57) % w}" cy="${(i * 211 + 23) % h}" r="${1 + pick(i, 3) * .45}" fill="#fff" opacity="${.35 + pick(i, 5) * .12}"/>`).join('')

  function person(x, y, o = {}) {
    const { h = 150, skin = C.skin[0], hair = '#2a1720', top = C.blue, legs = '#0f2033', style = 0, flip = 1, arm = 'down', extra = '' } = o
    const k = h / 150
    const HAIR = ['M-12-139c-2-14 6-19 13-19s14 6 12 20c-3-6-6-8-9-9-6 3-12 3-16 8z', 'M-13-128c-4-22 3-31 13-31s18 9 14 31h-5c1-9 0-14-3-17-6 2-11 1-14-1-1 5-1 11 0 18z', 'M-12-141a12 12 0 0 1 24 0c-7-3-17-3-24 0zM0-156a5 5 0 1 1 .1 0z', 'M-14-142h28v3h-28zM-11-143c0-10 5-14 11-14s11 4 11 14z']
    const ARM = { down: 'M16-113L20-88L17-66', out: 'M15-113L30-93L50-99', up: 'M15-113L31-124L38-147', hold: 'M15-113L24-90L42-88' }[arm]
    const hand = { down: [17, -63], out: [53, -100], up: [39, -150], hold: [45, -88] }[arm]
    return `<g transform="translate(${x} ${y}) scale(${k * flip} ${k})"><ellipse rx="25" ry="5" fill="#000" opacity=".28"/>
      <path d="M-15-113L-20-88L-17-66" fill="none" stroke="${top}" stroke-width="9" stroke-linecap="round"/><circle cx="-17" cy="-63" r="4.5" fill="${skin}"/>
      <path d="M-14-64L-12-4h10L0-46L3-4h10L14-64z" fill="${legs}"/><path d="M-13-4h13v4h-15zM2-4h13l2 4H2z" fill="#060d15"/>
      <path d="M-19-111q0-11 12-12h14q12 1 12 12l-4 52h-30z" fill="${top}"/><path d="M4-123h3q12 1 12 12l-4 52H5z" fill="#000" opacity=".16"/>
      <path d="${ARM}" fill="none" stroke="${top}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${hand[0]}" cy="${hand[1]}" r="4.6" fill="${skin}"/>
      <path d="M-4-131h8v10h-8z" fill="${skin}"/><path d="M-4-126h8v4q-4 2-8 0z" fill="#000" opacity=".15"/><ellipse cy="-139" rx="10.5" ry="13" fill="${skin}"/><path d="${HAIR[style]}" fill="${hair}"/>${extra}</g>`
  }
  const lamp = (x, y, h = 90) => `<g><path d="M${x - 2} ${y}v-${h}h4v${h}z" fill="#07101a"/><circle cx="${x}" cy="${y - h - 6}" r="26" fill="${C.warm}" opacity=".16"/><circle cx="${x}" cy="${y - h - 6}" r="7" fill="#ffe7bd"/><path d="M${x - 9} ${y - h}h18l-3 5h-12z" fill="#07101a"/></g>`
  const win = (x, y, w, h, lit, c = C.warm) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${lit ? c : '#0c1c2b'}"/>${lit ? `<path d="M${x} ${y}h${w}v${h * .35}H${x}z" fill="#fff" opacity=".2"/>` : ''}`
  const ICON = {
    fact: '<path d="M-26-18h52v36h-52z" class="b"/><circle cx="-12" cy="-4" r="6" class="a"/><path d="M-21 12q9-12 18 0z" class="a"/><path d="M5-8h14M5 1h14M5 10h8" class="l"/>',
    country: '<circle r="25" class="b"/><path d="M-25 0h50M0-25c-15 14-15 36 0 50M0-25c15 14 15 36 0 50M-21-13h42M-21 13h42" class="l"/>',
    letter: '<path d="M-28-18h56v38h-56z" class="b"/><path d="M-28-18L0 6L28-18" class="l"/><circle cy="6" r="8" class="a"/>',
    badge: '<path d="M-8-28h16v10h-16z" class="a"/><path d="M-20-18h40v46h-40z" class="b"/><path d="M0-8v12l8 5" class="l"/><circle cy="4" r="14" class="l"/>',
    label: '<path d="M-28 0L-8-20h34v40h-34z" class="b"/><circle cx="-10" r="4.5" class="a"/><path d="M2-2l6 7l11-13" class="l"/>',
    wallet: '<path d="M-26-16h46q6 0 6 6v26q0 6-6 6h-46z" class="b"/><path d="M26-3h-16a7 7 0 0 0 0 14h16" class="l"/><circle cx="11" cy="4" r="3" class="a"/><path d="M-26-16l34-9v9" class="l"/>',
  }

  // ------------------------------------------------------------ the harbour
  // open: which country windows are lit in the tower. signed: how many buoys glow.
  function town({ open = [], total = 83, signed = 9, signers = 9 } = {}) {
    const B = 560                                    // the quay
    const tower = Array.from({ length: 88 }, (_, i) => {
      const x = 1288 + (i % 8) * 17, y = 196 + Math.floor(i / 8) * 28
      return i < total ? `<rect x="${x}" y="${y}" width="11" height="17" fill="${open.includes(i) ? C.cyan : '#2c5a7d'}" opacity="${open.includes(i) ? 1 : .55}"/>${open.includes(i) ? `<rect x="${x - 4}" y="${y - 4}" width="19" height="25" fill="${C.cyan}" opacity=".25"/>` : ''}` : ''
    }).join('')
    const house = (x, w, h, c, k) => `<path d="M${x} ${B}v-${h}l${w / 2}-26l${w / 2} 26v${h}z" fill="${c}"/><path d="M${x + w / 2} ${B - h - 26}l${w / 2} 26v${h}h-${w / 2}z" fill="#000" opacity=".14"/>${Array.from({ length: 6 }, (_, i) => win(x + 10 + (i % 2) * (w / 2 - 2), B - h + 8 + Math.floor(i / 2) * 30, 13, 17, pick(i + k, 3) > 0)).join('')}`
    const bulbs = (x1, x2, y, n) => Array.from({ length: n }, (_, i) => `<circle cx="${x1 + (x2 - x1) * i / (n - 1)}" cy="${y}" r="3.4" fill="#fff0c9"/>`).join('')
    const sign = (id, x, y, label, w) => `<g class="place-sign" data-go="${id}"><path d="M${x} ${y}l-8-12h16z" fill="${C.cyan}" transform="rotate(180 ${x} ${y - 6})"/><rect x="${x - w / 2}" y="${y - 50}" width="${w}" height="38" rx="4" fill="${C.cyan}"/>${T(x, y - 24, label, 21, { f: C.ink, w: 700 })}</g>`

    const quay = `<g id="quay">
      ${house(214, 84, 96, '#17304a', 1)}${house(300, 70, 122, '#1b3a55', 4)}${house(612, 72, 128, '#1a3650', 2)}${house(1186, 78, 118, '#17304a', 5)}${house(1452, 84, 104, '#1b3a55', 3)}${house(1532, 90, 134, '#152c43', 7)}

      <g data-go="post"><path d="M372 ${B}V438h222v122z" fill="#2b5273"/><path d="M483 438h111v122H483z" fill="#000" opacity=".12"/><path d="M358 438L483 372L608 438z" fill="#3b6b92"/><path d="M483 372L608 438H483z" fill="#000" opacity=".14"/><path d="M358 438h250v11H358z" fill="#4c82ab"/>
        ${[388, 428, 516, 556].map(x => `<path d="M${x} 449h20v101h-20z" fill="#5f96bf"/><path d="M${x + 13} 449h7v101h-7z" fill="#000" opacity=".16"/>`).join('')}
        <path d="M458 ${B}v-82q25-22 50 0v82z" fill="${C.warm}"/><path d="M482 470h3v90h-3z" fill="#a8683d"/><path d="M364 550h238v10H364z" fill="#4c82ab"/>
        <g transform="translate(483 415) scale(.62)" class="icon lit">${ICON.letter}</g></g>

      <g data-go="cafe"><path d="M692 ${B}v-92h118v92z" fill="#7a3b46"/><path d="M682 468h138l-14-30H696z" fill="#54262f"/><path d="M704 486h42v46h-42zM756 486h42v74h-42z" fill="${C.warm}"/><path d="M704 486h42v12h-42zM756 486h42v12h-42z" fill="#fff" opacity=".28"/>
        ${[0, 1, 2, 3, 4, 5, 6].map(i => `<path d="M${688 + i * 18} 472h18v14q-9 9-18 0z" fill="${i % 2 ? '#ffe9d6' : '#ff8a6b'}"/>`).join('')}
        <g transform="translate(751 424)"><path d="M-15-12h26v14q0 10-13 10t-13-10z" fill="#ffe9d6"/><path d="M11-8q10 0 8 8t-10 5" fill="none" stroke="#ffe9d6" stroke-width="3.5"/><path class="steam" d="M-8-18q-5-7 0-13t0-13M3-18q-5-7 0-13t0-13" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".7"/></g>
        <path d="M712 ${B}v-18h22v18M709 ${B - 19}h28" stroke="#1c0c11" stroke-width="3.4" fill="none"/></g>

      <g data-go="concert"><path d="M838 ${B}V452q0-118 122-118t122 118v108z" fill="#46306e"/><path d="M960 334q122 0 122 118v108H960z" fill="#000" opacity=".16"/>
        ${[0, 1, 2, 3].map(i => `<path d="M${862 + i * 22} ${B}V${456 - i * 2}q0-${92 - i * 22} ${98 - i * 22}-${92 - i * 22}t${98 - i * 22} ${92 - i * 22}V${B}" fill="none" stroke="${['#7d5bc0', '#a274dd', '#d58ae0', '#ffb3c8'][i]}" stroke-width="7"/>`).join('')}
        <path d="M900 464h120v34H900z" fill="#160d26"/>${T(960, 488, 'Tonight', 22, { f: '#fff0c9', w: 700 })}${bulbs(906, 1014, 459, 12)}${bulbs(906, 1014, 503, 12)}
        <path d="M934 ${B}v-52h52v52z" fill="${C.warm}"/><path d="M959 508h2v52h-2z" fill="#8c4c5a"/>
        <path d="M854 502h30v44h-30z" fill="#ff8fa8"/><path d="M1036 502h30v44h-30z" fill="#7fe3ff"/><circle cx="869" cy="520" r="8" fill="#46306e"/><path d="M1042 538l9-22l9 22z" fill="#46306e"/></g>

      <g data-go="robot"><path d="M1094 ${B}V462l32-34v34l32-34v34l32-34v132z" fill="#28607a"/><path d="M1094 462l32-34v34zM1126 462l32-34v34zM1158 462l32-34v34z" fill="#8fdcf0" opacity=".55"/><path d="M1110 ${B}v-70h64v70z" fill="${C.warm}"/>
        <g transform="translate(1142 541)"><rect x="-13" y="-32" width="26" height="19" rx="4" fill="#14384c"/><circle cx="-5" cy="-23" r="3" fill="${C.cyan}"/><circle cx="5" cy="-23" r="3" fill="${C.cyan}"/><path d="M0-32v-7" stroke="#14384c" stroke-width="3"/><path d="M-15-11h30v28h-30z" fill="#14384c"/><path d="M15-5l11-11" stroke="#14384c" stroke-width="5" stroke-linecap="round"/></g>
        <path d="M1172 432v-52h15v36z" fill="#1c475c"/><g class="steam"><circle cx="1184" cy="364" r="10" fill="#9fc4d6" opacity=".34"/><circle cx="1196" cy="346" r="14" fill="#9fc4d6" opacity=".24"/><circle cx="1214" cy="326" r="18" fill="#9fc4d6" opacity=".14"/></g></g>

      <g data-go="shares"><path d="M1274 ${B}V176h162v384z" fill="#1d4263"/><path d="M1355 176h81v384h-81z" fill="#000" opacity=".13"/><path d="M1290 176v-26h130v26zM1312 150v-22h86v22z" fill="#2a5a82"/><path d="M1353 128h4V84h-4z" fill="#2a5a82"/><circle cx="1355" cy="82" r="5" fill="${C.no}"/>${tower}<path d="M1330 ${B}v-44h50v44z" fill="${C.warm}"/><path d="M1354 516h2v44h-2z" fill="#8c5a3a"/></g>
      ${lamp(648, B)}${lamp(826, B, 80)}${lamp(1262, B, 84)}
      ${person(1010, B, { h: 44, top: '#ffb35c', style: 1 })}${person(1028, B, { h: 47, top: '#65d5ff', skin: C.skin[1], style: 0 })}${person(1048, B, { h: 42, top: '#ff8fa8', skin: C.skin[2], style: 2 })}${person(724, B, { h: 43, top: '#8fe0c0', skin: C.skin[3], style: 1 })}${person(420, B, { h: 45, top: '#ffd08a', style: 3 })}${person(1406, B, { h: 46, top: '#b9c7ff', skin: C.skin[1] })}
    </g>`

    const light = `<g data-go="light"><path d="M26 600q18-52 72-58t104 14q40 14 52 48z" fill="#0b1c2b"/><path d="M120 548q50-4 82 12q36 14 48 42h-90z" fill="#000" opacity=".25"/>
      <path d="M96 548L112 262h52l16 286z" fill="#e9f2fb"/><path d="M140 262h24l16 286h-40z" fill="#9db9d2"/>${[0, 1, 2].map(i => { const y = 300 + i * 92, a = 112 - (y - 262) * .056, b = 164 + (y - 262) * .056; return `<path d="M${a} ${y}L${b} ${y}L${b + 2.4} ${y + 44}L${a - 2.4} ${y + 44}z" fill="${C.blue}"/><path d="M140 ${y}L${b} ${y}L${b + 2.4} ${y + 44}L140 ${y + 44}z" fill="#000" opacity=".22"/>` }).join('')}
      <path d="M100 262h76v-9h-76z" fill="#13293c"/><path d="M114 253v-36h48v36z" fill="#fff3cf"/><path d="M126 217v36M150 217v36" stroke="#13293c" stroke-width="3"/><path d="M108 217l30-30l30 30z" fill="#c8453d"/><path d="M138 187l30 30h-30z" fill="#000" opacity=".2"/><circle cx="138" cy="184" r="4" fill="#c8453d"/><path d="M128 548v-32q10-11 20 0v32z" fill="${C.warm}"/></g>`
    const buoys = Array.from({ length: signers }, (_, i) => { const x = 300 + i * 118 + pick(i, 30), y = 618 + pick(i + 3, 34); return `<g transform="translate(${x} ${y})" data-go="light"><g class="bob" style="animation-delay:-${i * .7}s"><ellipse cy="9" rx="19" ry="5" fill="#04090f" opacity=".5"/><path d="M-12 6h24l-6-22h-12z" fill="#c8453d"/><path d="M0 6h12L6-16H0z" fill="#000" opacity=".2"/><path d="M-8-6h17l1.6 5h-20z" fill="#f2f6fb"/>${i < signed ? `<circle cy="-22" r="17" fill="${C.cyan}" opacity=".24"/>` : ''}<circle cy="-22" r="5.5" fill="${i < signed ? '#d6f8ff' : '#30485c'}"/></g></g>` }).join('')

    return `<svg viewBox="0 0 1600 700" preserveAspectRatio="xMidYMax slice" role="img" aria-label="A harbour town at dusk with a lighthouse, a post office, a coffee shop, a concert hall, a robot workshop and a share office">
      <defs>${grad('sky', [[0, '#0a1420'], [.26, '#123350'], [.44, '#2f6d8c'], [.56, '#a3aeb0'], [.66, '#ffb489']])}${grad('sea', [[0, '#3f7d92'], [.18, '#1d4d68'], [1, '#081320']])}${grad('beam', [[0, '#fff4cf', .75], [1, '#fff4cf', 0]], 'x1="0" y1="0" x2="1" y2="0"')}${grad('fadeRef', [[0, '#fff', .5], [1, '#fff', 0]])}
      <mask id="refMask"><rect y="560" width="1600" height="120" fill="url(#fadeRef)"/></mask></defs>
      <rect width="1600" height="700" fill="url(#sky)"/>${stars(1600, 250, 74)}
      <path d="M1140 74a38 38 0 1 0 24 58a32 32 0 1 1-24-58z" fill="#fff6dd"/>
      <g fill="#fff" opacity=".1"><path d="M560 190h190q-6-16-30-14q-12-22-44-14q-22-18-50 4q-40-6-66 24zM860 250h150q-8-14-26-12q-12-16-36-10q-20-12-42 6q-30-2-46 16z"/></g>
      <path d="M0 470q120-64 260-30t250-40q140-54 300 6t290-22q160-60 300 10q120 40 200 0v176H0z" fill="#1c4a66"/><path d="M0 512q180-50 330-14t330-20t330 6t330-16t280 10v92H0z" fill="#163a53"/>
      <path class="beam" d="M138 235L1500 60L1500 330z" fill="url(#beam)"/>
      <rect y="552" width="1600" height="16" fill="#0a1826"/>${quay}
      <rect y="560" width="1600" height="140" fill="url(#sea)"/><g mask="url(#refMask)"><use href="#quay" transform="translate(0 868) scale(1 -.55)"/></g>
      <path d="M0 560h1600v7H0z" fill="#071320"/><g stroke="#bfe9f5" stroke-linecap="round" stroke-width="2.4" opacity=".34">${Array.from({ length: 34 }, (_, i) => { const y = 578 + (i * 37) % 112, x = (i * 283) % 1560; return `<path d="M${x} ${y}h${18 + (i * 13) % 46}"/>` }).join('')}</g>
      ${light}${buoys}
      ${sign('light', 138, 178, 'Lighthouse', 128)}${sign('post', 483, 362, 'Post office', 130)}${sign('cafe', 751, 366, 'Coffee shop', 134)}${sign('concert', 960, 324, 'Concert hall', 140)}${sign('robot', 1128, 412, 'Workshop', 116)}${sign('shares', 1355, 70, 'Share office', 140)}
    </svg>`
  }

  // ------------------------------------------------------------ inside the buildings
  const svg = (id, defs, body, label) => `<svg viewBox="0 0 720 470" role="img" aria-label="${label}"><defs>${defs}</defs>${body}</svg>`
  const wrap = (s, n) => { const out = ['']; for (const w of String(s).split(/\s+/)) { const l = out[out.length - 1]; if ((l + ' ' + w).trim().length > n) out.push(w.slice(0, n)); else out[out.length - 1] = (l + ' ' + w).trim() } return out }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  const seal = (x, y, r, c = C.cyan, ink = C.ink) => `<g transform="translate(${x} ${y})"><path d="${Array.from({ length: 24 }, (_, i) => { const a = i / 24 * Math.PI * 2, q = i % 2 ? r : r * .9; return `${i ? 'L' : 'M'}${(q * Math.cos(a)).toFixed(1)} ${(q * Math.sin(a)).toFixed(1)}` }).join('')}z" fill="${c}"/><circle r="${r * .7}" fill="none" stroke="${ink}" stroke-width="2" opacity=".5"/><path d="M0-${r * .42}l${r * .36} ${r * .13}v${r * .3}q0 ${r * .3}-${r * .36} ${r * .44}q-${r * .36}-${r * .14}-${r * .36}-${r * .44}v-${r * .3}z" fill="${ink}"/></g>`

  // The concert hall door. fields: [{label, value, show}], open: true | false
  function concert({ fields, open, forged }) {
    const bulbs = (x, y, n, dx, dy) => Array.from({ length: n }, (_, i) => `<circle cx="${x + dx * i}" cy="${y + dy * i}" r="4.6" fill="${open ? '#fff0c9' : '#8f7f63'}"/>`).join('')
    return svg('concert', grad('cw', [[0, '#2a1b47'], [1, '#170f2a']]) + grad('cl', [[0, '#ffe2a6'], [1, '#ff9d7a']]) + grad('spill', [[0, '#ffd08a', .55], [1, '#ffd08a', 0]]), `
      <rect width="720" height="470" fill="url(#cw)"/><g stroke="#3b2862" stroke-width="2">${[60, 120, 180, 240, 300, 360].map((y, i) => `<path d="M0 ${y}h720"/>${Array.from({ length: 8 }, (_, k) => `<path d="M${k * 100 + (i % 2) * 50} ${y}v60"/>`).join('')}`).join('')}</g>
      <rect y="400" width="720" height="70" fill="#0d0a18"/><path d="M0 400h720v6H0z" fill="#3b2862"/>
      <path d="M404 60h252v62H404z" fill="#0d0718"/>${T(530, 101, 'Over 18 only', 31, { f: open ? '#fff0c9' : '#cdbb95', w: 700 })}${bulbs(410, 53, 15, 17.2, 0)}${bulbs(410, 129, 15, 17.2, 0)}
      <path d="M440 400V172h180v228z" fill="#0d0718"/>${open
        ? `<path d="M452 400V184h156v216z" fill="url(#cl)"/><g fill="#7a2e55"><path d="M452 330q40-22 78 0t78 0v70H452z" opacity=".55"/><circle cx="486" cy="328" r="10"/><circle cx="520" cy="334" r="10"/><circle cx="556" cy="326" r="10"/><circle cx="588" cy="334" r="10"/></g><path d="M500 262h60v4h-60zM506 266h6v50h-6zM548 266h6v50h-6z" fill="#7a2e55" opacity=".7"/><path d="M452 184l-46 20v216l46-20zM608 184l46 20v216l-46-20z" fill="#8a3a5c"/><path d="M452 400h156l70 70H382z" fill="url(#spill)"/>`
        : `<path d="M452 400V184h77v216zM531 400V184h77v216z" fill="#6b2a48"/><path d="M464 200h53v84h-53zM543 200h53v84h-53zM464 300h53v84h-53zM543 300h53v84h-53z" fill="#54203a"/><circle cx="520" cy="296" r="5" fill="#ffd08a"/><circle cx="540" cy="296" r="5" fill="#ffd08a"/><path d="M430 352q100 44 200 0" stroke="${C.no}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M428 344h6v60h-6zM627 344h6v60h-6z" fill="#d9c08f"/>`}
      ${person(664, 440, { h: 236, top: '#101a2b', legs: '#0b1220', skin: C.skin[1], style: 0, hair: '#14100f', flip: -1, arm: open ? 'out' : 'hold', extra: `<path d="M-6-116h12l-6 22z" fill="#e8eef6"/>` })}
      ${person(372, 446, { h: 214, top: '#ff8a6b', legs: '#22385a', skin: C.skin[2], style: 1, hair: '#3a1f14', arm: 'out' })}
      <g transform="translate(34 74)"><path d="M10 14h262v300H10z" fill="#000" opacity=".3"/><rect width="262" height="300" rx="16" fill="${forged ? '#fbe3df' : '#eef6fd'}"/><path d="M0 16q0-16 16-16h230q16 0 16 16v38H0z" fill="${forged ? C.no : C.blue}"/>${T(20, 35, 'What the door sees', 20, { a: 'start', f: '#fff', w: 700 })}
        ${fields.map((f, i) => { const y = 72 + i * 44; return f.show ? `${T(20, y + 12, f.label, 14, { a: 'start', f: '#41607c', w: 500 })}${T(20, y + 32, esc(f.value), 19, { a: 'start', f: '#0b1a2a', w: 700 })}` : `<rect x="20" y="${y + 2}" width="222" height="31" rx="5" fill="#c6d8e8"/><g fill="#9fb9cf">${Array.from({ length: 9 }, (_, k) => `<path d="M${26 + k * 24} ${y + 33}l12-31h7l-12 31z"/>`).join('')}</g>` }).join('')}
        ${open ? seal(236, 292, 34, C.cyan) : ''}</g>`, open ? 'The doors are open and the visitor can go in' : 'The doors are closed and roped off')
  }

  // The post office. letter: text, reader: 'friend' | 'clerk', opened: text or null, cipher: string
  function post({ letter, reader, opened, cipher }) {
    const ok = opened !== null, lines = wrap(ok ? opened : cipher, ok ? 22 : 21).slice(0, 5)
    return svg('post', grad('pw', [[0, '#224a68'], [1, '#14304a']]) + grad('pp', [[0, '#ffffff'], [1, '#dfeaf5']]), `
      <rect width="720" height="470" fill="url(#pw)"/>
      <g transform="translate(20 26)">${Array.from({ length: 40 }, (_, i) => { const x = (i % 10) * 69, y = Math.floor(i / 10) * 58; return `<rect x="${x}" y="${y}" width="62" height="50" fill="#0f2437"/><path d="M${x} ${y + 44}h62v6h-62z" fill="#3a6b8f"/>${pick(i, 5) > 1 ? `<path d="M${x + 7} ${y + 44}v-${18 + pick(i, 4) * 5}h${20 + pick(i, 3) * 8}v${18 + pick(i, 4) * 5}z" fill="${['#8fb6d2', '#d8e6f2', '#5f96bf', '#ffb489'][pick(i, 4)]}"/>` : ''}` }).join('')}</g>
      <rect y="360" width="720" height="110" fill="#6b4334"/><path d="M0 352h720v16H0z" fill="#8f5d46"/><path d="M0 368h720v5H0z" fill="#000" opacity=".22"/>
      ${person(118, 452, { h: 300, top: '#274b8f', legs: '#13233f', skin: C.skin[0], style: 3, hair: '#17305f', arm: reader === 'clerk' ? 'hold' : 'down', extra: `<path d="M-11-147h22v3.4h-22z" fill="${C.cyan}"/>` })}
      ${person(620, 462, { h: 306, top: '#2fae9a', legs: '#1d3346', skin: C.skin[3], style: 2, hair: '#160f0c', flip: -1, arm: reader === 'friend' ? 'hold' : 'down' })}
      <path d="M0 360h232v110H0z" fill="#6b4334"/><path d="M0 352h236v16H0z" fill="#8f5d46"/>
      <g transform="translate(${reader === 'friend' ? 224 : 196} 70)">
        <path d="M14 190h300v178H14z" fill="#000" opacity=".28"/><path d="M0 176l150-108l150 108v180H0z" fill="#c3d6e6"/>
        <g class="${ok ? 'rise' : ''}"><path d="M20 ${ok ? 6 : 26}h260v230H20z" fill="${ok ? 'url(#pp)' : '#16293b'}"/>${lines.map((l, i) => T(38, (ok ? 48 : 66) + i * 29, esc(l), ok ? 20 : 17, { a: 'start', f: ok ? '#0b1a2a' : '#7fd9ef', w: ok ? 600 : 400, x: ok ? '' : 'font-family="JetBrains Mono, monospace"' })).join('')}</g>
        <path d="M0 176v180h300V176L150 284z" fill="#eaf3fb"/><path d="M0 356l122-94M300 356L178 262" stroke="#b9cfe0" stroke-width="3"/><path d="M0 176L150 284L300 176" fill="none" stroke="#b9cfe0" stroke-width="3"/>
        ${ok ? '' : seal(150, 268, 38, '#e2574c', '#7c1c16')}
        ${ok ? `<g transform="translate(150 316)"><circle cx="-26" r="12" fill="none" stroke="${C.blue}" stroke-width="6"/><path d="M-14 0h44v11M20 0v9" fill="none" stroke="${C.blue}" stroke-width="6"/></g>` : ''}
      </g>`, ok ? 'The letter is open and readable' : 'The letter is still sealed and shows only scrambled text')
  }

  // The workshop. scopes: list, task: {label}, result: 'ok' | 'no', minutes, live
  function robot({ scopes, task, result, minutes, live, cancelled }) {
    const good = result === 'ok', a = minutes / 60 * Math.PI * 2 - Math.PI / 2, col = live ? C.cyan : '#6b7f90'
    return svg('robot', grad('rw', [[0, '#1e5266'], [1, '#103041']]) + grad('rf', [[0, '#17394a'], [1, '#0b1d28']]), `
      <rect width="720" height="470" fill="url(#rw)"/><g fill="#8fdcf0" opacity=".2"><path d="M30 34h130v96H30zM180 34h130v96H180z"/></g><path d="M92 34h6v96h-6zM242 34h6v96h-6zM30 80h130v5H30zM180 80h130v5H180z" fill="#103041"/>
      <rect y="384" width="720" height="86" fill="url(#rf)"/><path d="M0 384h720v5H0z" fill="#2f7690"/>
      <g fill="none" stroke="#2f7690" stroke-width="5"><path d="M330 26v36M330 62h70"/></g><g transform="translate(26 164)"><path d="M0 0h118v9H0z" fill="#2f7690"/><path d="M12 0v-28h12v28zM32 0v-40h9v40zM50 0v-22h22v22zM84 0v-34h14v34z" fill="#ffb489"/><path d="M50-22h22v7H50z" fill="#000" opacity=".2"/></g>
      <g transform="translate(400 72)"><circle r="46" fill="#0b1d28"/><circle r="40" fill="#eaf5fb"/>${Array.from({ length: 12 }, (_, i) => `<path d="M0-37v7" transform="rotate(${i * 30})" stroke="#103041" stroke-width="3"/>`).join('')}<path d="M0 0L0-40A40 40 0 0 1 ${(40 * Math.cos(-Math.PI / 2 + Math.PI / 2)).toFixed(1)} 0z" fill="${C.cyan}" opacity=".35"/><path d="M0 0L${(31 * Math.cos(a)).toFixed(1)} ${(31 * Math.sin(a)).toFixed(1)}" stroke="#c8453d" stroke-width="5" stroke-linecap="round"/><circle r="5" fill="#103041"/></g>
      <ellipse cx="216" cy="432" rx="118" ry="16" fill="#000" opacity=".35"/>
      <g transform="translate(216 0)"><path d="M-46 366h32v62h-32zM14 366h32v62H14z" fill="#33586e"/><path d="M-56 418h50v14h-50zM6 418h50v14H6z" fill="#1b3444"/>
        <path d="M-80 226h160q12 0 12 12v122q0 14-14 14H-78q-14 0-14-14V238q0-12 12-12z" fill="#e8f0f6"/><path d="M40 226h40q12 0 12 12v122q0 14-14 14H40z" fill="#000" opacity=".1"/>
        <path d="M-92 250q-46 8-44 74" fill="none" stroke="#9db9c9" stroke-width="22" stroke-linecap="round"/><circle cx="-136" cy="332" r="17" fill="#33586e"/>
        <path d="M92 252q50 4 ${good ? '76 -22' : '66 36'}" fill="none" stroke="#9db9c9" stroke-width="22" stroke-linecap="round"/><circle cx="${good ? 172 : 160}" cy="${good ? 226 : 292}" r="17" fill="#33586e"/>
        <path d="M-14 204h28v24h-28z" fill="#33586e"/><rect x="-74" y="112" width="148" height="98" rx="22" fill="#e8f0f6"/><path d="M40 112h12q22 0 22 22v54q0 22-22 22H40z" fill="#000" opacity=".1"/><rect x="-58" y="130" width="116" height="60" rx="14" fill="#0b1d28"/>
        ${good ? `<circle cx="-26" cy="154" r="10" fill="${C.cyan}"/><circle cx="26" cy="154" r="10" fill="${C.cyan}"/><path d="M-16 173q16 11 32 0" fill="none" stroke="${C.cyan}" stroke-width="5" stroke-linecap="round"/>` : `<path d="M-36 152h20M16 152h20" stroke="${C.no}" stroke-width="7" stroke-linecap="round"/><path d="M-14 178q14-9 28 0" fill="none" stroke="${C.no}" stroke-width="5" stroke-linecap="round"/>`}
        <path d="M0 112V88" stroke="#9db9c9" stroke-width="6"/><circle cy="82" r="9" fill="${good ? C.cyan : C.no}"/>
        <path d="M-30 226L-8 262M30 226L8 262" stroke="${col}" stroke-width="5"/>
        <g opacity="${live ? 1 : .75}"><rect x="-72" y="258" width="144" height="${50 + Math.max(1, scopes.length) * 20}" rx="8" fill="#0b1d28" stroke="${col}" stroke-width="4"/>${T(0, 283, cancelled ? 'Cancelled' : live ? `${15 - minutes} min left` : 'Expired', 17, { f: live ? '#fff' : C.no, w: 700 })}${(scopes.length ? scopes : ['nothing']).map((x, i) => T(0, 305 + i * 20, x, 14.5, { f: '#bfe9f5', w: 500 })).join('')}</g></g>
      <g transform="translate(452 156)"><path d="M0 0h236v228H0z" fill="#0b1d28"/><path d="M12 12h212v216H12z" fill="${good ? '#ffe2a6' : '#23495c'}"/>${good ? `<path d="M34 176h168v10H34zM50 186h10v42H50zM176 186h10v42h-10z" fill="#b9764c"/><g transform="translate(118 140) scale(1.5)" class="icon">${ICON[task.icon]}</g>` : `<path d="M12 60h212M12 108h212M12 156h212M12 204h212" stroke="#1a3848" stroke-width="7"/><g transform="translate(118 122)"><path d="M-22-6v-14a22 22 0 0 1 44 0v14" fill="none" stroke="${C.no}" stroke-width="10"/><rect x="-34" y="-8" width="68" height="54" rx="8" fill="${C.no}"/><circle cy="14" r="7" fill="#3b0e09"/><path d="M-3 16h6v16h-6z" fill="#3b0e09"/></g>`}
        <path d="M-10-46h256v44H-10z" fill="${good ? C.cyan : C.no}"/>${T(118, -17, task.label, 21, { f: C.ink, w: 700 })}</g>`, good ? `The robot may ${task.label.toLowerCase()}` : `The robot is refused: ${task.label.toLowerCase()}`)
  }

  // The coffee shop. label: [{k, v}], ok: signature holds
  function cafe({ lines, ok }) {
    return svg('cafe', grad('kw', [[0, '#7a3b46'], [1, '#4c222b']]) + grad('ks', [[0, '#2f6d8c'], [1, '#ffb489']]) + grad('kb', [[0, '#c98a5b'], [.5, '#e2a876'], [1, '#a8683d']], 'x1="0" y1="0" x2="1" y2="0"'), `
      <rect width="720" height="470" fill="url(#kw)"/>
      <path d="M26 40h270v216H26z" fill="#2b1218"/><path d="M36 50h250v196H36z" fill="url(#ks)"/><circle cx="216" cy="132" r="26" fill="#fff0c9"/><path d="M36 190l60-62l52 52l44-36l94 76v26H36z" fill="#1f5a52"/><path d="M36 214q64-34 126-8t124-6v46H36z" fill="#2c7a5f"/><g stroke="#1f5a52" stroke-width="4">${Array.from({ length: 9 }, (_, i) => `<path d="M${46 + i * 28} 246q4-14 0-24"/>`).join('')}</g><g fill="#c8453d">${Array.from({ length: 14 }, (_, i) => `<circle cx="${50 + i * 17}" cy="${224 + pick(i, 3) * 6}" r="3.4"/>`).join('')}</g><path d="M158 50h6v196h-6z" fill="#2b1218"/>
      <rect y="372" width="720" height="98" fill="#2b1218"/><path d="M0 362h720v16H0z" fill="#d99a6c"/>
      <g transform="translate(66 292)"><path d="M0 0h96v36q0 36-48 36T0 36z" fill="#ffe9d6"/><path d="M60 0h36v36q0 26-26 34z" fill="#000" opacity=".1"/><path d="M96 10q30-2 24 24t-30 18" fill="none" stroke="#ffe9d6" stroke-width="10"/><ellipse cx="48" cy="3" rx="46" ry="7" fill="#5b2f1e"/><path class="steam" d="M30-14q-14-18 0-36t0-34M62-14q-14-18 0-36t0-34" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".45"/></g>
      <ellipse cx="350" cy="366" rx="96" ry="10" fill="#000" opacity=".3"/><path d="M268 366V126q0-16 14-20l12-46h112l12 46q14 4 14 20v240z" fill="url(#kb)"/><path d="M290 60h120l-6-22H296z" fill="#8c5531"/><path d="M282 106h136" stroke="#8c5531" stroke-width="4"/>
      <path d="M286 146h128v104H286z" fill="#2b1218"/>${T(350, 184, 'Lot 0417', 25, { f: '#ffe9d6', w: 700 })}<g transform="translate(350 218)" fill="#e2a876"><ellipse rx="13" ry="19" transform="rotate(28)"/><path d="M-8-14q14 12 16 28" stroke="#2b1218" stroke-width="3.4" fill="none"/></g>
      <path d="M414 120q34-6 44 24" stroke="#ffe9d6" stroke-width="3" fill="none"/>
      <g transform="translate(446 92) rotate(3)"><path d="M8 40L40 8h206v268H8z" fill="#000" opacity=".28"/><path d="M0 32L32 0h206v268H0z" fill="${ok ? '#eef6fd' : '#fbe3df'}"/><circle cx="34" cy="32" r="9" fill="#4c222b"/>${T(58, 38, 'Signed by the farm', 17, { a: 'start', f: '#41607c' })}
        ${lines.map((l, i) => T(20, 84 + i * 52, l.k, 15, { a: 'start', f: '#41607c', w: 500 }) + T(20, 108 + i * 52, esc(l.v), 21, { a: 'start', f: l.bad ? '#b3261c' : '#0b1a2a', w: 700 })).join('')}
        ${ok ? seal(212, 246, 38) : `<g opacity=".95">${seal(212, 246, 38, C.no, '#3b0e09')}<path d="M186 208l22 34l-14 8l34 40" fill="none" stroke="#fbe3df" stroke-width="7"/></g>`}</g>`, ok ? 'The label seal is intact' : 'The label seal is cracked')
  }

  // The share office: five gates on a pier. at: 0-4 = refused there, 5 = through
  function shares({ gates, at, name, look }) {
    const X = i => 118 + i * 112
    return svg('shares', grad('sw', [[0, '#123350'], [.55, '#2f6d8c'], [.86, '#ffb489']]) + grad('ss', [[0, '#2a6680'], [1, '#0a1826']]), `
      <rect width="720" height="470" fill="url(#sw)"/><g opacity=".8">${stars(720, 110, 22)}</g><path d="M0 306q90-40 200-16t200-18t320 10v60H0z" fill="#1c4a66"/><rect y="330" width="720" height="140" fill="url(#ss)"/>
      <path d="M0 376h720v26H0z" fill="#8f5d46"/><path d="M0 376h720v6H0z" fill="#c08a68"/><path d="M0 402h720v7H0z" fill="#3a2119"/>${Array.from({ length: 9 }, (_, i) => `<path d="M${24 + i * 84} 409h12v61h-12z" fill="#3a2119"/>`).join('')}
      ${gates.map((g, i) => { const x = X(i), s = i < at ? 'ok' : i === at ? 'no' : 'wait', c = s === 'ok' ? C.cyan : s === 'no' ? C.no : '#5f8199'; return `<g transform="translate(${x} 0)"><path d="M-34 376V214q34-40 68 0v162h-12V222q-22-24-44 0v154z" fill="#0f2437"/><path d="M-4 192h8v16h-8z" fill="#0f2437"/><circle cy="180" r="${s === 'wait' ? 0 : 24}" fill="${c}" opacity=".26"/><circle cy="180" r="13" fill="${c}"/><rect x="-50" y="122" width="100" height="34" rx="4" fill="${s === 'wait' ? '#17384f' : c}"/>${T(0, 146, g, 18, { f: s === 'wait' ? '#a8c4d8' : C.ink, w: 700 })}${s === 'ok' ? '<path d="M-22 300l-18-60" stroke="#ffd08a" stroke-width="7" stroke-linecap="round"/>' : `<path d="M-22 304h44" stroke="${s === 'no' ? C.no : '#ffd08a'}" stroke-width="8" stroke-linecap="round"/>`}</g>` }).join('')}
      <g transform="translate(690 0)"><path d="M-36 376V60h80v316z" fill="#1d4263"/>${Array.from({ length: 24 }, (_, i) => `<rect x="${-26 + (i % 3) * 20}" y="${78 + Math.floor(i / 3) * 28}" width="11" height="16" fill="${at === 5 || pick(i, 4) === 0 ? C.warm : '#2c5a7d'}"/>`).join('')}<path d="M-14 376v-48h50v48z" fill="${C.warm}"/></g>
      <g class="walker" style="--x:${at >= 5 ? 628 : X(at) - 56}px">${person(0, 378, { h: 128, arm: at >= 5 ? 'up' : 'down', ...look })}</g>
      <g transform="translate(20 22)"><rect width="250" height="66" rx="6" fill="#0b1624" opacity=".82"/>${T(16, 28, esc(name), 21, { a: 'start', w: 700, f: '#fff' })}${T(16, 52, at >= 5 ? 'Has bought 10 shares' : `Stopped at ${gates[at].toLowerCase()}`, 17, { a: 'start', f: at >= 5 ? C.cyan : C.no })}</g>`, at >= 5 ? `${esc(name)} has passed all five gates` : `${esc(name)} is stopped at gate ${at + 1}`)
  }

  // The lighthouse. on: array of booleans, need: threshold
  function light({ on, need }) {
    const n = on.filter(Boolean).length, lit = n >= need
    return svg('light', grad('lw', [[0, '#0a1420'], [.5, '#123350'], [.78, '#2f6d8c'], [.9, '#ffb489']]) + grad('lsea', [[0, '#2a6680'], [1, '#071320']]) + grad('lb', [[0, '#fff4cf', .85], [1, '#fff4cf', 0]], 'x1="0" y1="0" x2="1" y2="0"'), `
      <rect width="720" height="470" fill="url(#lw)"/>${stars(720, 170, 46)}<path d="M0 300q120-30 240-10t260-14t220 8v40H0z" fill="#12324a"/><rect y="306" width="720" height="164" fill="url(#lsea)"/>
      ${lit ? '<path class="beam" d="M160 108L720 4V236z" fill="url(#lb)"/>' : ''}
      <path d="M20 372q20-62 88-68t120 16q46 16 62 52z" fill="#0b1c2b"/><path d="M122 308L140 134h40l18 174z" fill="#e9f2fb"/><path d="M162 134h18l18 174h-36z" fill="#9db9d2"/>${[0, 1].map(i => `<path d="M${134.6 - i * 6.6} ${186 + i * 64}h${51 + i * 13}l3.6 34h-${58 + i * 13}z" fill="${C.blue}"/>`).join('')}
      <path d="M130 134h60v-8h-60z" fill="#13293c"/><path d="M140 126V94h40v32z" fill="${lit ? '#fff3cf' : '#274459'}"/><path d="M134 94l26-28l26 28z" fill="#c8453d"/>${lit ? `<circle cx="160" cy="110" r="42" fill="#fff4cf" opacity=".22"/>` : ''}<path d="M150 308v-30q10-10 20 0v30z" fill="${C.warm}"/>
      ${on.map((v, i) => { const x = 292 + (i % 5) * 92 + (i > 4 ? 42 : 0), y = i > 4 ? 432 : 366; return `<g transform="translate(${x} ${y})"><ellipse cy="13" rx="34" ry="7" fill="#04090f" opacity=".5"/><path d="M-34 0h68l-12 16h-46z" fill="${v ? '#e9f2fb' : '#3b5568'}"/><path d="M-34 0h68l-3 5h-62z" fill="${v ? C.blue : '#2b4152'}"/><path d="M-2 0v-42h4V0z" fill="#0b1c2b"/>${v ? `<circle cy="-46" r="20" fill="${C.cyan}" opacity=".28"/>` : ''}<circle cy="-46" r="8" fill="${v ? '#d6f8ff' : '#30485c'}"/>${v ? '<path d="M4-36l20 11l-20 9z" fill="#ffb489"/>' : ''}</g>` }).join('')}
      <g transform="translate(470 26)"><rect width="226" height="72" rx="6" fill="#0b1624" opacity=".82"/>${T(16, 48, n, 44, { a: 'start', w: 700, f: lit ? C.cyan : C.no })}${T(76, 31, `of ${on.length} have signed`, 17, { a: 'start' })}${T(76, 54, `${need} are needed`, 17, { a: 'start' })}</g>`, lit ? 'Enough boats are lit and the lighthouse is on' : 'Too few boats are lit and the lighthouse is dark')
  }
  root.Art = { concert, post, robot, cafe, shares, light, wrap, C, T, grad, stars, person, lamp, win, ICON, town, pick }
})(globalThis)
