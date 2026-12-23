/* Gruha "place it": put a rug on the floor of the shopper's photo at its size, behind the furniture,
 * then drag, turn, switch size and set the scale. Everything runs in the browser; the photo is never sent. */
import { CAM_H, FOV_LONG, basis, toFloor, toPhoto, floorLength, uprightHeight } from './geometry.js'
const base = new URL('.', import.meta.url).href, FT = .3048
let wk = null, seq = 0, onPct = null, isReady = false; const wait = {}
function worker () {
  if (wk) return wk
  // A module worker made from a blob, so it also works when this file is served from another domain.
  wk = new Worker(URL.createObjectURL(new Blob(['import ' + JSON.stringify(base + 'worker.js')], { type: 'text/javascript' })), { type: 'module' })
  const fail = m => { for (const k in wait) { wait[k].no(new Error(m)); delete wait[k] } }
  wk.onmessage = e => { const m = e.data; if (m.type === 'progress') { if (onPct) onPct(m.pct) } else if (m.type === 'ready') { isReady = true; if (onPct) onPct(100) } else if (m.type === 'room' && wait[m.id]) { wait[m.id].ok(m); delete wait[m.id] } else if (m.type === 'error') fail(m.message) }
  wk.onerror = e => { fail('worker: ' + (e.message || 'could not start')); wk = null }
  return wk
}
export function preload () { try { worker().postMessage({ type: 'load' }) } catch (e) {} }

export const loadImage = (src, cors) => new Promise((ok, no) => { const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('image')); i.src = src })
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }

export async function readRoom (img, fov, small, progress) {
  const W = img.naturalWidth, H = img.naturalHeight, k = (small ? 392 : 518) / Math.min(W, H), lim = 1022 / Math.max(W, H), s = Math.min(k, lim)
  const w = Math.max(14, Math.round(W * s / 14) * 14), h = Math.max(14, Math.round(H * s / 14) * 14), c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true })
  x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h); const rgba = x.getImageData(0, 0, w, h).data, id = ++seq
  onPct = progress; if (isReady && progress) progress(100)
  return new Promise((ok, no) => { wait[id] = { ok, no }; worker().postMessage({ type: 'room', id, rgba, w, h, W, H, fov: fov || FOV_LONG }) })
}

/* Lens angle from the photo's own EXIF (35 mm equivalent focal length), so 0.5x wide shots scale correctly. */
export function lensFromExif (buf) {
  try {
    const v = new DataView(buf); if (v.getUint16(0) !== 0xFFD8) return null
    let o = 2
    while (o < v.byteLength - 12) {
      const mk = v.getUint16(o), len = v.getUint16(o + 2)
      if (mk === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) {
        const t = o + 10, le = v.getUint16(t) === 0x4949, u16 = p => v.getUint16(p, le), u32 = p => v.getUint32(p, le)
        const find = (ifd, tag) => { const n = u16(ifd); for (let i = 0; i < n; i++) if (u16(ifd + 2 + i * 12) === tag) return ifd + 2 + i * 12; return 0 }
        const e = find(t + u32(t + 4), 0x8769); if (!e) return null
        const f = find(t + u32(e + 8), 0xA405); if (!f) return null
        const mm = u16(f + 8); return mm >= 10 && mm <= 80 ? 2 * Math.atan(17.3 / mm) * 180 / Math.PI : null
      }
      if ((mk & 0xFF00) !== 0xFF00) return null
      o += 2 + len
    }
  } catch (e) {} return null
}

