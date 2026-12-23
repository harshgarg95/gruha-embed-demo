/** Exact-size check on computer-made rooms with a known camera. No browser, no network, 0 credits.
 *  1) does the floor solver recover the camera tilt?  2) after setting the scale from a known door, how far off is a 244 cm rug? */
import * as G from '../v17/engine/geometry.js'
let bad = 0; const W = 1200, H = 900, dw = 140, dh = 105
for (const [tilt, turn, cam, off, noise] of [[6, 0, 1.4, 0, 0], [12, 25, 1.55, .3, 0], [18, -35, 1.25, -.05, 0], [9, 10, 1.6, .2, .004], [25, 40, 1.5, .1, .004]]) {
  const f = (W / 2) / Math.tan(67 * Math.PI / 360), t = tilt * Math.PI / 180, y = turn * Math.PI / 180, n = [0, Math.cos(t), Math.sin(t)], B = G.basis(n), D = new Float32Array(dw * dh), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const dir = a => [0, 1, 2].map(i => B.vz[i] * Math.cos(a) + B.ux[i] * Math.sin(a)), walls = [[dir(y), 4.2], [dir(y + Math.PI / 2), 3], [dir(y - Math.PI / 2), 3]]
  let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647 - .5
  for (let v = 0; v < dh; v++) for (let u = 0; u < dw; u++) { const q = [((u + .5) / dw * W - W / 2) / f, ((v + .5) / dh * H - H / 2) / f, 1]; let i = dot(q, n) / cam; for (const [d, k] of walls) i = Math.max(i, dot(q, d) / k); i = Math.max(i, -dot(q, n) / (2.9 - cam)); D[v * dw + u] = i * 1.7 + off + r() * noise }
  const g = G.analyse(D, dw, dh, W, H, 67); if (!g.ok) { bad++; console.log('FAIL no floor', tilt); continue }
  // a 2.10 m door and a 2.44 m rug edge, projected with the TRUE camera
  const T = { n, f, W, H, B }, P = (a, c, up) => { const X = [0, 1, 2].map(i => B.ux[i] * a + B.vz[i] * c + n[i] * (cam - up)); return [X[0] / X[2] * f + W / 2, X[1] / X[2] * f + H / 2] }
  const door = G.uprightHeight(g, G.CAM_H, P(.3, 3.4, 2.1), P(.3, 3.4, 0)), before = G.floorLength(g, G.CAM_H, P(-1, 2.6, 0), P(1.44, 2.6, 0)), after = before * 2.1 / door, deep = G.floorLength(g, G.CAM_H, P(0, 2, 0), P(0, 3.52, 0)) * 2.1 / door
  const e = (after / 2.44 - 1) * 100, e2 = (deep / 1.52 - 1) * 100, ok = Math.abs(e) < 5 && Math.abs(e2) < 8; if (!ok) bad++
  console.log(ok ? 'ok  ' : 'FAIL', `tilt ${tilt} found ${g.pitch.toFixed(1)} | rug 244 cm: before scale ${(before * 100).toFixed(0)}, after ${(after * 100).toFixed(0)} (${e.toFixed(1)}%) | depth 152 cm: ${(deep * 100).toFixed(0)} (${e2.toFixed(1)}%)`)
}
process.exit(bad ? 1 : 0)
