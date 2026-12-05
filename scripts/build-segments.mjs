// 5 Dec 2026 (Harsh): one fixed demo link per kind of client, so a prospect only sees products
// that relate to them. Built from the SAME catalogue files (no second price list):
//   /demo/                -> furniture + décor (no textiles)
//   /demo/furniture/      -> furniture only
//   /demo/decor/          -> décor only
//   /demo/home-textiles/  -> curtains + bedding (built from urbanspace/products.json)
// The rug is left out everywhere until rug scale is fixed (renders t5/t6, 1 Dec).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const R = new URL('../', import.meta.url)
const read = (p) => JSON.parse(readFileSync(new URL(p, R), 'utf8'))
const seat = read('furniture/products.json'), decor = read('decorkart/products.json')
const FURN = new Set(['Sofas', 'Armchairs', 'Centre Tables', 'Console Tables', 'Side Tables', 'Cabinets', 'Tables + Storage'])
const DECO = new Set(['Mirrors', 'Wall Decor', 'Table Lamps', 'Decorative Bowls', 'Table Top Decor', 'Ottomans & Pouffes', 'Floor Lamps', 'Planters'])
const all = [...seat, ...[...decor].sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9))].filter((p) => p.category !== 'Rugs')
const rank = (a) => a.map((p, i) => ({ ...p, rank: i + 1 }))
const out = { 'demo/products.json': rank(all), 'demo/furniture/products.json': rank(all.filter((p) => FURN.has(p.category))),
  'demo/decor/products.json': rank(all.filter((p) => DECO.has(p.category))) }
for (const [f, list] of Object.entries(out)) {
  mkdirSync(new URL(f.replace(/[^/]+$/, ''), R), { recursive: true })
  writeFileSync(new URL(f, R), JSON.stringify(list, null, 1)); console.log(f, list.length)
}
const unplaced = all.filter((p) => !FURN.has(p.category) && !DECO.has(p.category)).map((p) => p.category)
if (unplaced.length) console.warn('NOT IN ANY SEGMENT:', unplaced)