/* Flat rug picture -> mip levels. corners (fractions, clockwise from the rug's top-left) straighten an angled photo. */
export function makeTexture (img, corners) {
  const W = img.naturalWidth, H = img.naturalHeight, src = canvas(W, H).getContext('2d', { willReadFrequently: true }); src.drawImage(img, 0, 0)
  let w, h, d
  if (corners) {
    const S = src.getImageData(0, 0, W, H).data, q = corners.map(p => [p[0] * W, p[1] * H]), L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
    w = Math.min(1400, Math.round(Math.max(L(q[0], q[1]), L(q[3], q[2])))); h = Math.min(1400, Math.round(Math.max(L(q[1], q[2]), L(q[0], q[3]))))
    const [a, b, c, e] = q, dx1 = b[0] - c[0], dx2 = e[0] - c[0], dx3 = a[0] - b[0] + c[0] - e[0], dy1 = b[1] - c[1], dy2 = e[1] - c[1], dy3 = a[1] - b[1] + c[1] - e[1], z = dx1 * dy2 - dx2 * dy1
    const g = (dx3 * dy2 - dx2 * dy3) / z, k = (dx1 * dy3 - dx3 * dy1) / z, m = [b[0] - a[0] + g * b[0], e[0] - a[0] + k * e[0], a[0], b[1] - a[1] + g * b[1], e[1] - a[1] + k * e[1], a[1]]
    d = new Uint8ClampedArray(w * h * 4)
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      const u = (x + .5) / w, v = (y + .5) / h, t = g * u + k * v + 1, X = Math.max(0, Math.min(W - 2, (m[0] * u + m[1] * v + m[2]) / t)), Y = Math.max(0, Math.min(H - 2, (m[3] * u + m[4] * v + m[5]) / t)), x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, j = (y0 * W + x0) * 4
      for (let c = 0; c < 3; c++) d[i + c] = (S[j + c] * (1 - fx) + S[j + 4 + c] * fx) * (1 - fy) + (S[j + W * 4 + c] * (1 - fx) + S[j + W * 4 + 4 + c] * fx) * fy
      d[i + 3] = 255
    }
  } else { const k = Math.min(1, 1400 / Math.max(W, H)); w = Math.round(W * k); h = Math.round(H * k); const c = canvas(w, h).getContext('2d', { willReadFrequently: true }); c.imageSmoothingQuality = 'high'; c.drawImage(img, 0, 0, w, h); d = c.getImageData(0, 0, w, h).data }
  const mips = [{ w, h, d }]
  while (w > 8 && h > 8) { const p = mips[mips.length - 1], nw = w >> 1, nh = h >> 1, n = new Uint8ClampedArray(nw * nh * 4); for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) for (let c = 0; c < 4; c++) { const j = (y * 2 * w + x * 2) * 4 + c; n[(y * nw + x) * 4 + c] = (p.d[j] + p.d[j + 4] + p.d[j + w * 4] + p.d[j + w * 4 + 4]) / 4 } mips.push({ w: nw, h: nh, d: n }); w = nw; h = nh }
  return mips
}

function box (a, w, h, r) { // mean filter, edges handled by the true count
  const t = new Float32Array(a.length), o = new Float32Array(a.length)
  for (let y = 0; y < h; y++) { let s = 0, n = 0; const R = y * w; for (let x = 0; x < Math.min(r, w); x++) { s += a[R + x]; n++ } for (let x = 0; x < w; x++) { if (x + r < w) { s += a[R + x + r]; n++ } if (x - r - 1 >= 0) { s -= a[R + x - r - 1]; n-- } t[R + x] = s / n } }
  for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = 0; y < Math.min(r, h); y++) { s += t[y * w + x]; n++ } for (let y = 0; y < h; y++) { if (y + r < h) { s += t[(y + r) * w + x]; n++ } if (y - r - 1 >= 0) { s -= t[(y - r - 1) * w + x]; n-- } o[y * w + x] = s / n } }
  return o
}
/* Snap the soft depth outline of the furniture to the photo's real edges. */
function guided (I, p, w, h, r, eps) {
  const mul = (a, b) => { const o = new Float32Array(a.length); for (let i = 0; i < o.length; i++) o[i] = a[i] * b[i]; return o }
  const mI = box(I, w, h, r), mp = box(p, w, h, r), cIp = box(mul(I, p), w, h, r), cII = box(mul(I, I), w, h, r), a = new Float32Array(I.length), b = new Float32Array(I.length)
  for (let i = 0; i < a.length; i++) { a[i] = (cIp[i] - mI[i] * mp[i]) / (cII[i] - mI[i] * mI[i] + eps); b[i] = mp[i] - a[i] * mI[i] }
  const ma = box(a, w, h, r), mb = box(b, w, h, r), o = new Float32Array(I.length); for (let i = 0; i < o.length; i++) { const v = ma[i] * I[i] + mb[i]; o[i] = Math.max(0, Math.min(1, (v - .5) * 1.6 + .5)) } return o
}

