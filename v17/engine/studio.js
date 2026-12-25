/* Gruha rug studio: the panel around place.js. Start screen (upload, phone hand-off, saved rooms), catalogue with
 * colours / sizes / filters / favourites, what is in the room, recent rugs, share and downloads.
 * Rooms and designs are kept in this browser only (IndexedDB). A photo leaves a device in one case: the shopper sends
 * it from their phone to their own laptop, and then it is encrypted on the phone first. */
import { preload, readRoom, loadImage, makeTexture, lensFromExif, mount } from './place.js'
export { preload, lensFromExif }

const ic = (d, s) => '<svg viewBox="0 0 24 24" width="' + (s || 18) + '" height="' + (s || 18) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'
const I = {
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', filter: '<path d="M4 7h16M7 12h10M10 17h4"/>', list: '<path d="M4 6h16M4 12h16M4 18h16"/>', grid: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
  heart: '<path d="M12 20s-7-4.500-9-9c-1.300-3.500 1-6.500 4-6.500 2.200 0 3.800 1.200 5 3 1.200-1.800 2.800-3 5-3 3 0 5.300 3 4 6.500-2 4.500-9 9-9 9z"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', share: '<path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/>', more: '<path d="M12 5v.01M12 12v.01M12 19v.01"/>', up: '<path d="M12 16V5M7 9l5-5 5 5M4 16v3h16v-3"/>', copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V4h11v1"/>', chat: '<path d="M4 5h16v11H9l-5 4z"/>', mail: '<path d="M3 6h18v12H3zM3 7l9 7 9-7"/>', img: '<path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4"/>', card: '<path d="M3 5h18v14H3zM7 9h4v6H7zM14 10h4M14 14h4"/>', doc: '<path d="M6 3h8l4 4v14H6zM9 12h6M9 16h6"/>',
}
const CSS = `
.s-app{font-size:14px;color:#1f2d2b;line-height:1.4}.s-app button,.s-start button,.s-app a{font-family:inherit}
.s-b{all:unset;cursor:pointer;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:38px;padding:0 13px;border-radius:10px;border:1px solid #d8dedc;background:#fff;color:#1f2d2b;font-size:13px;font-weight:600;white-space:nowrap}.s-b:hover{background:#f3f6f5}.s-b.d{background:#1f2d2b;color:#fff;border-color:#1f2d2b}.s-b.d:hover{background:#2a3d3a}
.s-l{all:unset;cursor:pointer;color:#1f2d2b;font-size:12.5px;font-weight:600;text-decoration:underline;text-underline-offset:2px}
.s-app :is(button,a,input,select):focus-visible,.s-start :is(button,a):focus-visible{outline:2px solid #b08642;outline-offset:2px}
.p-side{display:block}.s-tabs{display:flex;border-bottom:1px solid #e4e9e7;margin-top:12px}.s-tabs button{all:unset;cursor:pointer;flex:1;box-sizing:border-box;text-align:center;padding:11px 4px;font-size:13.5px;font-weight:600;color:#6b7572;border-bottom:2px solid transparent;margin-bottom:-1px}.s-tabs button.on{color:#1f2d2b;border-color:#1f2d2b}.s-tabs b{display:inline-block;min-width:18px;padding:0 5px;box-sizing:border-box;border-radius:9px;background:#1f2d2b;color:#fff;font-size:11px;line-height:18px;margin-left:5px}
.s-scroll{padding:12px 2px}.s-find{display:flex;gap:8px;margin-bottom:12px}.s-find input{flex:1;min-width:0;box-sizing:border-box;height:38px;border:1px solid #d8dedc;border-radius:10px;padding:0 12px;font-size:16px;font-family:inherit;color:#1f2d2b;background:#fff}.s-find .s-b{padding:0 11px}
.s-card{position:relative;display:flex;gap:12px;border:1px solid #e1e6e4;border-radius:12px;padding:10px;margin-bottom:10px;background:#fff}.s-card.on{border-color:#1f2d2b}.s-pic{all:unset;cursor:pointer;position:relative;flex:0 0 74px;height:104px;border-radius:8px;background:#f3f3f0;overflow:hidden;display:flex;align-items:center;justify-content:center}.s-pic img{max-width:100%;max-height:100%;display:block}
.s-tx{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:3px}.s-tx b{font-size:14px}.s-tx span{font-size:12.5px;color:#6b7572}.s-row{display:flex;gap:8px;margin-top:auto;width:100%;align-items:center}.s-row .s-b{min-height:34px;flex:1}
.s-hrt{all:unset;cursor:pointer;position:absolute;top:6px;right:6px;width:30px;height:30px;border-radius:50%;background:rgba(255,255,255,.92);color:#8a938f;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,.18)}.s-hrt.on{color:#b4231b}.s-hrt.on svg{fill:currentColor}
.s-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:9px}.s-grid .s-card{flex-direction:column;padding:7px;margin:0;gap:6px}.s-grid .s-pic{flex:none;width:100%;height:118px}.s-grid.two{grid-template-columns:1fr 1fr}.s-grid.two .s-pic{height:140px}.s-grid .s-tx b{font-size:12.5px;line-height:1.3}
.s-h{font-size:13px;font-weight:700;margin:16px 0 8px}.s-sw{display:flex;gap:8px;flex-wrap:wrap}.s-sw button{all:unset;cursor:pointer;box-sizing:border-box;width:44px;height:58px;border:2px solid #e1e6e4;border-radius:8px;padding:2px;display:flex;align-items:center;justify-content:center}.s-sw button.on{border-color:#1f2d2b}.s-sw img{max-width:100%;max-height:100%;border-radius:4px}
.s-top{display:flex;gap:14px;margin:12px 0}.s-top .s-pic{flex:0 0 104px;height:150px;cursor:default}.s-dl{display:block;width:100%;text-align:center}
.s-chk{display:flex;align-items:center;gap:10px;padding:9px 2px;font-size:13.5px;cursor:pointer}.s-chk input{width:18px;height:18px;accent-color:#1f2d2b;margin:0 0 0 auto}.s-chk i{width:16px;height:16px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(0,0,0,.15)}.s-chk small{color:#6b7572;font-size:12px}
.s-foot{border-top:1px solid #e4e9e7;padding-top:4px}.s-foot .g-quote{margin-top:8px}.s-foot .g-actions{margin-top:10px}.s-empty{color:#6b7572;font-size:13px;padding:16px 4px}
.s-menu{position:absolute;z-index:9;background:#fff;border-radius:13px;box-shadow:0 10px 34px rgba(0,0,0,.28);padding:12px;box-sizing:border-box;width:262px;line-height:1.4;font-size:13.5px;color:#1f2d2b;text-align:left}.s-menu h5{margin:2px 4px 6px;font-size:12px;font-weight:600;color:#6b7572}.s-mi{all:unset;cursor:pointer;box-sizing:border-box;display:flex;align-items:center;gap:10px;width:100%;min-height:38px;padding:0 6px;border-radius:8px;font-weight:600;font-size:13.5px}.s-mi:hover{background:#f0f3f2}.s-mi.r{color:#b4231b}.s-ics{display:flex;justify-content:space-between;border-bottom:1px solid #e9eeec;padding-bottom:10px;margin-bottom:10px}.s-ics button{all:unset;cursor:pointer;width:58px;text-align:center;font-size:11.5px;font-weight:600}.s-ics button i{display:flex;width:40px;height:40px;margin:0 auto 4px;border:1px solid #d8dedc;border-radius:50%;align-items:center;justify-content:center}.s-ics button:hover i{background:#f0f3f2}
.s-say{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);z-index:12;background:#1f2d2b;color:#fff;border-radius:10px;padding:10px 15px;font-size:13px;font-weight:600;box-shadow:0 6px 20px rgba(0,0,0,.3);max-width:86%;box-sizing:border-box}
.s-mod{position:fixed;inset:0;z-index:20;background:rgba(17,20,19,.5);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}.s-mod>div{background:#fff;border-radius:16px;width:100%;max-width:600px;max-height:88vh;overflow:auto;padding:18px;box-sizing:border-box}.s-mod h4{margin:0;font-size:17px;display:flex;justify-content:space-between;align-items:center}.s-mod table{width:100%;border-collapse:collapse;font-size:13.5px;margin:8px 0 16px}.s-mod td{padding:8px 2px;border-bottom:1px solid #eef1f0;vertical-align:top}.s-mod td:first-child{color:#6b7572;width:36%}
.s-start{display:grid;gap:16px}.s-add{min-width:0}.s-add h4,.s-mine h4{margin:0 0 10px;font-size:15px}.s-add .g-drop.over{border-color:#1f2d2b;background:#eef3f1}.s-qr{border:1px solid #e1e6e4;border-radius:12px;padding:14px;text-align:center;margin-top:10px;font-size:12.5px;color:#4a5351;line-height:1.45}.s-qr svg{width:124px;height:124px;display:block;margin:0 auto 8px}.s-qr b{display:block;color:#1f2d2b;font-size:14px}
.s-add .g-prev{width:auto;max-width:100%;max-height:min(44vh,420px);margin-left:auto;margin-right:auto}.s-add.shared{display:flex;flex-direction:column;align-items:flex-start}.s-add.shared>*{max-width:100%}.s-add.shared .g-drop,.s-add.shared .s-qr{order:5;align-self:stretch;margin-top:12px}.s-mine{min-width:0}.s-rooms{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.s-rm{position:relative;border:1px solid #d8dedc;border-radius:12px;background:#fff}.s-rm>button:first-child{all:unset;cursor:pointer;display:block;width:100%}.s-rm img{width:100%;aspect-ratio:3/2;object-fit:cover;display:block;border-radius:11px 11px 0 0;background:#eee}.s-rm div.c{display:flex;align-items:center;justify-content:space-between;padding:3px 4px 3px 10px;font-size:12px;color:#4a5351}.s-dot{all:unset;cursor:pointer;width:32px;height:32px;display:flex;align-items:center;justify-content:center;border-radius:8px}.s-dot:hover{background:#f0f3f2}
@media(max-width:899px){.s-app.wideroom .p-stage{position:sticky;top:0;z-index:6;background:#fff;padding:8px 0 4px;margin:0 -4px}.s-app .p-tools{justify-content:space-between;gap:0}.s-app .p-tools button{flex-direction:column;gap:2px;font-size:11px;padding:4px 5px;min-height:44px}}
@media(min-width:900px){.s-app{display:grid;grid-template-columns:340px minmax(0,1fr);gap:22px;height:calc(94vh - 118px);min-height:440px}.s-app .p-stage{grid-column:2;grid-row:1;min-width:0;align-self:center}.s-app .p-side{grid-column:1;grid-row:1;display:flex;flex-direction:column;min-height:0}.s-app .s-scroll{flex:1;min-height:0;overflow:auto;padding-right:8px}.s-tabs{margin-top:0}
.s-start.two{grid-template-columns:320px minmax(0,1fr);gap:26px}.s-start.two .s-rooms{grid-template-columns:repeat(auto-fill,minmax(210px,1fr))}}`

