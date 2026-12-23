/* Gruha "place it": floor geometry from a relative depth map. Pure functions, no DOM, no network.
 * The model gives relative INVERSE depth D (bigger = closer), true up to scale and an unknown offset b.
 * Any flat surface is linear in the image: D = p . ray + b. The floor is the strongest downward plane;
 * b is solved by requiring walls to stand at right angles to it, with a mild preference for ordinary
 * phone tilts. Real-world size then needs ONE length: an assumed camera height, or one the shopper sets. */
export const CAM_H = 1.40            // metres, a phone held at chest height
export const FOV_LONG = 67           // degrees across the long side, typical main phone camera
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1e-9; return [a[0] / l, a[1] / l, a[2] / l] }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

function solve3 (r0, r1, r2, d0, d1, d2) {
  const c = cross(r1, r2), det = dot(r0, c); if (Math.abs(det) < 1e-7) return null
  const c1 = cross(r2, r0), c2 = cross(r0, r1)
  return [0, 1, 2].map(i => (d0 * c[i] + d1 * c1[i] + d2 * c2[i]) / det)
}
function rng (s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

export function findPlanes (D, dw, dh, fx, fy, seed) {
  const st = Math.max(1, Math.round(Math.max(dw, dh) / 110)), R = [], d = [], V = [], gw = Math.ceil(dw / st), gh = Math.ceil(dh / st)
  for (let v = 0; v < dh; v += st) for (let u = 0; u < dw; u += st) { R.push([(u + .5 - dw / 2) / fx, (v + .5 - dh / 2) / fy, 1]); d.push(D[v * dw + u]); V.push(v / dh) }
  const N = d.length, left = new Uint8Array(N).fill(1), rnd = rng(seed || 7), out = [], TH = .012, rx = Math.max(2, gw * .22 | 0), ry = Math.max(2, gh * .22 | 0)
  for (let k = 0; k < 7; k++) {
    const idx = []; for (let i = 0; i < N; i++) if (left[i]) idx.push(i)
    if (idx.length < .04 * N) break
    let best = 0, bp = null
    const near = i => { for (let t = 0; t < 8; t++) { const x = i % gw + ((rnd() * 2 - 1) * rx | 0), y = (i / gw | 0) + ((rnd() * 2 - 1) * ry | 0); if (x >= 0 && y >= 0 && x < gw && y < gh && left[y * gw + x]) return y * gw + x } return -1 }
    for (let t = 0; t < 600; t++) {
      const i = idx[rnd() * idx.length | 0], j = near(i), l = near(i); if (j < 0 || l < 0) continue
      const p = solve3(R[i], R[j], R[l], d[i], d[j], d[l]); if (!p) continue
      let c = 0; for (let q = 0; q < idx.length; q += 2) { const m = idx[q]; if (Math.abs(d[m] - dot(R[m], p)) < TH) c++ }
      if (c > best) { best = c; bp = p }
    }
    if (!bp) break
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], y = [0, 0, 0], inl = []
    for (const m of idx) if (Math.abs(d[m] - dot(R[m], bp)) < TH) { inl.push(m); for (let a = 0; a < 3; a++) { y[a] += R[m][a] * d[m]; for (let b = 0; b < 3; b++) A[a][b] += R[m][a] * R[m][b] } }
    const p = solve3(A[0], A[1], A[2], y[0], y[1], y[2]) || bp, vs = inl.map(m => V[m]).sort((a, b) => a - b)
    out.push({ w: inl.length / N, p, mid: vs[vs.length >> 1] || 0 }); for (const m of inl) left[m] = 0
  }
  return out
}

