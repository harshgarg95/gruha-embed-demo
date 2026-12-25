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
  const up = !corners && img.naturalHeight > img.naturalWidth, W = up ? img.naturalHeight : img.naturalWidth, H = up ? img.naturalWidth : img.naturalHeight, src = canvas(W, H).getContext('2d', { willReadFrequently: true })
  if (up) { src.translate(W, 0); src.rotate(Math.PI / 2); src.drawImage(img, 0, 0); src.setTransform(1, 0, 0, 1, 0, 0) } else src.drawImage(img, 0, 0)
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
  } else { const k = Math.min(1, 1400 / Math.max(W, H)); w = Math.round(W * k); h = Math.round(H * k); const c = canvas(w, h).getContext('2d', { willReadFrequently: true }); c.imageSmoothingQuality = 'high'; c.drawImage(src.canvas, 0, 0, w, h); d = c.getImageData(0, 0, w, h).data }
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
    this.camH = CAM_H; this.pos = [0, 2]; this.yaw = room.yaw || 0; this.L = 1.83; this.Wd = 1.22; this.tex = null; this.others = []; this.gone = false
    const s = []; for (let i = 0; i < N; i += 37) if (this.vis[i] > .8) s.push(this.light[i]); s.sort((a, b) => a - b); this.ref = s[s.length >> 1] || .5
  }
  local (a, c, it = this) { const t = it.yaw, x = a - it.pos[0], y = c - it.pos[1]; return [x * Math.cos(t) + y * Math.sin(t), -x * Math.sin(t) + y * Math.cos(t)] }
  world (s, r, it = this) { const t = it.yaw; return [it.pos[0] + s * Math.cos(t) - r * Math.sin(t), it.pos[1] + s * Math.sin(t) + r * Math.cos(t)] }
  outline (it = this) { return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const p = this.world(a * it.L / 2, b * it.Wd / 2, it); return toPhoto(this.g, this.camH, p[0], p[1]) }) }
  hit (x, y, it = this) { if (this.gone) return false; const q = toFloor(this.g, this.camH, x, y); if (!q) return false; const [s, r] = this.local(q[0], q[1], it); return Math.abs(s) < it.L / 2 + .15 && Math.abs(r) < it.Wd / 2 + .15 }
  seen () { let n = 0, v = 0; for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { const p = this.world((i / 8 - .5) * this.L * .96, (j / 6 - .5) * this.Wd * .96), q = toPhoto(this.g, this.camH, p[0], p[1]); n++; if (q && q[0] >= 0 && q[1] >= 0 && q[0] < this.w && q[1] < this.h) v += this.vis[(q[1] | 0) * this.w + (q[0] | 0)] } return v / n }
  autoPlace () { // the spot with the most open floor, nearest the middle of the photo
    let best = -9, at = null
    for (let y = this.h * .4; y < this.h; y += this.h / 28) for (let x = this.w * .1; x < this.w * .95; x += this.w / 24) {
      const q = toFloor(this.g, this.camH, x, y); if (!q || q[1] > 7) continue
      this.pos = q; const s = this.seen() - .18 * Math.abs(x / this.w - .5) - .03 * q[1]; if (s > best) { best = s; at = q }
    }
    this.pos = at || toFloor(this.g, this.camH, this.w / 2, this.h * .85) || [0, 2]
  }
  setScale (camH) { const k = camH / this.camH; for (const it of [this, ...this.others]) it.pos = [it.pos[0] * k, it.pos[1] * k]; this.camH = camH }
  draw () {
    const { w, h, vis, light, camH } = this, src = this.room.data, out = this.cx.createImageData(w, h), d = out.data; d.set(src)
    if (!this.gone) for (const it of [...this.others, this]) {
      const tex = it.tex; if (!tex) continue; const ct = Math.cos(it.yaw), st = Math.sin(it.yaw), hl = it.L / 2, hw = it.Wd / 2, P = tex[0].w / it.L
      const q = this.outline(it), all = q.every(Boolean), xs = q.map(p => p && p[0]), ys = q.map(p => p && p[1]), x0 = all ? Math.max(0, Math.floor(Math.min(...xs)) - 2) : 0, x1 = all ? Math.min(w - 1, Math.ceil(Math.max(...xs)) + 2) : w - 1, y0 = all ? Math.max(0, Math.floor(Math.min(...ys)) - 2) : 0, y1 = all ? Math.min(h - 1, Math.ceil(Math.max(...ys)) + 2) : h - 1
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = y * w + x, al0 = vis[i]; if (al0 < .02) continue
        const A = this.a[i] * camH - it.pos[0], C = this.c[i] * camH - it.pos[1]; if (A !== A) continue
        const s = A * ct + C * st, r = -A * st + C * ct; if (Math.abs(s) > hl + .1 || Math.abs(r) > hw + .1) continue
        const iy = y + 1 < h ? i + w : i - w, sg = y + 1 < h ? 1 : -1, ix = x + 1 < w ? i + 1 : i - 1
        const ax = (this.a[ix] - this.a[i]) * camH, cx = (this.c[ix] - this.c[i]) * camH; let ay = (this.a[iy] - this.a[i]) * camH * sg, cy = (this.c[iy] - this.c[i]) * camH * sg; if (ay !== ay) { ay = 0; cy = 0 }
        const sx = ax * ct + cx * st, rx = -ax * st + cx * ct, sy = ay * ct + cy * st, ry = -ay * st + cy * ct
        const cov = Math.min(1, Math.max(0, (hl - Math.abs(s)) / (Math.abs(sx) + Math.abs(sy) + 1e-6) + .5)) * Math.min(1, Math.max(0, (hw - Math.abs(r)) / (Math.abs(rx) + Math.abs(ry) + 1e-6) + .5)); if (cov <= 0) continue
        const fw = Math.hypot(ax, cx), fd = Math.hypot(ay, cy), n = Math.max(1, Math.min(5, Math.round(fd / fw))), lv = Math.max(0, Math.min(tex.length - 1, Math.round(Math.log2(Math.max(1, Math.max(fw, fd / n) * P))))), T = tex[lv]
        let R = 0, G = 0, B = 0
        for (let k = 0; k < n; k++) {
          const o = (k + .5) / n - .5, u = Math.max(0, Math.min(T.w - 1.001, ((s + sy * o) / it.L + .5) * T.w - .5)), v = Math.max(0, Math.min(T.h - 1.001, (.5 - (r + ry * o) / it.Wd) * T.h - .5)), a = u | 0, b = v | 0, fx = u - a, fy = v - b, j = (b * T.w + a) * 4, e = j + T.w * 4, w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy
          R += T.d[j] * w0 + T.d[j + 4] * w1 + T.d[e] * w2 + T.d[e + 4] * w3; G += T.d[j + 1] * w0 + T.d[j + 5] * w1 + T.d[e + 1] * w2 + T.d[e + 5] * w3; B += T.d[j + 2] * w0 + T.d[j + 6] * w1 + T.d[e + 2] * w2 + T.d[e + 6] * w3
        }
        const lit = Math.min(1.12, .45 + .55 * Math.max(.6, Math.min(1.25, light[i] / this.ref))) * (.78 + .22 * Math.min(1, this.ref / .5)) / n, al = al0 * cov, j = i * 4
        d[j] = d[j] * (1 - al) + R * lit * al; d[j + 1] = d[j + 1] * (1 - al) + G * lit * al; d[j + 2] = d[j + 2] * (1 - al) + B * lit * al
      }
    }
    this.cx.putImageData(out, 0, 0)
  }
}