// ------------------------------------------------------------------ rooms kept in this browser
const mem = new Map(); let dbp = null
const db = () => dbp || (dbp = new Promise(ok => { try { const q = indexedDB.open('gruha_rooms', 1); q.onupgradeneeded = () => q.result.createObjectStore('rooms', { keyPath: 'id' }); q.onsuccess = () => ok(q.result); q.onerror = q.onblocked = () => ok(null) } catch (e) { ok(null) } }))
const run = async (mode, f) => { const d = await db(); if (!d) return null; return new Promise(ok => { try { const t = d.transaction('rooms', mode), q = f(t.objectStore('rooms')); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => ok(null) } catch (e) { ok(null) } }) }
const KEEP = 90 * 864e5, MAX = 12
const rooms = {
  async all () { const l = await run('readonly', s => s.getAll()) || [], now = Date.now(), m = new Map([...mem, ...l.map(r => [r.id, r])]); for (const r of [...m.values()]) if (now - r.at > KEEP) { m.delete(r.id); rooms.del(r.id) } const o = [...m.values()].sort((a, b) => b.at - a.at); o.slice(MAX).forEach(r => rooms.del(r.id)); return o.slice(0, MAX) },
  async put (r) { mem.set(r.id, r); await run('readwrite', s => s.put(r)) },
  async del (id) { mem.delete(id); await run('readwrite', s => s.delete(id)) },
}
const uid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16))
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || '[]'); localStorage.setItem(k, JSON.stringify(v)) } catch (e) { return [] } }
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s) }, un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const day = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
const el = (h) => { const d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild }
const put = (n, t) => { n.textContent = t; return n }
const saveAs = (blob, name) => { const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000) }

/* c: what embed.js lends us -- $, show, root, product, sizes, corners, image, catalogUrl, id, money, track, tagCart, prepPhoto, endpoint, key,
 * phoneUrl, qr, desktop, file (input), drop, prev, gen, note, busy, small, fail, onUi */