/* -> { ok, n, p, b, pitch, walls, yaw, sure } ; W,H = photo size, D = dw x dh map covering all of it */
export function analyse (raw, dw, dh, W, H, fovLong) {
  const s = Array.from(raw).sort((a, b) => a - b), top = s[Math.floor(s.length * .99)] || 1, D = Float32Array.from(raw, x => x / top)
  const f = (Math.max(W, H) / 2) / Math.tan((fovLong || FOV_LONG) * Math.PI / 360), fx = f * dw / W, fy = f * dh / H
  let best = null
  for (const seed of [7, 19, 41]) {
    const P = findPlanes(D, dw, dh, fx, fy, seed)
    const fl = P.filter(q => q.p[1] > .25 && q.p[1] > 1.5 * Math.abs(q.p[0]) && q.mid > .55 && q.w > .03).sort((a, b) => b.w - a.w)
    if (!fl.length) continue
    const F = fl[0], walls = P.filter(q => q !== F && q.w > .04 && Math.abs(q.p[1]) < .6 * Math.max(F.p[1], .1)), W0 = walls.reduce((a, q) => a + q.w, 0)
    for (let b = -1; b <= .6; b += .0025) {
      const m = [F.p[0], F.p[1], F.p[2] - b], n = norm(m), pitch = Math.atan2(n[2], n[1]) * 180 / Math.PI
      if (n[1] < .7 || pitch < -4 || pitch > 42) continue
      let c = 0; for (const q of walls) c += q.w * dot(norm([q.p[0], q.p[1], q.p[2] - b]), n) ** 2
      const right = W0 ? c / W0 : 0, cost = right + .012 * ((pitch - 11) / 12) ** 2 + (W0 ? 0 : .05)
      if (!best || cost < best.cost) best = { cost, right, n, p: m, b, pitch, walls, floor: F.w }
    }
  }
  if (!best) return { ok: false }
  const { ux, vz } = basis(best.n)
  // The rug starts square to the room: the wall direction most of the walls agree on, folded to +-45 degrees.
  const dir = best.walls.map(q => { const m = norm([q.p[0], q.p[1], q.p[2] - best.b]), h = Math.hypot(dot(m, vz), dot(m, ux)), up = Math.abs(dot(m, best.n)); return { a: Math.atan2(dot(m, vz), dot(m, ux)), w: q.w * h * Math.max(0, 1 - up * 3) } })
  const off = (a, b) => { const d = 4 * (a - b); return Math.atan2(Math.sin(d), Math.cos(d)) / 4 }, vote = a => dir.reduce((s, q) => s + q.w * Math.exp(-((off(q.a, a) / .1) ** 2)), 0)
  let yaw = 0, top1 = .02; for (const q of dir) { const v = vote(q.a); if (v > top1) { top1 = v; let s = 0, w = 0; for (const r of dir) { const o = off(r.a, q.a), k = r.w * Math.exp(-((o / .1) ** 2)); s += o * k; w += k } yaw = off(q.a + s / w, 0) } }
  return { ok: true, n: best.n, p: best.p, b: best.b, D, dw, dh, pitch: best.pitch, walls: best.walls.length, right: best.right, floor: best.floor,
    yaw, sure: best.walls.length > 0 && best.right < .03 && best.pitch > -2, f, W, H }
}
export function basis (n) { const e = [1, 0, 0], k = dot(e, n), ux = norm([e[0] - k * n[0], e[1] - k * n[1], e[2] - k * n[2]]); let vz = cross(ux, n); if (vz[2] < 0) vz = vz.map(x => -x); return { ux, vz } }
export const ray = (g, x, y) => [(x - g.W / 2) / g.f, (y - g.H / 2) / g.f, 1]
/* photo pixel -> floor position in metres (null above the horizon) */
export function toFloor (g, camH, x, y) { const q = ray(g, x, y), d = dot(q, g.n); if (d < .02) return null; const k = camH / d, X = [q[0] * k, q[1] * k, k], B = g.B || (g.B = basis(g.n)); return [dot(X, B.ux), dot(X, B.vz)] }
export function toPhoto (g, camH, a, c) { const B = g.B || (g.B = basis(g.n)), X = [0, 1, 2].map(i => B.ux[i] * a + B.vz[i] * c + g.n[i] * camH); return X[2] < .05 ? null : [X[0] / X[2] * g.f + g.W / 2, X[1] / X[2] * g.f + g.H / 2] }
/* length on the floor between two photo points; height of an upright thing standing on the floor */
export function floorLength (g, camH, a, b) { const p = toFloor(g, camH, a[0], a[1]), q = toFloor(g, camH, b[0], b[1]); return p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : null }
export function uprightHeight (g, camH, top, foot) { const b = ray(g, foot[0], foot[1]), d = dot(b, g.n); if (d < .02) return null; const X = b.map(x => x * camH / d), q = ray(g, top[0], top[1]), den = g.n[1] - q[1] * g.n[2]; return Math.abs(den) < 1e-6 ? null : (X[1] - q[1] * X[2]) / den }
/* 1 = floor is visible here, 0 = something stands in front (or it is not floor); at depth-map size */
export function floorMask (g) {
  const o = new Float32Array(g.dw * g.dh)
  for (let v = 0, i = 0; v < g.dh; v++) for (let u = 0; u < g.dw; u++, i++) {
    const F = dot(ray(g, (u + .5) / g.dw * g.W, (v + .5) / g.dh * g.H), g.p), d = g.D[i] - g.b
    if (F < .02) continue
    const near = (d - F) / Math.max(.035, .06 * F), far = (F - d) / .07
    o[i] = Math.max(0, Math.min(1, 2.5 - 2 * Math.max(near, far) + .0))
  }
  return o
}