export class Scene {
  constructor (cv, img, room, mask, maxSide) {
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight)), w = cv.width = Math.round(img.naturalWidth * k), h = cv.height = Math.round(img.naturalHeight * k)
    this.cv = cv; this.cx = cv.getContext('2d', { willReadFrequently: true }); this.cx.imageSmoothingQuality = 'high'; this.cx.drawImage(img, 0, 0, w, h)
    this.room = this.cx.getImageData(0, 0, w, h); this.w = w; this.h = h; const d = this.room.data, N = w * h
    this.g = { n: room.n, p: room.p, f: room.f * w / room.W, W: w, H: h, dw: room.dw, dh: room.dh }; this.g.B = basis(room.n); this.info = room
    const I = new Float32Array(N), M = new Float32Array(N); for (let i = 0; i < N; i++) I[i] = (.299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2]) / 255
    const sx = room.dw / w, sy = room.dh / h
    for (let y = 0, i = 0; y < h; y++) { const Y = Math.max(0, Math.min(room.dh - 1.001, (y + .5) * sy - .5)), y0 = Y | 0, fy = Y - y0; for (let x = 0; x < w; x++, i++) { const X = Math.max(0, Math.min(room.dw - 1.001, (x + .5) * sx - .5)), x0 = X | 0, fx = X - x0, j = y0 * room.dw + x0; M[i] = (mask[j] * (1 - fx) + mask[j + 1] * fx) * (1 - fy) + (mask[j + room.dw] * (1 - fx) + mask[j + room.dw + 1] * fx) * fy } }
    this.vis = guided(I, M, w, h, Math.max(3, Math.round(w / 150)), .0008); this.light = box(box(I, w, h, Math.round(w / 40)), w, h, Math.round(w / 40))
    // floor position of every pixel for a camera 1 m up; real size is this times camH
    this.a = new Float32Array(N).fill(NaN); this.c = new Float32Array(N).fill(NaN)
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const q = toFloor(this.g, 1, x + .5, y + .5); if (q) { this.a[i] = q[0]; this.c[i] = q[1] } }
    this.camH = CAM_H; this.pos = [0, 2]; this.yaw = room.yaw || 0; this.L = 1.83; this.Wd = 1.22; this.tex = null
    const s = []; for (let i = 0; i < N; i += 37) if (this.vis[i] > .8) s.push(this.light[i]); s.sort((a, b) => a - b); this.ref = s[s.length >> 1] || .5
  }
  local (a, c) { const t = this.yaw, x = a - this.pos[0], y = c - this.pos[1]; return [x * Math.cos(t) + y * Math.sin(t), -x * Math.sin(t) + y * Math.cos(t)] }
  world (s, r) { const t = this.yaw; return [this.pos[0] + s * Math.cos(t) - r * Math.sin(t), this.pos[1] + s * Math.sin(t) + r * Math.cos(t)] }
  outline () { return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const p = this.world(a * this.L / 2, b * this.Wd / 2); return toPhoto(this.g, this.camH, p[0], p[1]) }) }
  hit (x, y) { const q = toFloor(this.g, this.camH, x, y); if (!q) return false; const [s, r] = this.local(q[0], q[1]); return Math.abs(s) < this.L / 2 + .15 && Math.abs(r) < this.Wd / 2 + .15 }
  seen () { let n = 0, v = 0; for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { const p = this.world((i / 8 - .5) * this.L * .96, (j / 6 - .5) * this.Wd * .96), q = toPhoto(this.g, this.camH, p[0], p[1]); n++; if (q && q[0] >= 0 && q[1] >= 0 && q[0] < this.w && q[1] < this.h) v += this.vis[(q[1] | 0) * this.w + (q[0] | 0)] } return v / n }
  autoPlace () { // the spot with the most open floor, nearest the middle of the photo
    let best = -9, at = null
    for (let y = this.h * .4; y < this.h; y += this.h / 28) for (let x = this.w * .1; x < this.w * .95; x += this.w / 24) {
      const q = toFloor(this.g, this.camH, x, y); if (!q || q[1] > 7) continue
      this.pos = q; const s = this.seen() - .18 * Math.abs(x / this.w - .5) - .03 * q[1]; if (s > best) { best = s; at = q }
    }
    this.pos = at || toFloor(this.g, this.camH, this.w / 2, this.h * .85) || [0, 2]
  }
  setScale (camH) { const k = camH / this.camH; this.pos = [this.pos[0] * k, this.pos[1] * k]; this.camH = camH }
  draw () {
    const { w, h, vis, light, camH, tex } = this, src = this.room.data, out = this.cx.createImageData(w, h), d = out.data; d.set(src)
    if (tex) {
      const ct = Math.cos(this.yaw), st = Math.sin(this.yaw), hl = this.L / 2, hw = this.Wd / 2, P = tex[0].w / this.L
      const q = this.outline(), all = q.every(Boolean), xs = q.map(p => p && p[0]), ys = q.map(p => p && p[1]), x0 = all ? Math.max(0, Math.floor(Math.min(...xs)) - 2) : 0, x1 = all ? Math.min(w - 1, Math.ceil(Math.max(...xs)) + 2) : w - 1, y0 = all ? Math.max(0, Math.floor(Math.min(...ys)) - 2) : 0, y1 = all ? Math.min(h - 1, Math.ceil(Math.max(...ys)) + 2) : h - 1
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = y * w + x, al0 = vis[i]; if (al0 < .02) continue
        const A = this.a[i] * camH - this.pos[0], C = this.c[i] * camH - this.pos[1]; if (A !== A) continue
        const s = A * ct + C * st, r = -A * st + C * ct; if (Math.abs(s) > hl + .1 || Math.abs(r) > hw + .1) continue
        const iy = y + 1 < h ? i + w : i - w, sg = y + 1 < h ? 1 : -1, ix = x + 1 < w ? i + 1 : i - 1
        const ax = (this.a[ix] - this.a[i]) * camH, cx = (this.c[ix] - this.c[i]) * camH; let ay = (this.a[iy] - this.a[i]) * camH * sg, cy = (this.c[iy] - this.c[i]) * camH * sg; if (ay !== ay) { ay = 0; cy = 0 }
        const sx = ax * ct + cx * st, rx = -ax * st + cx * ct, sy = ay * ct + cy * st, ry = -ay * st + cy * ct
        const cov = Math.min(1, Math.max(0, (hl - Math.abs(s)) / (Math.abs(sx) + Math.abs(sy) + 1e-6) + .5)) * Math.min(1, Math.max(0, (hw - Math.abs(r)) / (Math.abs(rx) + Math.abs(ry) + 1e-6) + .5)); if (cov <= 0) continue
        const fw = Math.hypot(ax, cx), fd = Math.hypot(ay, cy), n = Math.max(1, Math.min(5, Math.round(fd / fw))), lv = Math.max(0, Math.min(tex.length - 1, Math.round(Math.log2(Math.max(1, Math.max(fw, fd / n) * P))))), T = tex[lv]
        let R = 0, G = 0, B = 0
        for (let k = 0; k < n; k++) {
          const o = (k + .5) / n - .5, u = Math.max(0, Math.min(T.w - 1.001, ((s + sy * o) / this.L + .5) * T.w - .5)), v = Math.max(0, Math.min(T.h - 1.001, (.5 - (r + ry * o) / this.Wd) * T.h - .5)), a = u | 0, b = v | 0, fx = u - a, fy = v - b, j = (b * T.w + a) * 4, e = j + T.w * 4, w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy
          R += T.d[j] * w0 + T.d[j + 4] * w1 + T.d[e] * w2 + T.d[e + 4] * w3; G += T.d[j + 1] * w0 + T.d[j + 5] * w1 + T.d[e + 1] * w2 + T.d[e + 5] * w3; B += T.d[j + 2] * w0 + T.d[j + 6] * w1 + T.d[e + 2] * w2 + T.d[e + 6] * w3
        }
        const lit = Math.min(1.12, .45 + .55 * Math.max(.6, Math.min(1.25, light[i] / this.ref))) * (.78 + .22 * Math.min(1, this.ref / .5)) / n, al = al0 * cov, j = i * 4
        d[j] = src[j] * (1 - al) + R * lit * al; d[j + 1] = src[j + 1] * (1 - al) + G * lit * al; d[j + 2] = src[j + 2] * (1 - al) + B * lit * al
      }
    }
    this.cx.putImageData(out, 0, 0)
  }
}