export function create (c) {
  const $ = c.$, fams = new Map(), texs = new Map()
  let cat = [], page = null, ui = null, room = null, tab = 'catalog', view = 'list', filt = { q: '', fav: false, cat: new Set(), col: new Set(), size: new Set() }, filtering = false, saveT = 0, relay = null, pend = 0
  const slim = s => ({ label: String(s.label || (s.w_cm + ' × ' + s.l_cm + ' cm')), l: Math.max(s.l_cm, s.w_cm) / 100, w: Math.min(s.l_cm, s.w_cm) / 100, price: s.price })
  const priceOf = (p, i) => p.sizes[i].price != null ? p.sizes[i].price : p.price
  const from = p => { const v = p.sizes.map((s, i) => Number(priceOf(p, i))).filter(Boolean); return v.length ? (v.length > 1 ? 'From ' : '') + c.money(Math.min(...v)) : '' }

  const ready = (async () => {
    if (c.catalogUrl) try {
      const j = await (await fetch(c.catalogUrl)).json(), at = u => u ? new URL(u, new URL(c.catalogUrl, location.href)).href : ''
      cat = (j.products || []).filter(p => p && p.id && p.image && (p.sizes || []).some(s => s.l_cm > 0 && s.w_cm > 0)).map(p => ({ id: String(p.id), name: String(p.name), category: p.category || '', color: p.color || '', hex: /^#[0-9a-f]{3,8}$/i.test(p.hex) ? p.hex : '#ccc', image: at(p.image), thumb: at(p.thumb || p.image), url: /^https?:/.test(at(p.url)) ? at(p.url) : '', corners: p.corners, price: p.price, sizes: p.sizes.filter(s => s.l_cm > 0 && s.w_cm > 0).map(slim) }))
    } catch (e) { cat = [] }
    page = cat.find(p => p.id === c.id)
    if (!page) { page = { id: c.id || 'page', name: c.product.name, category: '', color: '', hex: '#ccc', image: new URL(c.image, location.href).href, url: c.product.buy_link || '', corners: c.corners, price: c.product.price_inr, sizes: c.sizes.map(slim) }; cat = [page, ...cat] }
    for (const p of cat) fams.set(p.name, [...(fams.get(p.name) || []), p])
  })()
  const byId = id => cat.find(p => p.id === id)
  const tex = p => { if (!texs.has(p.id)) { const t = loadImage(p.image, true).then(i => makeTexture(i, p.corners && p.corners.length === 4 ? p.corners : null)); t.catch(() => texs.delete(p.id)); texs.set(p.id, t); if (texs.size > 14) texs.delete(texs.keys().next().value) } return texs.get(p.id) }

  // ---------------------------------------------------------------- start screen
  let startEl = null
  function buildStart () {
    const up = $('.g-step-upload'); startEl = el('<div class="s-start"><div class="s-add"><h4>Add your room</h4></div><div class="s-mine" style="display:none"><h4>Your rooms and saved designs</h4><div class="s-rooms"></div></div></div>')
    const st = document.createElement('style'); st.textContent = CSS; c.root.appendChild(st)
    up.insertBefore(startEl, up.firstChild); const add = startEl.querySelector('.s-add')
    ;['.g-drop', '.g-file', '.g-prev', '.g-roomnote', '.g-cta', '.g-keep', '.g-photowarn'].forEach(s => { const n = up.querySelector(s); if (n) add.appendChild(n) })
    up.querySelectorAll('.g-tips').forEach(n => { if (!n.contains(startEl)) n.style.display = 'none' })
    c.drop.innerHTML = c.desktop ? '<b style="color:#1f2d2b">Upload your room photo</b><br><span style="font-size:12.5px">Drag and drop, or click to choose</span>' : '📷 Upload a photo of your room<br><span style="font-size:12px">tap to choose or take a photo</span>'
    ;['dragover', 'dragenter'].forEach(e => c.drop.addEventListener(e, x => { x.preventDefault(); c.drop.classList.add('over') })); c.drop.addEventListener('dragleave', () => c.drop.classList.remove('over'))
    c.drop.addEventListener('drop', x => { x.preventDefault(); c.drop.classList.remove('over'); const f = x.dataTransfer.files[0]; if (f && /^image\//.test(f.type)) photo(f) })
    if (c.desktop && c.endpoint && window.crypto && crypto.subtle) { add.appendChild(el('<div class="s-qr"></div>')); const k = add.querySelector('.g-keep'); if (k) put(k, 'A photo you choose here stays on this device unless you share it.') }
  }
  async function paintRooms () {
    const l = await rooms.all(), mine = startEl.querySelector('.s-mine'), box = startEl.querySelector('.s-rooms'); box.textContent = ''
    mine.style.display = l.length ? '' : 'none'; startEl.classList.toggle('two', !!l.length)
    for (const r of l) {
      const t = el('<div class="s-rm"><button type="button"><img alt=""></button><div class="c"><span></span><button type="button" class="s-dot" aria-label="Options for this room">' + ic(I.more) + '</button></div></div>')
      t.querySelector('img').src = r.pic || r.url; put(t.querySelector('span'), 'Edited ' + day(r.at)); t.firstElementChild.setAttribute('aria-label', 'Open the room edited ' + day(r.at))
      t.firstElementChild.onclick = () => { use(r); place(true) }
      t.querySelector('.s-dot').onclick = e => menu(e.currentTarget, t, m => {
        const pic = async () => (await fetch(r.pic || r.url)).blob()
        item(m, 'up', 'Download', async () => saveAs(await pic(), 'my-room.jpg')); item(m, 'share', 'Share', async () => { c.note('Making your link…'); try { const u = await linkFor(r); if (!c.desktop && navigator.share) { c.note(''); await navigator.share({ url: u }) } else { await navigator.clipboard.writeText(u); c.note('Link copied. Anyone with it can see this room for 30 days.') } } catch (e) { c.note(e && e.name === 'AbortError' ? '' : 'We couldn’t share the link. Please try again.') } })
        const d = item(m, 'bin', 'Delete', () => { if (!d.dataset.s) { d.dataset.s = 1; put(d.querySelector('span'), 'Tap again to delete'); return true } rooms.del(r.id).then(() => { if (room && room.id === r.id) clear(); paintRooms() }) }); d.classList.add('r')
      })
      box.appendChild(t)
    }
    return l
  }
  function use (r) { room = r; c.setRoom(r.shared ? r.pic : r.url); const a = startEl.querySelector('.s-add'); a.classList.toggle('shared', !!r.shared); put(a.querySelector('h4'), r.shared ? 'A room shared with you' : 'Add your room'); put(c.gen, r.shared ? 'Open this design' : 'Place it in my room') }
  function clear () { room = null; c.setRoom(null) }
  function photo (f) {
    const fr = new FileReader(); fr.onload = () => { const lens = lensFromExif(fr.result); c.prepPhoto(f, url => { take(url, lens) }) }; fr.readAsArrayBuffer(f)
  }
  function take (url, lens) { stopRelay(); use({ id: uid(), url, lens, scale: null, items: null, at: Date.now() }); c.note(''); try { c.gen.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) } catch (e) {} }
  async function open () {
    if (!startEl) buildStart(); preload(); await ready; const l = await paintRooms()
    if (c.shared) { const code = c.shared; c.shared = ''; c.note('Opening the shared room…'); let s = null; try { s = await shared(code) } catch (e) {} if (s) { use(s); c.note('Open it to move the rugs or try others. The original stays as it is.'); return } c.note('This shared link has expired or is incomplete. You can still try your own room.') }
    if (!room && l.length) { use(l[0]); c.note('Your last room is ready.') }
    startRelay()
  }

  // ---------------------------------------------------------------- photo from the phone: encrypted there, opened here
  function stopRelay () { if (relay) { clearTimeout(relay.t); relay = null } const b = startEl && startEl.querySelector('.s-qr'); if (b) b.textContent = '' }
  async function startRelay () {
    const box = startEl.querySelector('.s-qr'); if (!box || relay) return
    const me = relay = { id: uid(), t: 0, end: Date.now() + 10 * 60e3 }, raw = crypto.getRandomValues(new Uint8Array(16))
    try {
      const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']), qr = await c.qr(); if (relay !== me) return
      const q = qr(0, 'M'); q.addData(c.phoneUrl + '#' + [me.id, b64(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, ''), encodeURIComponent(c.key)].join('.')); q.make()
      box.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }) + '<b>Upload from your phone</b>Scan with your phone camera. The photo is locked on your phone, and only this screen can open it.'
      me.url = c.phoneUrl
      const tick = async () => {
        if (relay !== me) return
        if (Date.now() > me.end) { relay = null; box.innerHTML = '<b>Upload from your phone</b><button type="button" class="s-b" style="margin-top:8px">Show a new code</button>'; box.querySelector('button').onclick = startRelay; return }
        if (!document.hidden && c.visible()) try {
          const j = await (await fetch(c.endpoint + '?id=' + me.id)).json()
          if (j.data && relay === me) { const d = un64(j.data), o = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.subarray(0, 12) }, key, d.subarray(12)))); if (/^data:image\/(jpeg|png|webp);base64,/.test(o.url)) { take(o.url, Number(o.lens) || null); room.phone = true; c.note('Photo received from your phone.'); return } }
        } catch (e) {}
        me.t = setTimeout(tick, 3000)
      }
      me.t = setTimeout(tick, 4000); if (c.test) me.link = c.test('phone', me.id + '.' + b64(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '') + '.' + encodeURIComponent(c.key))
    } catch (e) { relay = null; box.style.display = 'none' }
  }

  // ---------------------------------------------------------------- placing
  // asSaved: a design opened from its card comes back exactly as it was; otherwise this page's rug goes in
  async function place (asSaved) {
    if (!room) return; if (room.shared) { asSaved = true; use(Object.assign(room, { shared: false })) } const r = room, me = ++pend; stopRelay(); c.busy(true); c.loading(null)
    try {
      await ready; const img = await loadImage(r.url)
      if (!r.read) { const [, g] = await Promise.all([tex(page), readRoom(img, r.lens, c.small, p => c.loading(p))]); if (!g.room.ok) { c.busy(false); clear(); c.show('upload'); c.note('We couldn’t find the floor in this photo. Try one that shows more of the floor and a wall.'); return } r.read = { room: g.room, mask: g.mask } }
      let items = null
      if (r.items && r.items.length) { items = (await Promise.all(r.items.map(async s => { const p = byId(s.pid); try { return p && { ...s, cur: Math.min(s.cur, p.sizes.length - 1), p, tex: await tex(p) } } catch (e) { return null } }))).filter(Boolean) }
      const T = await tex(page); if (me !== pend) return
      c.show('place'); const box = $('.g-place'); box.innerHTML = '<div class="s-app"></div>'; const app = box.firstElementChild; app.classList.toggle('wideroom', img.naturalWidth > img.naturalHeight * 1.15)
      A = { app }; ui = null
      const u = await mount({ el: app, roomUrl: r.url, product: page, tex: T, start: 0, items, room: r.read.room, mask: r.read.mask, scale: r.scale, small: c.small, onChange: changed, onPick: () => { tab = 'detail'; filtering = false }, onScale: v => { r.scale = v; save() }, onMode: on => { A.measuring = on; if (A.scroll) frame() }, onDraw: save })
      ui = u; build(); if (!asSaved && items && items.length && !items.some(s => s.p.id === page.id)) ui.replace(page, T, near(page, items[items.length - 1]))
      tab = 'detail'; const a0 = act(); if (a0) seen(a0.p, a0.size); paint(); c.busy(false); c.onUi(ui); save()
    } catch (e) { if (me === pend) c.fail(e) }
  }
  const near = (p, s) => { const a = s.p.sizes[s.cur].l * s.p.sizes[s.cur].w; let b = [9e9, 0]; p.sizes.forEach((z, i) => { const d = Math.abs(z.l * z.w - a); if (d < b[0]) b = [d, i] }); return b[1] }
  function save () { if (!ui) return; clearTimeout(saveT); saveT = setTimeout(write, 900) }
  async function write () { if (!ui || !room) return; clearTimeout(saveT); const s = ui.snapshot(), cv = ui.scene.cv; room.items = s.items; room.scale = room.scale || null; room.at = Date.now(); room.pic = cv.toDataURL('image/jpeg', .86); await rooms.put(room) }

  // ---------------------------------------------------------------- the panel
  let A = {}
  const act = () => { const l = ui.list(); return l.find(x => x.active) || null }
  function changed () { if (ui && A.scroll) { paint(); save() } }
  function build () {
    const side = A.app.querySelector('.p-side'), main = side.querySelector('.p-main'), m = side.querySelector('.p-m')
    A.tabs = el('<div class="s-tabs" role="tablist"></div>'); A.scroll = el('<div class="s-scroll"></div>'); A.view = el('<div></div>'); A.sim = el('<div></div>'); A.main = main
    A.foot = el('<div class="s-foot"><div class="g-quote"></div><div class="g-actions"><a class="g-buy" target="_blank" rel="noopener">Buy now</a><button class="g-wa" type="button">WhatsApp</button><a class="g-dl" href="#">Download</a></div><div class="g-keep"></div></div>')
    put(A.foot.querySelector('.g-keep'), room.phone ? 'Your room is kept only on this device. Our copy of the phone photo is deleted.' : 'Your photo stays on this device unless you share it.')
    side.prepend(A.tabs, A.scroll); A.scroll.append(A.view, main, A.sim, m); side.append(A.foot)
    A.foot.querySelector('.g-buy').onclick = () => c.track('buy'); A.foot.querySelector('.g-wa').onclick = () => share('wa'); A.foot.querySelector('.g-dl').onclick = e => { e.preventDefault(); ui.toBlob().then(b => saveAs(b, 'gruha-rug-in-my-room.jpg')) }
    const tools = A.app.querySelector('.p-tools'), tool = (k, i, t, f) => { const b = el('<button type="button" class="s-' + k + '" aria-label="' + t + '">' + ic(I[i], 17) + '<span>' + t + '</span></button>'); b.onclick = f; tools.append(b); return b }
    put(A.app.querySelector('.p-scale'), ''); A.app.querySelector('.p-scale').innerHTML = ic('<path d="M3 15L15 3l6 6L9 21zM7 11l2 2M11 7l2 2"/>', 17) + (c.small ? 'Scale' : 'Set room scale'); A.app.querySelector('.p-scale').setAttribute('aria-label', 'Set room scale')
    tool('change', 'home', c.small ? 'Room' : 'Change room', async () => { await write(); ui = null; c.show('upload'); c.note(''); await paintRooms(); startRelay() })
    tool('share', 'share', 'Share', e => shareMenu(e.currentTarget)); tool('more', 'more', 'More', e => menu(e.currentTarget, A.app.querySelector('.p-stage'), m => {
      item(m, 'list', 'Rugs in this room', () => { tab = 'room'; paint() }); item(m, 'grid', ui.outlines() ? 'Hide the rug outline' : 'Show the rug outline', () => { ui.outlines(!ui.outlines()) })
      m.append(el('<p style="margin:8px 6px 2px;font-size:12px;color:#6b7572">Sizes are worked out from your photo. For a closer match, use “Set room scale”. Colours can look different on screens. Your design is saved on this device by itself.</p>'))
    }))
  }
  function frame () { const on = !!A.measuring; A.tabs.style.display = A.foot.style.display = A.view.style.display = A.sim.style.display = on ? 'none' : ''; if (!on) A.main.style.display = tab === 'detail' && act() ? '' : 'none' }
  function paint () {
    const l = ui.list(), a = act(); if (tab === 'detail' && !a) tab = cat.length > 1 ? 'catalog' : 'room'
    A.tabs.textContent = ''; const T = [...(cat.length > 1 ? [['catalog', 'Catalogue']] : [['detail', 'This rug']]), ['room', 'In room'], ['recent', 'Recent']]
    for (const [k, t] of T) { const b = put(document.createElement('button'), t); b.type = 'button'; const on = tab === k || (tab === 'detail' && k === 'catalog'); b.classList.toggle('on', on); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', on); if (k === 'room') b.append(put(document.createElement('b'), l.length)); b.onclick = () => { tab = k; filtering = false; paint(); A.scroll.scrollTop = 0 }; A.tabs.append(b) }
    A.view.textContent = ''; A.sim.textContent = ''
    ;({ catalog: filtering ? vFilters : vCatalog, room: vRoom, recent: vRecent, detail: vDetail })[tab](l, a); quote(l, a); frame()
  }
  function thumb (p, f, t) { const b = el('<button type="button" class="s-pic"><img alt="" loading="lazy"></button>'); b.querySelector('img').src = p.thumb || p.image; b.setAttribute('aria-label', t || p.name); if (f) b.onclick = f; return b }
  function heart (p) { const b = el('<button type="button" class="s-hrt">' + ic(I.heart, 16) + '</button>'), f = () => store('gruha_fav').includes(p.id), d = () => { b.classList.toggle('on', f()); b.setAttribute('aria-pressed', f()); b.setAttribute('aria-label', (f() ? 'Remove from' : 'Add to') + ' favourites') }; d(); b.onclick = e => { e.stopPropagation(); store('gruha_fav', f() ? store('gruha_fav').filter(x => x !== p.id) : [p.id, ...store('gruha_fav')].slice(0, 200)); d() }; return b }
  const btn = (t, f, k) => { const b = put(document.createElement('button'), t); b.type = 'button'; b.className = 's-b' + (k ? ' ' + k : ''); b.onclick = f; return b }, lnk = (t, f) => { const b = btn(t, f); b.className = 's-l'; return b }
  async function wear (p, how, size) { // how: 'swap' the selected rug, or 'add' another
    try {
      const t = await tex(p); if (!ui) return; const a = act(); if (size === undefined) size = a ? near(p, { p: a.p, cur: a.size }) : 0
      tab = 'detail'; const ok = how === 'add' ? ui.add(p, t, size) : ui.replace(p, t, size); if (!ok) return say('You can place up to 6 rugs.')
      seen(p, size); c.track('swap', p.name); paint(); A.scroll.scrollTop = 0
    } catch (e) { say('We couldn’t load that rug. Please try again.') }
  }
  function seen (p, size) { store('gruha_recent', [{ id: p.id, size }, ...store('gruha_recent').filter(x => x.id !== p.id)].slice(0, 20)); c.tagCart([p.name]) }

  function match () {
    const fav = store('gruha_fav'), q = filt.q.trim().toLowerCase()
    return [...fams.values()].map(v => v.filter(p => (!q || (p.name + ' ' + p.color + ' ' + p.category).toLowerCase().includes(q)) && (!filt.fav || fav.includes(p.id)) && (!filt.cat.size || filt.cat.has(p.category)) && (!filt.col.size || filt.col.has(p.color)) && (!filt.size.size || p.sizes.some(s => filt.size.has(s.label))))).filter(v => v.length)
  }
  function vCatalog (l, a) {
    const n = (filt.fav ? 1 : 0) + filt.cat.size + filt.col.size + filt.size.size, bar = el('<div class="s-find"><input type="search" placeholder="Search rugs" aria-label="Search rugs"></div>'), inp = bar.firstElementChild, out = el('<div></div>')
    inp.value = filt.q; const fb = btn('Filter' + (n ? ' (' + n + ')' : ''), () => { filtering = true; paint() }), vb = btn('', () => { view = view === 'list' ? 'grid' : 'list'; paint() }); fb.classList.toggle('d', n > 0); vb.innerHTML = ic(view === 'list' ? I.grid : I.list, 17); vb.setAttribute('aria-label', view === 'list' ? 'Show as grid' : 'Show as list'); bar.append(fb, vb)
    const fill = () => {
      out.textContent = ''; out.className = view === 'grid' ? 's-grid' : ''; const m = match(); if (!m.length) { out.className = ''; out.append(el('<div class="s-empty">No rugs match. Try fewer filters.</div>')) }
      for (const v of m) {
        const p = (a && v.find(x => x.id === a.p.id)) || v[0], d = el('<div class="s-card"></div>'); d.classList.toggle('on', !!a && v.some(x => x.id === a.p.id)); d.append(thumb(p, () => wear(p, l.length ? 'add' : 'swap'), 'Add ' + p.name + ' to my room'), heart(p)); const t = el('<div class="s-tx"></div>')
        t.append(put(document.createElement('b'), p.name)); if (view === 'list') { const all = fams.get(p.name).length; t.append(put(document.createElement('span'), (all > 1 ? all + ' colours · ' : '') + p.sizes.length + (p.sizes.length > 1 ? ' sizes' : ' size')), put(document.createElement('span'), from(p)), lnk('Product details', () => details(p))); const r = el('<div class="s-row"></div>'); r.append(btn('+ Add', () => wear(p, 'add')), btn(l.length ? 'Replace' : 'See it', () => wear(p, 'swap'), 'd')); t.append(r) }
        d.append(t); out.append(d)
      }
    }
    inp.oninput = () => { filt.q = inp.value; fill() }; A.view.append(bar, out); fill()
  }
  function vFilters () {
    const h = el('<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px"></div>'); const b = btn('', () => { filtering = false; paint() }); b.innerHTML = ic(I.back, 17); b.setAttribute('aria-label', 'Back'); h.append(b, put(document.createElement('b'), 'Filters')); A.view.append(h)
    const chk = (t, n, on, f, hex) => { const l = el('<label class="s-chk"><span></span><small></small><input type="checkbox"></label>'); if (hex) { const i = document.createElement('i'); i.style.background = hex; l.prepend(i) } put(l.querySelector('span'), t); put(l.querySelector('small'), n); const c = l.querySelector('input'); c.checked = on; c.onchange = () => f(c.checked); return l }
    A.view.append(chk('Favourites', store('gruha_fav').filter(byId).length, filt.fav, v => { filt.fav = v }))
    const grp = (t, set, of, hex) => { const m = new Map(); cat.forEach(p => of(p).filter(Boolean).forEach(k => m.set(k, (m.get(k) || 0) + 1))); if (m.size < 2) return; A.view.append(put(el('<div class="s-h"></div>'), t)); for (const [k, n] of m) A.view.append(chk(k, n, set.has(k), v => v ? set.add(k) : set.delete(k), hex && hex(k))) }
    grp('Category', filt.cat, p => [p.category]); grp('Colour', filt.col, p => [p.color], k => cat.find(p => p.color === k).hex); grp('Size', filt.size, p => p.sizes.map(s => s.label))
    const r = el('<div class="s-row" style="margin-top:14px"></div>'); r.append(btn('Clear filters', () => { filt = { q: '', fav: false, cat: new Set(), col: new Set(), size: new Set() }; paint() }), btn('Done', () => { filtering = false; paint() }, 'd')); A.view.append(r)
  }
  const line = (p, size) => { const d = el('<div class="s-card"></div>'), t = el('<div class="s-tx"></div>'); d.append(thumb(p, () => details(p, size), p.name + ' details')); t.append(put(document.createElement('b'), p.name), put(document.createElement('span'), [p.color, p.sizes[size].label].filter(Boolean).join(', '))); d.append(t); return [d, t] }
  function vRoom (l) {
    if (!l.length) A.view.append(el('<div class="s-empty">No rug in the room yet.</div>'))
    l.map((x, i) => [x, i]).reverse().forEach(([x, i]) => { const [d, t] = line(x.p, x.size); d.classList.toggle('on', !!x.active); t.append(put(document.createElement('span'), priceOf(x.p, x.size) ? c.money(priceOf(x.p, x.size)) : '')); const r = el('<div class="s-row"></div>'), b = btn('', () => ui.removeAt(i)); b.innerHTML = ic(I.bin, 16); b.style.flex = '0 0 40px'; b.style.padding = 0; b.setAttribute('aria-label', 'Remove ' + x.p.name); r.append(b, btn('View options', () => { ui.select(i); tab = 'detail'; paint() })); t.append(r); A.view.append(d) })
  }
  function vRecent () {
    const l = store('gruha_recent').map(x => ({ p: byId(x.id), size: x.size })).filter(x => x.p); if (!l.length) A.view.append(el('<div class="s-empty">Rugs you try will show here.</div>'))
    for (const x of l) { const size = Math.min(x.size || 0, x.p.sizes.length - 1), [d, t] = line(x.p, size); t.append(lnk('Product details', () => details(x.p, size))); const r = el('<div class="s-row"></div>'); r.append(btn('+ Add', () => wear(x.p, 'add', size)), btn('Replace', () => wear(x.p, 'swap', size), 'd')); t.append(r); const k = el('<button type="button" class="s-hrt" aria-label="Remove from recent">' + ic(I.x, 14) + '</button>'); k.onclick = () => { store('gruha_recent', store('gruha_recent').filter(y => y.id !== x.p.id)); paint() }; d.append(k); A.view.append(d) }
  }
  function swatches (p, f) { const v = fams.get(p.name); if (v.length < 2) return null; const s = el('<div class="s-sw"></div>'); for (const x of v) { const b = el('<button type="button"><img alt=""></button>'); b.querySelector('img').src = x.thumb || x.image; b.classList.toggle('on', x.id === p.id); b.setAttribute('aria-label', x.color); b.setAttribute('aria-pressed', x.id === p.id); b.title = x.color; b.onclick = () => f(x); s.append(b) } return s }
  function vDetail (l, a) {
    const p = a.p; if (cat.length > 1) { const b = lnk('Back to catalogue', () => { tab = 'catalog'; paint() }); A.view.append(b) }
    const top = el('<div class="s-top"></div>'), pic = thumb(p, () => details(p, a.size), p.name + ' details'), box = el('<div style="position:relative;flex:0 0 104px"></div>'), t = el('<div class="s-tx"></div>'); pic.style.width = '104px'; box.append(pic, heart(p))
    t.append(put(document.createElement('b'), p.name), put(document.createElement('span'), [p.color, p.sizes[a.size].label].filter(Boolean).join(', ')), put(document.createElement('b'), priceOf(p, a.size) ? c.money(priceOf(p, a.size)) : '')); const r = el('<div class="s-row" style="flex-wrap:wrap"></div>'); r.append(btn('Details', () => details(p, a.size))); if (p.url) { const u = el('<a class="s-b" target="_blank" rel="noopener">Product page</a>'); u.href = p.url; r.append(u) } t.append(r); top.append(box, t); A.view.append(top)
    const s = swatches(p, x => wear(x, 'swap')); if (s) A.view.append(put(el('<div class="s-h"></div>'), 'Colour'), s)
    const fam = new Set([p.name]), sim = cat.filter(x => !fam.has(x.name) && (x.category === p.category || x.color === p.color) && fam.add(x.name)), rest = cat.filter(x => !fam.has(x.name) && fam.add(x.name)), S = [...sim, ...rest].slice(0, 4)
    if (S.length) { const g = el('<div class="s-grid two"></div>'); for (const x of S) { const d = el('<div class="s-card"></div>'), t = el('<div class="s-tx"></div>'); t.append(put(document.createElement('b'), x.name), put(document.createElement('span'), from(x))); d.append(thumb(x, () => wear(x, 'swap'), 'See ' + x.name + ' in my room'), heart(x), t); g.append(d) } A.sim.append(put(el('<div class="s-h"></div>'), 'Similar rugs'), g) }
  }
  function quote (l, a) {
    const q = A.foot.querySelector('.g-quote'), many = l.length > 1; q.textContent = ''; q.style.display = l.length ? '' : 'none'; let sum = 0
    const row = (k, x, y) => { const d = el('<div class="' + k + '" style="gap:12px"><span></span><span></span></div>'); if (!many) d.style.cssText += ';border:0;margin:0;padding:0'; put(d.firstChild, x); put(d.lastChild, y); q.append(d) }
    for (const x of l) { const v = Number(priceOf(x.p, x.size)) || 0; sum += v; row(many ? 'g-row' : 'g-tot', x.p.name + ', ' + x.p.sizes[x.size].label, v ? c.money(v) : '') } if (many) row('g-tot', 'Total', sum ? c.money(sum) : '')
    const b = A.foot.querySelector('.g-buy'), link = a && (a.p.id === page.id && c.product.buy_link || a.p.url); b.style.display = link ? '' : 'none'; if (link) b.href = link
  }
  function details (p, size) {
    let i = size || 0; const old = document.activeElement, m = el('<div class="s-mod" role="dialog" aria-modal="true" aria-label="Product details"><div></div></div>'), box = m.firstElementChild, shut = () => { m.remove(); if (old && old.focus) old.focus() }
    const fill = () => {
      box.textContent = ''; const h = el('<h4><span>Product details</span></h4>'), x = el('<button type="button" class="s-dot" aria-label="Close">' + ic(I.x) + '</button>'); x.onclick = shut; h.append(x); const top = el('<div class="s-top"></div>'), pic = thumb(p), t = el('<div class="s-tx"></div>'), w = el('<div style="position:relative;flex:0 0 150px"></div>'); pic.style.cssText = 'width:150px;height:215px'; w.append(pic, heart(p)); t.append(put(document.createElement('b'), p.name), put(document.createElement('b'), priceOf(p, i) ? c.money(priceOf(p, i)) : ''))
      const s = swatches(p, v => { p = v; i = Math.min(i, p.sizes.length - 1); fill() }); if (s) t.append(put(document.createElement('span'), 'Colour: ' + p.color), s); const z = el('<div></div>'); p.sizes.forEach((v, k) => { const b = put(document.createElement('button'), v.label); b.type = 'button'; b.className = 'p-s' + (k === i ? ' on' : ''); b.onclick = () => { i = k; fill() }; z.append(b) }); t.append(put(document.createElement('span'), 'Size'), z); top.append(w, t)
      const tb = document.createElement('table'); for (const [k, v] of [['Type', p.category], ['Colour', p.color], ['Size', p.sizes[i].label + ' (' + Math.round(p.sizes[i].w * 100) + ' × ' + Math.round(p.sizes[i].l * 100) + ' cm)']]) if (v) { const r = tb.insertRow(); put(r.insertCell(), k); put(r.insertCell(), v) }
      const r = el('<div class="s-row"></div>'); r.append(btn('See this in my room', () => { shut(); wear(p, 'swap', i) }, 'd')); if (p.url) { const u = el('<a class="s-b" target="_blank" rel="noopener">Product page</a>'); u.href = p.url; r.append(u) } box.append(h, top, tb, r); x.focus()
    }
    m.onclick = e => { if (e.target === m) shut() }; m.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); shut() } }; fill(); A.app.append(m); box.querySelector('.s-dot').focus()
  }

  // ---------------------------------------------------------------- menus, share, downloads
  let openMenu = null
  function menu (at, host, f) {
    if (openMenu) { const same = openMenu.at === at; openMenu.shut(); if (same) return } const m = el('<div class="s-menu"></div>'); f(m); if (getComputedStyle(host).position === 'static') host.style.position = 'relative'; host.append(m)
    const a = at.getBoundingClientRect(), h = host.getBoundingClientRect(); m.style.top = a.bottom - h.top + 6 + 'px'; const big = innerWidth - 12; let x = a.right - m.offsetWidth; x = Math.max(12, Math.min(big - m.offsetWidth, x)); m.style.left = x - h.left + 'px'
    const out = e => { if (!e.composedPath().includes(m) && !e.composedPath().includes(at)) shut() }, key = e => { if (e.key === 'Escape') { shut(); at.focus() } }, shut = () => { m.remove(); c.root.removeEventListener('pointerdown', out); c.root.removeEventListener('keydown', key); openMenu = null }
    c.root.addEventListener('pointerdown', out); c.root.addEventListener('keydown', key); openMenu = { at, shut }; const first = m.querySelector('button'); if (first) first.focus({ preventScroll: true })
  }
  function item (m, i, t, f) { const b = el('<button type="button" class="s-mi">' + ic(I[i], 17) + '<span></span></button>'); put(b.querySelector('span'), t); b.onclick = () => { if (f() !== true && openMenu) openMenu.shut() }; m.append(b); return b }
  function say (t) { const o = A.app.querySelector('.s-say'); if (o) o.remove(); const d = put(el('<div class="s-say" role="status"></div>'), t); A.app.querySelector('.p-wrap').append(d); setTimeout(() => d.remove(), 3200) }
  const words = () => { const l = ui.list(), sum = l.reduce((n, x) => n + (Number(priceOf(x.p, x.size)) || 0), 0); return 'See how this looks in my room:\n' + l.map(x => '• ' + x.p.name + (x.p.color ? ' (' + x.p.color + ')' : '') + ', ' + x.p.sizes[x.size].label + (priceOf(x.p, x.size) ? ', ' + c.money(priceOf(x.p, x.size)) : '')).join('\n') + (l.length > 1 && sum ? '\nTotal ' + c.money(sum) : '') }
  // A link that opens this design on the shop's own page. The room is locked here first; the key is only in the link.
  const links = new Map(), small = async (src, q) => { const i = await loadImage(src), z = Math.min(1, 1280 / Math.max(i.naturalWidth, i.naturalHeight)), v = document.createElement('canvas'); v.width = Math.round(i.naturalWidth * z); v.height = Math.round(i.naturalHeight * z); v.getContext('2d').drawImage(i, 0, 0, v.width, v.height); return v.toDataURL('image/jpeg', q) }
  const url64 = u => b64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
  function linkFor (r) {
    const same = r.id + JSON.stringify([r.items, r.scale]); if (links.has(same)) return links.get(same)
    const p = (async () => {
      const id = uid(), raw = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt'])
      const body = new TextEncoder().encode(JSON.stringify({ url: await small(r.url, .82), pic: await small(r.pic || r.url, .82), lens: r.lens || null, scale: r.scale || null, items: r.items || [] })), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, body)), all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12)
      const res = await fetch(c.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, key: c.key, share: true, data: b64(all) }) }); if (!res.ok) throw new Error('share ' + res.status)
      return location.href.split('#')[0] + '#gruha=' + id + '.' + url64(raw)
    })(); p.catch(() => links.delete(same)); links.set(same, p); return p
  }
  async function shared (code) { // opened from such a link
    const [id, k] = code.split('.'), j = await (await fetch(c.endpoint + '?share=' + id)).json(); if (!j.data) return null
    const d = un64(j.data), key = await crypto.subtle.importKey('raw', un64(k.replace(/-/g, '+').replace(/_/g, '/')), 'AES-GCM', false, ['decrypt']), o = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.subarray(0, 12) }, key, d.subarray(12)))), img = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/, num = v => typeof v === 'number' && isFinite(v)
    if (!img.test(o.url) || !img.test(o.pic)) return null
    const items = (Array.isArray(o.items) ? o.items : []).slice(0, 6).filter(s => s && byId(String(s.pid)) && num(s.cur) && s.cur >= 0 && num(s.rot0) && num(s.turn) && Array.isArray(s.pos) && s.pos.length === 2 && s.pos.every(num)).map(s => ({ pid: String(s.pid), cur: Math.floor(s.cur), pos: s.pos, rot0: s.rot0, turn: s.turn, home: s.home && Array.isArray(s.home.pos) && s.home.pos.every(num) && num(s.home.cam) ? { pos: s.home.pos, cam: s.home.cam } : null }))
    return { id: uid(), url: o.url, pic: o.pic, lens: num(o.lens) ? o.lens : null, scale: num(o.scale) && o.scale > .3 && o.scale < 5 ? o.scale : null, items, at: Date.now(), shared: true }
  }
  async function share (how) {
    c.track('share'); const t = words(), win = how === 'wa' ? window.open('', '_blank') : null; await write(); const l = linkFor(room), full = l.then(u => t + '\n' + u); say('Making your link…')
    try {
      if (how === 'copy') { // Safari only allows a copy that starts during the tap, so hand it the promise
        try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': l.then(u => new Blob([u], { type: 'text/plain' })) })]) } catch (x) { await navigator.clipboard.writeText(await l) }
        say('Link copied. Anyone with it can see this room for 30 days.'); return
      }
      const e = encodeURIComponent(await full), to = { sms: 'sms:?&body=' + e, mail: 'mailto:?subject=' + encodeURIComponent('A rug in my room') + '&body=' + e, wa: 'https://wa.me/?text=' + e }[how]; say('Your link is ready.')
      if (how !== 'wa') location.href = to; else if (win) { win.opener = null; win.location.href = to } else location.href = to
    } catch (x) { if (win) win.close(); say('We couldn’t make the link. Please try again.') }
  }
  function shareMenu (at) {
    menu(at, A.app.querySelector('.p-stage'), m => {
      m.append(el('<h5>Share this look</h5>')); const r = el('<div class="s-ics"></div>'); for (const [k, i, t] of [['copy', 'copy', 'Copy'], ['sms', 'chat', 'Text'], ['wa', 'share', 'WhatsApp'], ['mail', 'mail', 'Email']]) { const b = el('<button type="button"><i>' + ic(I[i], 17) + '</i>' + t + '</button>'); b.onclick = () => { openMenu.shut(); share(k) }; r.append(b) } m.append(r, el('<p style="margin:-2px 4px 10px;font-size:12px;color:#6b7572">Sends a link that opens this room. It includes your room photo, locked so that only people with the link can see it, for 30 days.</p>'), el('<h5>Download</h5>'))
      item(m, 'img', 'Room photo', () => { ui.toBlob().then(b => saveAs(b, 'gruha-rug-in-my-room.jpg')) }); item(m, 'card', 'Room and product card', () => { sheet(false).then(cv => cv.toBlob(b => saveAs(b, 'my-room-with-products.jpg'), 'image/jpeg', .9)) }); item(m, 'doc', 'Shopping list (PDF)', () => { sheet(true).then(cv => saveAs(pdf(cv), 'my-shopping-list.pdf')) })
    })
  }
  // One picture: the room on top, every rug with its colour, size and price below
  async function sheet (a4) {
    const l = ui.list(), room = await loadImage(URL.createObjectURL(await ui.toBlob())), pics = await Promise.all(l.map(x => loadImage(x.p.image, true).catch(() => null))), W = 1240, P = a4 ? 70 : 40, iw = W - 2 * P, ih = Math.min(a4 ? 720 : 1e4, iw * room.naturalHeight / room.naturalWidth), rh = 170, head = a4 ? 110 : 0, H = a4 ? Math.max(1754, P + head + ih + 60 + l.length * rh + 160) : P + ih + 30 + l.length * rh + 90, cv = document.createElement('canvas'); cv.width = W; cv.height = Math.round(H); const x = cv.getContext('2d'), F = (w, s) => { x.font = w + ' ' + s + 'px -apple-system,"Segoe UI",Roboto,Arial,sans-serif' }
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = '#1f2d2b'; let y = P; if (a4) { F(700, 44); x.fillText('Shopping list', P, y + 44); F(400, 24); x.fillStyle = '#6b7572'; x.fillText(new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }), P, y + 82); y += head }
    const w = Math.min(iw, ih * room.naturalWidth / room.naturalHeight); x.drawImage(room, P + (iw - w) / 2, y, w, ih); URL.revokeObjectURL(room.src); y += ih + 30; let sum = 0
    const cut = (t, m) => { if (x.measureText(t).width <= m) return t; while (t.length > 1 && x.measureText(t + '…').width > m) t = t.slice(0, -1); return t + '…' }
    l.forEach((r, i) => { const im = pics[i], v = Number(priceOf(r.p, r.size)) || 0; sum += v; x.strokeStyle = '#e4e9e7'; x.lineWidth = 2; x.beginPath(); x.moveTo(P, y); x.lineTo(W - P, y); x.stroke(); if (im) { const k = Math.min(100 / im.naturalWidth, 140 / im.naturalHeight); x.drawImage(im, P + (100 - im.naturalWidth * k) / 2, y + 15 + (140 - im.naturalHeight * k) / 2, im.naturalWidth * k, im.naturalHeight * k) } x.fillStyle = '#1f2d2b'; F(700, 30); x.fillText(cut(r.p.name, 720), P + 130, y + 62); F(400, 25); x.fillStyle = '#6b7572'; x.fillText([r.p.color, r.p.sizes[r.size].label].filter(Boolean).join(', '), P + 130, y + 102); if (a4 && r.p.url) { F(400, 18); x.fillText(cut(r.p.url, 760), P + 130, y + 136) } x.fillStyle = '#1f2d2b'; F(700, 30); x.textAlign = 'right'; x.fillText(v ? c.money(v) : '', W - P, y + 62); x.textAlign = 'left'; y += rh })
    if (l.length > 1 && sum) { x.fillStyle = '#1f2d2b'; F(700, 34); x.textAlign = 'right'; x.fillText('Total  ' + c.money(sum), W - P, y + 48); x.textAlign = 'left' } if (a4) { F(400, 19); x.fillStyle = '#6b7572'; x.fillText('Sizes in the picture are worked out from the photo. Please measure your room before you buy.', P, H - 60) } return cv
  }
  function pdf (cv) { // a one-page PDF around the picture, with no library
    const j = un64(cv.toDataURL('image/jpeg', .9).split(',')[1]), W = 595, H = Math.round(595 * cv.height / cv.width), en = new TextEncoder(), parts = [], off = []; let n = 0; const w = s => { const b = typeof s === 'string' ? en.encode(s) : s; parts.push(b); n += b.length }, obj = (i, s) => { off[i] = n; w(i + ' 0 obj\n' + s) }, draw = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /I Do Q'
    w('%PDF-1.4\n'); obj(1, '<</Type/Catalog/Pages 2 0 R>>\nendobj\n'); obj(2, '<</Type/Pages/Kids[3 0 R]/Count 1>>\nendobj\n'); obj(3, '<</Type/Page/Parent 2 0 R/MediaBox[0 0 ' + W + ' ' + H + ']/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>\nendobj\n'); obj(4, '<</Type/XObject/Subtype/Image/Width ' + cv.width + '/Height ' + cv.height + '/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ' + j.length + '>>\nstream\n'); w(j); w('\nendstream\nendobj\n'); obj(5, '<</Length ' + draw.length + '>>\nstream\n' + draw + '\nendstream\nendobj\n')
    const x = n; w('xref\n0 6\n0000000000 65535 f \n' + [1, 2, 3, 4, 5].map(i => String(off[i]).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n' + x + '\n%%EOF'); return new Blob(parts, { type: 'application/pdf' })
  }
  return { open, photo, place, close: () => { stopRelay(); write() }, state: () => ({ cat: cat.length, tab, room: room && room.id }) }
}