const CSS = `.p-wrap{position:relative;border-radius:12px;overflow:hidden;background:#eee;line-height:0;user-select:none;-webkit-user-select:none}
.p-view{width:100%;height:100%;overflow:hidden;scrollbar-width:none}.p-view::-webkit-scrollbar{display:none}.p-view.z{overflow:auto}.p-in{position:relative;width:100%}
.p-in canvas{width:100%;height:auto;display:block;touch-action:pan-y;cursor:default;outline-offset:-3px}.p-view.z canvas{touch-action:pan-x pan-y}.p-in>svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.p-tools{display:flex;gap:4px;flex-wrap:wrap;margin:0 auto 8px}.p-tools button{all:unset;cursor:pointer;box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 10px;border-radius:9px;font-size:13px;font-weight:600;color:#1f2d2b;white-space:nowrap}.p-tools button:hover{background:#f0f3f2}.p-tools button.on{background:#1f2d2b;color:#fff}.p-tools svg{width:17px;height:17px;flex:none}
.p-pop{position:absolute;left:0;top:0;z-index:2;display:flex;flex-direction:column;align-items:center;gap:6px;line-height:1.2;transition:opacity .12s}.p-pop.off{opacity:0;pointer-events:none}
.p-bar,.p-rot{display:flex;align-items:center;gap:2px;background:rgba(24,30,29,.92);color:#fff;border-radius:11px;padding:4px;box-shadow:0 4px 14px rgba(0,0,0,.25)}.p-bar button{all:unset;cursor:pointer;box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 11px;border-radius:8px;font-size:12.5px;font-weight:600;color:#fff;white-space:nowrap}.p-bar button:hover,.p-bar button.on{background:rgba(255,255,255,.18)}.p-bar svg{width:17px;height:17px}
.p-rot{position:relative;padding:5px 14px;margin-top:28px}.p-rot input{-webkit-appearance:none;appearance:none;width:210px;height:28px;margin:0;cursor:pointer;background:linear-gradient(rgba(255,255,255,.6),rgba(255,255,255,.6)) center/calc(100% - 16px) 3px no-repeat,repeating-linear-gradient(90deg,#fff 0 2px,transparent 2px calc((100% - 2px)/8)) 8px 50%/calc(100% - 16px) 10px no-repeat}.p-rot input::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 0 0 3px rgba(255,255,255,.35)}.p-rot input::-moz-range-thumb{width:16px;height:16px;border:0;border-radius:50%;background:#fff;box-shadow:0 0 0 3px rgba(255,255,255,.35)}.p-deg{position:absolute;top:-27px;transform:translateX(-50%);background:rgba(24,30,29,.92);border-radius:6px;padding:4px 8px;font-size:12.5px;font-weight:600;font-variant-numeric:tabular-nums;pointer-events:none}
.p-zpop{position:absolute;left:50%;top:10px;transform:translateX(-50%);z-index:4;display:flex;align-items:center;gap:8px;background:#fff;border-radius:11px;padding:4px 8px;box-shadow:0 4px 16px rgba(0,0,0,.28);line-height:1}.p-zpop button{all:unset;cursor:pointer;width:32px;height:32px;text-align:center;font-size:20px;color:#1f2d2b;border-radius:8px}.p-zpop button:hover{background:#f0f3f2}.p-zpop input{width:150px;accent-color:#1f2d2b;margin:0}
.p-back{all:unset;cursor:pointer;position:absolute;z-index:2;left:50%;top:50%;transform:translate(-50%,-50%);background:#fff;color:#1f2d2b;font-size:14px;font-weight:700;line-height:1.3;padding:11px 18px;border-radius:10px;box-shadow:0 4px 14px rgba(0,0,0,.3);white-space:nowrap}.p-back:focus-visible{outline:2px solid #b08642;outline-offset:2px}.p-lab .p-reset{all:unset;cursor:pointer;float:right;color:#1f2d2b;font-weight:600;text-decoration:underline}.p-lab .p-reset:focus-visible{outline:2px solid #b08642;outline-offset:2px}
.p-tools button:focus-visible,.p-bar button:focus-visible,.p-rot input:focus-visible,.p-cmp:focus-visible{outline:2px solid #e6bd6c;outline-offset:2px}
.p-cmp{position:absolute;inset:0;z-index:3;cursor:ew-resize;touch-action:none}.p-cmp img{pointer-events:none;-webkit-user-drag:none;position:absolute;inset:0;width:100%;height:100%;display:block}.p-cmp i{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:#fff;box-shadow:0 0 5px rgba(0,0,0,.5)}.p-cmp i:after{content:'↔';position:absolute;top:50%;left:50%;width:34px;height:34px;margin:-17px;border-radius:50%;background:#fff;color:#1f2d2b;font:700 17px/34px sans-serif;text-align:center;box-shadow:0 1px 6px rgba(0,0,0,.4)}
.p-cmp span{position:absolute;bottom:9px;background:rgba(24,30,29,.8);color:#fff;font-size:12px;line-height:1.3;padding:5px 9px;border-radius:7px}.p-est{position:absolute;z-index:2;transform:translate(-50%,-50%);background:#1f2d2b;color:#fff;font-size:12px;line-height:1.3;font-weight:600;padding:5px 9px;border-radius:7px;white-space:nowrap;pointer-events:none}
@media(max-width:600px){.p-tools{flex-wrap:nowrap;justify-content:space-between;gap:0}.p-tools button{padding:0 7px;gap:5px;font-size:12.5px}.p-bar,.p-rot{padding:2px}.p-bar button{min-height:32px;padding:0 8px;font-size:12px}.p-rot{padding:3px 10px}.p-rot input{width:190px}.p-pop.rot .p-copy,.p-pop.rot .p-remove{display:none}.p-pop.rot .p-bar{margin-top:28px}.p-pop.rot{flex-direction:row;gap:4px}.p-pop.rot .p-rotate{font-size:0;gap:0}}
@media(min-width:900px){.p-stage{grid-column:1;grid-row:1/-1}}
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
  const el = o.el, img = await loadImage(o.roomUrl)
  const ic = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'
  el.innerHTML = '<style>' + CSS + '</style><div class="p-stage"><div class="p-tools"><button type="button" class="p-compare" aria-pressed="false">' + ic('<path d="M12 3v18M4 6h4M4 6v12h4M20 6h-4M20 6v12h-4"/>') + 'Compare</button><button type="button" class="p-zoom" aria-expanded="false">' + ic('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4M11 8v6M8 11h6"/>') + '<span>Zoom</span></button><button type="button" class="p-scale">' + ic('<path d="M3 15L15 3l6 6L9 21zM7 11l2 2M11 7l2 2"/>') + 'Set room scale</button></div>' +
    '<div class="p-wrap"><div class="p-zpop" style="display:none"><button type="button" class="p-zm" aria-label="Zoom out">−</button><input class="p-zr" type="range" min="1" max="3" step="0.05" value="1" aria-label="Zoom"><button type="button" class="p-zp" aria-label="Zoom in">+</button></div><div class="p-view"><div class="p-in"><canvas role="img" tabindex="0" aria-label="Your room with the rug placed on the floor. Use the arrow keys to move the rug."></canvas><svg></svg><div class="p-est" style="display:none"></div>' +
    '<div class="p-pop off"><div class="p-rot" style="display:none"><input type="range" min="-180" max="180" step="1" aria-label="Turn the rug"><span class="p-deg"></span></div><div class="p-bar"><button type="button" class="p-rotate" aria-expanded="false">' + ic('<path d="M20 12a8 8 0 1 1-2.5-5.8M20 3v4.500h-4.500"/>') + 'Rotate</button><button type="button" class="p-copy">' + ic('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V4h11v1"/>') + 'Copy</button><button type="button" class="p-remove">' + ic('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>') + 'Remove</button></div></div><button type="button" class="p-back" style="display:none">+ Add the rug back</button>' +
    '<div class="p-cmp" style="display:none" tabindex="0" role="slider" aria-label="Compare before and after" aria-valuemin="0" aria-valuemax="100"><img alt="" draggable="false"><i></i><span style="left:9px">Before</span><span style="right:9px">With the rug</span></div></div></div><div class="p-tip">Drag the rug to move it, the round handle to turn it</div></div></div>' +
    '<div class="p-side"><div class="p-main"><div class="p-lab">Size<button type="button" class="p-reset">Reset position</button></div><div class="p-sizes"></div>' +
    '<div class="p-size"><span class="p-note"></span> <button type="button" class="p-meas"></button></div></div>' +
    '<div class="p-m" style="display:none"><b>Set the size from your room</b><p class="p-help"></p><div class="p-kinds"><button type="button" class="p-s" data-k="door">Door</button><button type="button" class="p-s" data-k="tile">Floor tile</button><button type="button" class="p-s" data-k="floor">Anything on the floor</button></div>' +
    '<label class="p-read" style="display:block">Its real length <input type="number" min="1" step="any" inputmode="decimal"> <select aria-label="Unit"><option value="0.3048">ft</option><option value="0.0254">in</option><option value="0.01">cm</option></select></label><div class="p-read p-now" aria-live="polite"></div><button type="button" class="p-go">Use this size</button><button type="button" class="p-lnk p-cancel">Cancel</button></div></div>'
  const $ = s => el.querySelector(s), cv = $('canvas'), svg = $('.p-in>svg'), sc = new Scene(cv, img, o.room, o.mask, o.small ? 1000 : 1280)
  let prod = o.product; sc.tex = o.tex
  function chips () { const box = $('.p-sizes'); box.textContent = ''; prod.sizes.forEach((s, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'p-s'; b.textContent = s.label; b.onclick = () => setSize(i); box.appendChild(b) }) }
  const wide = !o.small && innerWidth >= 900, ratio = (sc.w / sc.h).toFixed(4), view = $('.p-view'), inn = $('.p-in'), pop = $('.p-pop')
  $('.p-wrap').style.cssText = 'margin:0 auto;aspect-ratio:' + ratio + ';max-width:calc(' + (wide ? 74 : 60) + 'vh * ' + ratio + ')'; $('.p-tools').style.maxWidth = $('.p-wrap').style.maxWidth
  svg.setAttribute('viewBox', '0 0 ' + sc.w + ' ' + sc.h)
  let cur = 0, dirty = false, scaled = !!o.scale, rot0 = sc.yaw, turn = 0, mode = null, pts = null, kind = 'door', sel = true, zoom = 1, busy = false, knob = null, knobAt = -1, home = null, lines = true
  if (o.scale) sc.camH = o.scale
  const draw = () => { if (dirty) return; dirty = true; requestAnimationFrame(() => { dirty = false; sc.draw(); over(); if (o.onDraw) o.onDraw() }) }
  const slider = $('.p-rot input')
  function setTurn (deg) { deg = Math.round(((deg + 180) % 360 + 360) % 360 - 180); if (deg === -180) deg = 180; turn = deg; slider.value = deg; $('.p-deg').textContent = deg + '°'; $('.p-deg').style.left = 'calc(' + (deg + 180) / 3.6 + '% + ' + (22 - (deg + 180) * 44 / 360).toFixed(1) + 'px)'; sc.yaw = rot0 + deg * Math.PI / 180; draw() }
  function setSize (i) {
    cur = Math.max(0, Math.min(prod.sizes.length - 1, i || 0)); sc.L = prod.sizes[cur].l; sc.Wd = prod.sizes[cur].w; chips()
    Array.prototype.forEach.call(el.querySelectorAll('.p-sizes .p-s'), (b, k) => { b.classList.toggle('on', k === cur); b.setAttribute('aria-pressed', k === cur) })
    if (sc.gone) { sc.gone = false; sel = true; $('.p-back').style.display = 'none' } draw(); tell()
  }
  // More than one rug: the selected one lives in the scene itself, the rest wait in sc.others
  let quiet = false; const list = () => sc.gone ? [] : [...sc.others.map(s => ({ p: s.p, size: s.cur })), { p: prod, size: cur, active: true }]
  function tell () { if (!quiet && o.onChange) o.onChange(list()) }
  const batch = f => { quiet = true; try { f() } finally { quiet = false } tell() }
  const stash = () => ({ pos: sc.pos.slice(), yaw: sc.yaw, L: sc.L, Wd: sc.Wd, cur, turn, rot0, home, p: prod, tex: sc.tex })
  function load (s) { batch(() => { sc.pos = s.pos.slice(); rot0 = s.rot0; home = s.home; prod = s.p; sc.tex = s.tex; setSize(s.cur); setTurn(s.turn) }) }
  function swap (i) { const [s] = sc.others.splice(i, 1); sc.others.push(stash()); sel = true; if (o.onPick) o.onPick(); load(s) }
  function add (p, tex, size) {
    if (sc.others.length > 4) return false
    if (sc.gone) { batch(() => { prod = p; sc.tex = tex; setSize(size); $('.p-reset').onclick() }); return true }
    const from = stash(); sc.others.push(from); prod = p; sc.tex = tex; batch(() => setSize(size)); let best = [-1, from.pos]
    const dx = (from.L + sc.L) / 2 + .15, dy = (from.Wd + sc.Wd) / 2 + .15
    for (const [x, y] of [[1, 0], [-1, 0], [0, -1], [0, 1]]) { sc.pos = sc.world(x * dx, y * dy, from); const s = sc.seen(); if (s > best[0]) best = [s, sc.pos] }
    if (best[0] < .35) best[1] = [from.pos[0] + .35, from.pos[1] - .2]
    sc.pos = best[1]; home = { pos: sc.pos.slice(), cam: sc.camH }; sel = true; openRot(false); draw(); return true
  }
  function replace (p, tex, size) { if (sc.gone) return add(p, tex, size); sel = true; batch(() => { prod = p; sc.tex = tex; setSize(size) }); return true }
  function remove () { if (sc.gone) return; openRot(false); if (sc.others.length) { sel = true; load(sc.others.pop()) } else { sc.gone = true; $('.p-back').style.display = ''; draw(); tell() } }
  function removeAt (i) { if (i >= sc.others.length) return remove(); sc.others.splice(i, 1); draw(); tell() }
  function note () { $('.p-note').textContent = scaled ? 'Size set from your room.' : o.room.sure ? 'Size is estimated from your photo.' : 'Size is a rough estimate for this photo.'; $('.p-meas').textContent = scaled ? 'Set it again' : 'Make it more exact' }
  // measuring: two handles on something whose length is known
  const R = () => 13 * sc.w / (cv.clientWidth || sc.w)
  function over () {
    $('.p-est').style.display = 'none'; if (mode !== 'measure') return tools()
    pop.classList.add('off'); knob = null
    const r = R(), [a, b] = pts, t = (p, i) => `<text x="${p[0] + r * 1.25}" y="${p[1] - r * .7}" font-size="${r * 1.2}" font-weight="700" font-family="sans-serif" fill="#fff" stroke="#1f2d2b" stroke-width="${r / 4}" paint-order="stroke">${'AB'[i]}</text><circle cx="${p[0]}" cy="${p[1]}" r="${r}" fill="rgba(255,255,255,.25)" stroke="#fff" stroke-width="${r / 4}"/><circle cx="${p[0]}" cy="${p[1]}" r="${r}" fill="none" stroke="#b08642" stroke-width="${r / 8}"/><circle cx="${p[0]}" cy="${p[1]}" r="${r / 7}" fill="#b08642"/>`
    svg.innerHTML = `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#fff" stroke-width="${r / 3}"/><line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#b08642" stroke-width="${r / 6}"/>` + t(a, 0) + t(b, 1)
    const m = measured(), est = $('.p-est'); est.style.display = m ? '' : 'none'; if (m) { est.textContent = 'Reads ' + feet(m); est.style.left = Math.max(20, Math.min(80, (a[0] + b[0]) / 2 / sc.w * 100)) + '%'; est.style.top = Math.max(6, (a[1] + b[1]) / 2 / sc.h * 100 - (Math.abs(a[1] - b[1]) < 3 * r ? 9 : 0)) + '%' }
    $('.p-now').textContent = m ? 'The app currently reads this as ' + feet(m) + '.' : 'Put ' + (kind === 'door' ? 'the lower point' : 'both points') + ' on the floor.'
  }
  // Selected rug: outline, a round handle that turns it on the spot, and a small bar beside it
  function tools () {
    const q = sc.outline(), ok = sel && !sc.gone && mode === null && q.every(Boolean); knob = null
    if (!ok) { svg.innerHTML = ''; pop.classList.add('off'); return }
    const r = R(), pad = r * 1.3, inside = p => p && p[0] > pad && p[1] > pad && p[0] < sc.w - pad && p[1] < sc.h - pad
    const spots = [0, 1, 2, 3, 4, 5, 6, 7].map(i => { const [s, u] = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [1, 0], [0, 1], [-1, 0]][i], w = sc.world(s * sc.L / 2, u * sc.Wd / 2); return toPhoto(sc.g, sc.camH, w[0], w[1]) })
    if (!(busy && knobAt >= 0)) { let best = -1e9; knobAt = -1; spots.forEach((p, i) => { if (inside(p)) { const s = p[1] - (i > 3 ? sc.h * .12 : 0); if (s > best) { best = s; knobAt = i } } }) }
    if (knobAt >= 0 && spots[knobAt]) knob = [Math.max(pad, Math.min(sc.w - pad, spots[knobAt][0])), Math.max(pad, Math.min(sc.h - pad, spots[knobAt][1]))]
    const line = q.map(p => p.map(v => v.toFixed(1)).join(',')).join(' '), k = r * .5
    svg.innerHTML = (lines ? `<polygon points="${line}" fill="none" stroke="rgba(24,30,29,.45)" stroke-width="${r / 3.2}" stroke-linejoin="round"/><polygon points="${line}" fill="none" stroke="#fff" stroke-width="${r / 6}" stroke-linejoin="round"/>` : '') + (knob ? `<g transform="translate(${knob[0]},${knob[1]})"><circle r="${r}" fill="#fff" stroke="#1f2d2b" stroke-width="${r / 8}"/><path d="M${k} 0A${k} ${k} 0 1 1 ${k * .5} ${-k * .87}M${k * .62} ${-k * 1.35}L${k * .5} ${-k * .87}L${0} ${-k * .75}" fill="none" stroke="#1f2d2b" stroke-width="${r / 6}" stroke-linecap="round" stroke-linejoin="round"/></g>` : '')
    pop.classList.toggle('off', busy); if (busy) return
    const f = cv.clientWidth / sc.w, xs = q.map(p => Math.max(0, Math.min(sc.w, p[0])) * f), top = Math.max(0, Math.min(...q.map(p => p[1]))) * f, bw = pop.offsetWidth, bh = pop.offsetHeight, L = view.scrollLeft, T = view.scrollTop
    pop.style.left = Math.max(L + 6, Math.min(L + view.clientWidth - bw - 6, (Math.min(...xs) + Math.max(...xs)) / 2 - bw / 2)) + 'px'; 
    const vh = view.clientHeight, bot = Math.min(sc.h, Math.max(...q.map(p => p[1]))) * f, mid = (toPhoto(sc.g, sc.camH, sc.pos[0], sc.pos[1]) || [0, sc.h / 2])[1] * f, up = top - bh - 10, dn = bot + R() * f + 6
    pop.style.top = (up >= T + 6 && up <= T + vh - bh - 6 ? up : dn >= T + 6 && dn <= T + vh - bh - 6 ? dn : mid - T > vh / 2 ? T + 6 : T + vh - bh - 6) + 'px'
  }
  function openRot (on) { pop.classList.toggle('rot', on); $('.p-rot').style.display = on ? '' : 'none'; $('.p-rotate').classList.toggle('on', on); $('.p-rotate').setAttribute('aria-expanded', on); over() }
  $('.p-rotate').onclick = () => openRot($('.p-rot').style.display === 'none')
  $('.p-copy').onclick = () => add(prod, sc.tex, cur); $('.p-remove').onclick = remove; $('.p-back').onclick = () => { if (o.onPick) o.onPick(); setSize(cur); $('.p-reset').onclick() }
  $('.p-reset').onclick = () => { if (sc.gone) return; sc.pos = home ? home.pos.map(v => v * sc.camH / home.cam) : sc.pos; setTurn(0) }
  function setZoom (z) {
    z = Math.max(1, Math.min(3, z)); const f0 = cv.clientWidth / sc.w, c = zoom > 1 ? [(view.scrollLeft + view.clientWidth / 2) / f0, (view.scrollTop + view.clientHeight / 2) / f0] : (!sc.gone && toPhoto(sc.g, sc.camH, sc.pos[0], sc.pos[1])) || [sc.w / 2, sc.h / 2]
    zoom = z; view.classList.toggle('z', z > 1); inn.style.width = z * 100 + '%'; $('.p-zr').value = z; zoomLit()
    const f = cv.clientWidth / sc.w; view.scrollLeft = c[0] * f - view.clientWidth / 2; view.scrollTop = c[1] * f - view.clientHeight / 2; over()
  }
  const zoomOpen = () => $('.p-zpop').style.display !== 'none', zoomLit = () => { $('.p-zoom').classList.toggle('on', zoomOpen() || zoom > 1); $('.p-zoom').setAttribute('aria-expanded', zoomOpen()) }
  $('.p-zoom').onclick = () => { $('.p-zpop').style.display = zoomOpen() ? 'none' : ''; $('.p-tip').style.display = 'none'; zoomLit() }
  $('.p-zr').oninput = e => setZoom(Number(e.target.value)); $('.p-zm').onclick = () => setZoom(zoom - .25); $('.p-zp').onclick = () => setZoom(zoom + .25)
  view.addEventListener('scroll', () => { if (!busy) over() }, { passive: true })
  // Compare: the original photo slides over the result
  const cmp = $('.p-cmp'), split = v => { v = Math.max(0, Math.min(100, v)); cmp.dataset.v = v; cmp.querySelector('img').style.clipPath = 'inset(0 ' + (100 - v) + '% 0 0)'; cmp.querySelector('i').style.left = v + '%'; cmp.setAttribute('aria-valuenow', Math.round(v)) }
  function compare (on) { if (on && mode === 'measure') measure(false); mode = on ? 'compare' : null; $('.p-back').style.display = sc.gone && !on ? '' : 'none'; if (on) { cmp.querySelector('img').src = o.roomUrl; split(50) } cmp.style.display = on ? '' : 'none'; $('.p-tip').style.display = 'none'; $('.p-compare').classList.toggle('on', on); $('.p-compare').setAttribute('aria-pressed', on); over() }
  $('.p-compare').onclick = () => compare(mode !== 'compare'); $('.p-scale').onclick = () => measure(mode !== 'measure')
  const slide = e => { const b = cmp.getBoundingClientRect(); split((e.clientX - b.left) * 100 / b.width) }
  cmp.addEventListener('pointerdown', e => { cmp.setPointerCapture(e.pointerId); slide(e) }); cmp.addEventListener('pointermove', e => { if (cmp.hasPointerCapture(e.pointerId)) slide(e) })
  cmp.addEventListener('keydown', e => { const d = { ArrowLeft: -5, ArrowRight: 5 }[e.key]; if (d) { e.preventDefault(); split(Number(cmp.dataset.v) + d) } })
  const measured = () => { const foot = pts[0][1] > pts[1][1] ? pts[0] : pts[1], top = foot === pts[0] ? pts[1] : pts[0], m = kind === 'door' ? uprightHeight(sc.g, sc.camH, top, foot) : floorLength(sc.g, sc.camH, pts[0], pts[1]); return m > .05 && m < 30 ? m : null }
  function setKind (k) {
    kind = k; Array.prototype.forEach.call(el.querySelectorAll('.p-kinds .p-s'), b => b.classList.toggle('on', b.dataset.k === k))
    const w = sc.w, h = sc.h; pts = k === 'door' ? [[w * .5, h * .25], [w * .5, h * .65]] : [[w * .38, h * .85], [w * .62, h * .85]]
    $('.p-help').textContent = k === 'door' ? 'Drag one point to the top of the door and the other to its bottom, on the floor. Most doors are about 7 ft.' : k === 'tile' ? 'Drag the points to two corners along one tile edge. Common tiles are 2 ft (60 cm). Several tiles in a row is more exact.' : 'Drag the points to both ends of something on the floor you know or have measured, such as the front of a sofa or bed.'
    $('.p-m input').value = k === 'door' ? 7 : k === 'tile' ? 2 : ''; $('.p-m select').selectedIndex = 0; over()
  }
  function measure (on) { if (on && mode === 'compare') compare(false); $('.p-scale').classList.toggle('on', on); mode = on ? 'measure' : null; $('.p-back').style.display = sc.gone && !on ? '' : 'none'; $('.p-m').style.display = on ? 'block' : 'none'; $('.p-main').style.display = on ? 'none' : ''; $('.p-tip').style.display = 'none'; if (on) setKind(kind); else over(); if (o.onMode) o.onMode(!!on) }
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
  // touch: a finger on the rug (or a handle) moves it; anywhere else still scrolls the panel
  const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * sc.w / r.width, (e.clientY - r.top) * sc.h / r.height] }
  const angle = p => { const q = toFloor(sc.g, sc.camH, p[0], p[1]); return q ? Math.atan2(q[1] - sc.pos[1], q[0] - sc.pos[0]) : null }
  const grab = p => { if (mode === 'compare') return null; if (knob && Math.hypot(knob[0] - p[0], knob[1] - p[1]) < R() * 1.7) { const a = angle(knob); if (a !== null) return { spin: a - sc.yaw, off: [knob[0] - p[0], knob[1] - p[1]] } } if (mode === 'measure') { const d = pts.map(q => Math.hypot(q[0] - p[0], q[1] - p[1])), i = d[0] < d[1] ? 0 : 1; return d[i] < R() * 2.6 ? { h: i, off: [pts[i][0] - p[0], pts[i][1] - p[1]] } : null } if (!sc.hit(p[0], p[1])) return null; const q = toFloor(sc.g, sc.camH, p[0], p[1]); return { off: [sc.pos[0] - q[0], sc.pos[1] - q[1]] } }
  const other = p => { if (mode || sc.hit(p[0], p[1])) return -1; for (let i = sc.others.length - 1; i >= 0; i--) if (sc.hit(p[0], p[1], sc.others[i])) return i; return -1 }
  let held = null, off = null; const fingers = new Map(); let twist = null
  cv.addEventListener('touchstart', e => { if (e.touches.length > 1 || grab(at(e.touches[0])) || other(at(e.touches[0])) >= 0) e.preventDefault() }, { passive: false })
  cv.addEventListener('pointerdown', e => {
    const p = at(e); fingers.set(e.pointerId, p); try { cv.setPointerCapture(e.pointerId) } catch (x) {}
    if (fingers.size === 2 && mode !== 'measure') { const [a, b] = [...fingers.values()]; twist = { a: Math.atan2(b[1] - a[1], b[0] - a[0]), t: turn }; held = null; busy = true } else { held = grab(p); if (!held) { const i = other(p); if (i >= 0) { swap(i); held = grab(p) } } }
    if (mode !== 'measure') { const on = !!held || !!twist; if (on) sel = true; busy = on; off = on ? null : [e.clientX, e.clientY]; if (!on && zoom > 1 && e.pointerType === 'mouse') held = { pan: [e.clientX + view.scrollLeft, e.clientY + view.scrollTop] }; over() }
    if (held) { cv.style.cursor = 'grabbing'; $('.p-tip').style.display = 'none' }
  })
  cv.addEventListener('pointermove', e => {
    const p = at(e); if (!fingers.has(e.pointerId)) { cv.style.cursor = grab(p) || other(p) >= 0 ? 'grab' : 'default'; return } fingers.set(e.pointerId, p)
    if (twist && fingers.size === 2) { const [a, b] = [...fingers.values()]; setTurn(twist.t - (Math.atan2(b[1] - a[1], b[0] - a[0]) - twist.a) * 180 / Math.PI); return }
    if (!held) return
    if (held.pan) { view.scrollLeft = held.pan[0] - e.clientX; view.scrollTop = held.pan[1] - e.clientY; return }
    if (held.spin !== undefined) { const a = angle([p[0] + held.off[0], p[1] + held.off[1]]); if (a !== null) setTurn((a - held.spin - rot0) * 180 / Math.PI); return }
    if (mode === 'measure') { pts[held.h] = [Math.max(0, Math.min(sc.w, p[0] + held.off[0])), Math.max(0, Math.min(sc.h, p[1] + held.off[1]))]; over(); return }
    const q = toFloor(sc.g, sc.camH, p[0], p[1]); if (!q || q[1] > 14) return
    sc.pos = [q[0] + held.off[0], q[1] + held.off[1]]; draw()
  })
  const up = e => { fingers.delete(e.pointerId); if (off && e.type === 'pointerup' && Math.hypot(e.clientX - off[0], e.clientY - off[1]) < 6) { sel = false; over() } off = null; if (fingers.size < 2) twist = null; held = null; cv.style.cursor = 'default'; if (!fingers.size && busy) { busy = false; over() } }
  cv.addEventListener('keydown', e => { const d = { ArrowLeft: [-.1, 0], ArrowRight: [.1, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1] }[e.key]; if (e.key === 'Delete' && !mode && sel) { e.preventDefault(); return remove() } if (d && !mode && !sc.gone) { e.preventDefault(); sc.pos = [sc.pos[0] + d[0], sc.pos[1] + d[1]]; sel = true; draw() } })
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up)
  setSize(o.start || 0); if (sc.w && Math.abs(rot0) > Math.PI / 4) rot0 = 0
  setTurn(0); { const y = sc.yaw; let best = [-1, 0]; for (const t of [0, 90]) { sc.yaw = rot0 + t * Math.PI / 180; sc.autoPlace(); const s = sc.seen() + (t ? 0 : .12); if (s > best[0]) best = [s, t] } rot0 += best[1] * Math.PI / 180; setTurn(0); sc.autoPlace(); home = { pos: sc.pos.slice(), cam: sc.camH } }
  if (o.items && o.items.length) { sc.others = o.items.slice(0, -1).map(s => ({ ...s, pos: s.pos.slice(), yaw: s.rot0 + s.turn * Math.PI / 180, L: s.p.sizes[s.cur].l, Wd: s.p.sizes[s.cur].w })); load(o.items[o.items.length - 1]) }
  note(); draw()
  return { scene: sc, measure, compare, add, replace, removeAt, list, select: i => { if (i < sc.others.length) swap(i); else { sel = true; over() } }, size: setSize, outlines: v => { if (v !== undefined) { lines = v; over() } return lines }, redraw: over,
    snapshot: () => ({ camH: sc.camH, items: sc.gone ? [] : [...sc.others, stash()].map(s => ({ pid: s.p.id, cur: s.cur, pos: s.pos.slice(), rot0: s.rot0, turn: s.turn, home: s.home })) }),
    state: () => ({ pos: sc.pos.slice(), turn, size: cur, camH: sc.camH, seen: sc.seen(), sure: o.room.sure, pitch: o.room.pitch, mode, pts, yaw0: rot0, knob, zoom, sel, rugs: sc.gone ? 0 : 1 + sc.others.length }), toBlob: () => new Promise(r => { sc.draw(); cv.toBlob(r, 'image/jpeg', .93) }) }
}