const CSS = `.p-wrap{position:relative;border-radius:12px;overflow:hidden;background:#eee;line-height:0;user-select:none;-webkit-user-select:none}
.p-wrap canvas{width:100%;height:auto;display:block;touch-action:pan-y;cursor:default}.p-wrap svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.p-tip{position:absolute;left:50%;top:10px;transform:translateX(-50%);background:rgba(31,45,43,.86);color:#fff;font-size:12px;line-height:1.3;padding:6px 11px;border-radius:999px;white-space:nowrap;pointer-events:none}
.p-lab{font-size:12px;color:#6b7572;margin:12px 0 6px}.p-row{display:flex;gap:10px;align-items:center}.p-row input[type=range]{flex:1;min-width:0;accent-color:#1f2d2b;height:28px}
.p-s{all:unset;cursor:pointer;display:inline-block;box-sizing:border-box;font-size:13px;color:#1f2d2b;background:#f0f3f2;border-radius:999px;padding:9px 14px;margin:0 6px 6px 0}.p-s.on{background:#1f2d2b;color:#fff}.p-s:focus-visible{outline:2px solid #b08642;outline-offset:2px}
.p-size{font-size:12px;color:#6b7572;line-height:1.45;margin-top:8px}.p-size button,.p-lnk{all:unset;cursor:pointer;color:#1f2d2b;font-weight:600;text-decoration:underline}
.p-m{border:1px solid #d8dedc;border-radius:12px;padding:12px;margin-top:10px}.p-m b{font-size:13px;color:#1f2d2b}.p-m p{font-size:12.5px;color:#4a5351;line-height:1.45;margin:6px 0 10px}
.p-m input[type=number],.p-m select{font-size:16px;padding:8px;border:1px solid #cfd6d4;border-radius:8px;background:#fff;color:#222}.p-m input[type=number]{width:84px}
.p-read{font-size:13px;color:#1f2d2b;margin:10px 0}.p-go{all:unset;cursor:pointer;box-sizing:border-box;background:#1f2d2b;color:#fff;font-weight:700;font-size:13px;border-radius:10px;padding:10px 14px;margin-right:12px}`
const feet = m => { const i = Math.round(m / .0254), f = Math.floor(i / 12); return (f ? f + ' ft' : '') + (i % 12 ? (f ? ' ' : '') + i % 12 + ' in' : '') + ' (' + Math.round(m * 100) + ' cm)' }