/* Turn the rug square to the room using the photo's own straight edges (skirting, tiles, furniture):
 * score each turn by how many edges point at the two vanishing points it implies. The wall estimate only nudges. */
export function squareToRoom (g, rgba, w, h) {
  const L = new Float32Array(w * h); for (let i = 0; i < L.length; i++) L[i] = .3 * rgba[i * 4] + .59 * rgba[i * 4 + 1] + .11 * rgba[i * 4 + 2]
  const { ux, vz } = basis(g.n), f = g.f * w / g.W, cx = w / 2, cy = h / 2, E = [], fold = d => { d = Math.abs(d) % Math.PI; return Math.min(d, Math.PI - d) }
  const lineTo = (V, x, y) => Math.atan2(V[1] * f - (y - cy) * V[2], V[0] * f - (x - cx) * V[2])
  for (let y = 2; y < h - 2; y += 1) for (let x = 2; x < w - 2; x += 1) {
    const i = y * w + x, gx = L[i + 1] - L[i - 1] + .5 * (L[i + 1 + w] - L[i - 1 + w] + L[i + 1 - w] - L[i - 1 - w]), gy = L[i + w] - L[i - w] + .5 * (L[i + w + 1] - L[i - w + 1] + L[i + w - 1] - L[i - w - 1]), m = Math.hypot(gx, gy); if (m < 24) continue
    const a = Math.atan2(gy, gx) + Math.PI / 2; if (fold(a - lineTo(g.n, x, y)) < .1) continue
    E.push([x, y, a, Math.min(m, 90)])
  }
  if (E.length < 300) return g.yaw
  const step = Math.max(1, E.length / 9000 | 0), S = []; let best = 0, at = g.yaw
  for (let k = -45; k < 45; k++) {
    const t = k * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), A = [0, 1, 2].map(i => ux[i] * c + vz[i] * s), B = [0, 1, 2].map(i => vz[i] * c - ux[i] * s); let v = 0
    for (let i = 0; i < E.length; i += step) { const e = E[i], d1 = fold(e[2] - lineTo(A, e[0], e[1])), d2 = fold(e[2] - lineTo(B, e[0], e[1])), d = Math.min(d1, d2); if (d < .09) v += e[3] * (1 - d / .09) }
    let o = Math.abs(t - g.yaw) % (Math.PI / 2); o = Math.min(o, Math.PI / 2 - o); v *= 1 + .35 * Math.exp(-((o / .3) ** 2)); S.push(v); if (v > best) { best = v; at = t }
  }
  return at
}
