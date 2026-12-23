/* Runs on the shopper's own device. Downloads the depth model once, then works with no server at all:
 * the photo is only ever passed between this page and this worker. */
import * as ort from './ort.wasm.bundle.min.mjs'
import { analyse, floorMask, squareToRoom } from './geometry.js'
const base = new URL('.', import.meta.url).href
ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = base
const MODEL = base + 'depth-small-q8.onnx', SIZE = 27258801
let session = null
const say = (type, data, tr) => self.postMessage(Object.assign({ type }, data), tr || [])
async function model () {
  let c = null; try { c = await caches.open('gruha-place-v1'); const h = await c.match(MODEL); if (h) return new Uint8Array(await h.arrayBuffer()) } catch (e) {}
  const r = await fetch(MODEL); if (!r.ok) throw new Error('model ' + r.status)
  const rd = r.body.getReader(), parts = []; let n = 0
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; say('progress', { pct: Math.min(99, Math.round(100 * n / SIZE)) }) }
  if (n !== SIZE) throw new Error('model incomplete')
  const u = new Uint8Array(n); let o = 0; for (const p of parts) { u.set(p, o); o += p.length }
  try { if (c) await c.put(MODEL, new Response(u.slice(0))) } catch (e) {}
  return u
}
const ready = () => session || (session = model().then(u => ort.InferenceSession.create(u, { executionProviders: ['wasm'] })).then(s => { say('ready'); return s }, e => { session = null; throw e }))
self.onmessage = async ev => {
  const m = ev.data
  try {
    const s = await ready(); if (m.type === 'load') return
    const { rgba, w, h, W, H, fov, id } = m, N = w * h, a = new Float32Array(3 * N), mean = [.485, .456, .406], sd = [.229, .224, .225]
    for (let i = 0; i < N; i++) for (let q = 0; q < 3; q++) a[q * N + i] = (rgba[i * 4 + q] / 255 - mean[q]) / sd[q]
    const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', a, [1, 3, h, w]) }), d = out[s.outputNames[0]], dh = d.dims[d.dims.length - 2], dw = d.dims[d.dims.length - 1]
    const g = analyse(d.data, dw, dh, W, H, fov); if (!g.ok) return say('room', { id, room: { ok: false } })
    g.yaw = squareToRoom(g, rgba, w, h)
    const mask = floorMask(g); delete g.D
    say('room', { id, room: g, mask }, [mask.buffer])
  } catch (e) { say('error', { id: m.id, message: String(e && e.message || e) }) }
}