/* opts: el, roomUrl, tex (mips), sizes [{label,l,w}] in metres, room+mask from readRoom, scale, small, onSize, onScale */
export async function mount (o) {
  const el = o.el, sizes = o.sizes, img = await loadImage(o.roomUrl)
  el.innerHTML = '<style>' + CSS + '</style><div class="p-wrap"><canvas role="img" aria-label="Your room with the rug placed on the floor"></canvas><svg></svg><div class="p-tip">Drag the rug to move it</div></div>' +
    '<div class="p-main"><div class="p-lab">Size</div><div class="p-sizes">' + sizes.map((s, i) => '<button type="button" class="p-s" data-i="' + i + '"></button>').join('') + '</div>' +
    '<div class="p-lab">Turn</div><div class="p-row"><input type="range" min="-90" max="90" step="1" aria-label="Turn the rug"><button type="button" class="p-s p-90" style="margin:0">Turn 90°</button></div>' +
    '<div class="p-size"><span class="p-note"></span> <button type="button" class="p-meas"></button></div></div>' +
    '<div class="p-m" style="display:none"><b>Set the size from your room</b><p class="p-help"></p><div class="p-kinds"><button type="button" class="p-s" data-k="door">Door</button><button type="button" class="p-s" data-k="tile">Floor tile</button><button type="button" class="p-s" data-k="floor">Anything on the floor</button></div>' +
    '<label class="p-read" style="display:block">Its real length <input type="number" min="1" step="any" inputmode="decimal"> <select aria-label="Unit"><option value="0.3048">ft</option><option value="0.0254">in</option><option value="0.01">cm</option></select></label><div class="p-read p-now" aria-live="polite"></div><button type="button" class="p-go">Use this size</button><button type="button" class="p-lnk p-cancel">Cancel</button></div>'
  const $ = s => el.querySelector(s), cv = $('canvas'), svg = $('svg'), sc = new Scene(cv, img, o.room, o.mask, o.small ? 1000 : 1280)
  sc.tex = o.tex
  Array.prototype.forEach.call(el.querySelectorAll('.p-sizes .p-s'), (b, i) => { b.textContent = sizes[i].label; b.onclick = () => setSize(i) })
  $('.p-wrap').style.cssText = 'margin:0 auto;max-width:calc(60vh * ' + (sc.w / sc.h).toFixed(4) + ')'
  svg.setAttribute('viewBox', '0 0 ' + sc.w + ' ' + sc.h)
  let cur = 0, dirty = false, scaled = !!o.scale, rot0 = sc.yaw, turn = 0, mode = null, pts = null, kind = 'door'
  if (o.scale) sc.camH = o.scale
  const draw = () => { if (dirty) return; dirty = true; requestAnimationFrame(() => { dirty = false; sc.draw(); over() }) }
  const slider = $('input[type=range]')
  function setTurn (deg) { deg = ((deg + 90) % 180 + 180) % 180 - 90; turn = deg; slider.value = deg; sc.yaw = rot0 + deg * Math.PI / 180; draw() }
  function setSize (i) { cur = i; sc.L = sizes[i].l; sc.Wd = sizes[i].w; Array.prototype.forEach.call(el.querySelectorAll('.p-sizes .p-s'), (b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-pressed', k === i) }); draw(); if (o.onSize) o.onSize(sizes[i], i) }
  function note () { $('.p-note').textContent = scaled ? 'Size set from your room.' : o.room.sure ? 'Size is estimated from your photo.' : 'Size is a rough estimate for this photo.'; $('.p-meas').textContent = scaled ? 'Set it again' : 'Make it more exact' }
  // measuring: two handles on something whose length is known
  const R = () => 13 * sc.w / (cv.clientWidth || sc.w)
  function over () {
    if (mode !== 'measure') { svg.innerHTML = ''; return }
    const r = R(), [a, b] = pts, t = (p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="${r}" fill="rgba(255,255,255,.25)" stroke="#fff" stroke-width="${r / 4}"/><circle cx="${p[0]}" cy="${p[1]}" r="${r}" fill="none" stroke="#b08642" stroke-width="${r / 8}"/><circle cx="${p[0]}" cy="${p[1]}" r="${r / 7}" fill="#b08642"/>`
    svg.innerHTML = `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#fff" stroke-width="${r / 3}"/><line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#b08642" stroke-width="${r / 6}"/>` + t(a) + t(b)
    const m = measured(); $('.p-now').textContent = m ? 'The app currently reads this as ' + feet(m) + '.' : 'Put ' + (kind === 'door' ? 'the lower point' : 'both points') + ' on the floor.'
  }
  const measured = () => { const foot = pts[0][1] > pts[1][1] ? pts[0] : pts[1], top = foot === pts[0] ? pts[1] : pts[0], m = kind === 'door' ? uprightHeight(sc.g, sc.camH, top, foot) : floorLength(sc.g, sc.camH, pts[0], pts[1]); return m > .05 && m < 30 ? m : null }
  function setKind (k) {
    kind = k; Array.prototype.forEach.call(el.querySelectorAll('.p-kinds .p-s'), b => b.classList.toggle('on', b.dataset.k === k))
    const w = sc.w, h = sc.h; pts = k === 'door' ? [[w * .5, h * .25], [w * .5, h * .65]] : [[w * .38, h * .85], [w * .62, h * .85]]
    $('.p-help').textContent = k === 'door' ? 'Drag one point to the top of the door and the other to its bottom, on the floor. Most doors are about 7 ft.' : k === 'tile' ? 'Drag the points to two corners along one tile edge. Common tiles are 2 ft (60 cm). Several tiles in a row is more exact.' : 'Drag the points to both ends of something on the floor you know or have measured, such as the front of a sofa or bed.'
    $('.p-m input').value = k === 'door' ? 7 : k === 'tile' ? 2 : ''; $('.p-m select').selectedIndex = 0; over()
  }
  function measure (on) { mode = on ? 'measure' : null; $('.p-m').style.display = on ? 'block' : 'none'; $('.p-main').style.display = on ? 'none' : ''; $('.p-tip').style.display = 'none'; if (on) setKind(kind); else over(); if (o.onMode) o.onMode(!!on) }
  $('.p-meas').onclick = () => measure(true); $('.p-cancel').onclick = () => measure(false)
  Array.prototype.forEach.call(el.querySelectorAll('.p-kinds .p-s'), b => { b.onclick = () => setKind(b.dataset.k) })
  $('.p-go').onclick = () => {
    const real = Number($('.p-m input').value) * Number($('.p-m select').value), m = measured()
    if (!m) return
    if (!(real > 0)) { $('.p-now').textContent = 'Type its real length first.'; return }
    const cam = sc.camH * real / m; if (cam < .5 || cam > 3.2) { $('.p-now').textContent = 'That doesn’t look right. Check both points and the length.'; return }
    sc.setScale(cam); scaled = true; note(); measure(false); draw(); if (o.onScale) o.onScale(cam)
  }
  slider.oninput = () => { setTurn(Number(slider.value)); slider.value = turn }
  $('.p-90').onclick = () => setTurn(turn + 90)
  // touch: a finger on the rug (or a handle) moves it; anywhere else still scrolls the panel
  const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * sc.w / r.width, (e.clientY - r.top) * sc.h / r.height] }
  const grab = p => { if (mode === 'measure') { const d = pts.map(q => Math.hypot(q[0] - p[0], q[1] - p[1])), i = d[0] < d[1] ? 0 : 1; return d[i] < R() * 2.6 ? { h: i, off: [pts[i][0] - p[0], pts[i][1] - p[1]] } : null } if (!sc.hit(p[0], p[1])) return null; const q = toFloor(sc.g, sc.camH, p[0], p[1]); return { off: [sc.pos[0] - q[0], sc.pos[1] - q[1]] } }
  let held = null; const fingers = new Map(); let twist = null
  cv.addEventListener('touchstart', e => { if (e.touches.length > 1 || grab(at(e.touches[0]))) e.preventDefault() }, { passive: false })
  cv.addEventListener('pointerdown', e => {
    const p = at(e); fingers.set(e.pointerId, p); try { cv.setPointerCapture(e.pointerId) } catch (x) {}
    if (fingers.size === 2 && mode !== 'measure') { const [a, b] = [...fingers.values()]; twist = { a: Math.atan2(b[1] - a[1], b[0] - a[0]), t: turn }; held = null } else held = grab(p)
    if (held) { cv.style.cursor = 'grabbing'; $('.p-tip').style.display = 'none' }
  })
  cv.addEventListener('pointermove', e => {
    const p = at(e); if (!fingers.has(e.pointerId)) { cv.style.cursor = grab(p) ? 'grab' : 'default'; return } fingers.set(e.pointerId, p)
    if (twist && fingers.size === 2) { const [a, b] = [...fingers.values()]; setTurn(twist.t - (Math.atan2(b[1] - a[1], b[0] - a[0]) - twist.a) * 180 / Math.PI); return }
    if (!held) return
    if (mode === 'measure') { pts[held.h] = [Math.max(0, Math.min(sc.w, p[0] + held.off[0])), Math.max(0, Math.min(sc.h, p[1] + held.off[1]))]; over(); return }
    const q = toFloor(sc.g, sc.camH, p[0], p[1]); if (!q || q[1] > 14) return
    sc.pos = [q[0] + held.off[0], q[1] + held.off[1]]; draw()
  })
  const up = e => { fingers.delete(e.pointerId); if (fingers.size < 2) twist = null; held = null; cv.style.cursor = 'default' }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up)
  setSize(Math.max(0, o.start || 0)); if (sc.w && Math.abs(rot0) > Math.PI / 4) rot0 = 0
  setTurn(0); { const y = sc.yaw; let best = [-1, 0]; for (const t of [0, 90]) { sc.yaw = rot0 + t * Math.PI / 180; sc.autoPlace(); const s = sc.seen() + (t ? 0 : .12); if (s > best[0]) best = [s, t] } setTurn(best[1]); sc.autoPlace() }
  note(); draw()
  return { scene: sc, measure, state: () => ({ pos: sc.pos.slice(), turn, size: cur, camH: sc.camH, seen: sc.seen(), sure: o.room.sure, pitch: o.room.pitch, mode, pts, yaw0: rot0 }), toBlob: () => new Promise(r => { sc.draw(); cv.toBlob(r, 'image/jpeg', .93) }) }
}
